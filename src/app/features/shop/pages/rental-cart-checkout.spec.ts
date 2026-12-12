import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { signal, WritableSignal } from '@angular/core';
import { By } from '@angular/platform-browser';
import { of, throwError } from 'rxjs';
import { AuthService } from '@core/auth/auth.service';
import { accountSession } from '@core/auth/account-access.testing';
import { OrdersApiService } from '@core/api/orders-api.service';
import { RfqsApiService } from '@core/api/rfqs-api.service';
import { CartItem } from '@core/models/order.model';
import { ProductService } from '../../marketplace/data-access/product.service';
import { RentalService } from '../../rentals/data-access/rental.service';
import { RentalCheckout } from '../../rentals/pages/rental-checkout';
import { RentalsModule } from '../../rentals/rentals-module';
import { RentalSignaturePad } from '../../rentals/components/rental-signature-pad';
import { CartService } from '../data-access/cart.service';
import { ShopModule } from '../shop-module';
import { ShopPage } from './shop-page';

describe('Cart to rental checkout', () => {
  let items: WritableSignal<CartItem[]>;
  let createRental: ReturnType<typeof vi.fn>;
  let remove: ReturnType<typeof vi.fn>;
  let checkoutSale: ReturnType<typeof vi.fn>;
  const rental = { id: 'rent-line', productId: '2', offerType: 'rent' as const, quantity: 3, eventId: null, startDate: '2099-12-18', endDate: '2099-12-21' };
  const equipment = { id: '2', name: 'Rental chairs', companyId: '5', stock: 10, dailyRate: 2, deliveryFee: 7, minimumDays: 1 };
  const url = '/rentals/2/checkout?startDate=2099-12-18&endDate=2099-12-21&quantity=3&cartItemId=rent-line';
  beforeEach(() => {
    items = signal([{ productId: '1', quantity: 2, eventId: null }, { ...rental }]);
    createRental = vi.fn(() => of({ id: 'r1', rentalNumber: 'RNT-CART-25-rent-line', rentalStatus: 'pending' }));
    remove = vi.fn(async (target: CartItem) => items.update((rows) => rows.filter((row) => row.id !== target.id)));
    checkoutSale = vi.fn(async () => []);
    const session = accountSession('customer', '25');
    TestBed.configureTestingModule({
      imports: [ShopModule, RentalsModule],
      providers: [
        provideRouter([
          { path: 'shop/cart', component: ShopPage, data: { view: 'cart' } },
          { path: 'shop/checkout', component: ShopPage, data: { view: 'checkout' } },
          { path: 'shop/confirmation', component: ShopPage, data: { view: 'confirmation' } },
          { path: 'rentals/:productId/checkout', component: RentalCheckout },
        ]),
        { provide: AuthService, useValue: session.auth },
        { provide: CartService, useValue: { items, busy: signal(false), remove, isSelected: () => true, setSelected: vi.fn(),
          save: async (value: CartItem[]) => items.set(value), token: () => 'checkout-token' } },
        { provide: ProductService, useValue: { getProducts: () => of([
          { id: '1', name: 'Sale chairs', companyId: '5', offerType: 'sale', salePrice: 20, deliveryFee: 5 },
          { id: '2', name: 'Rental chairs', companyId: '5', offerType: 'rent', salePrice: 999 },
        ]) } },
        { provide: RentalService, useValue: { loadRentableProducts: () => of([equipment]),
          loadProduct: () => of(equipment), loadReservations: () => of([]), createRental } },
        { provide: OrdersApiService, useValue: { checkout: checkoutSale, mine: async () => [] } },
        { provide: RfqsApiService, useValue: {} },
      ],
    });
    TestBed.inject(Router).resetConfig([
      { path: 'shop/cart', component: ShopPage, data: { view: 'cart' } },
      { path: 'shop/checkout', component: ShopPage, data: { view: 'checkout' } },
      { path: 'shop/confirmation', component: ShopPage, data: { view: 'confirmation' } },
      { path: 'rentals/:productId/checkout', component: RentalCheckout },
    ]);
  });
  async function fill(harness: RouterTestingHarness, signed = true) {
    for (const [name, value] of [['contactName', 'Cycle Customer'], ['city', 'Amman'], ['streetAddress', 'Demo street']]) {
      const input = harness.routeNativeElement!.querySelector<HTMLInputElement>(`input[formControlName="${name}"]`)!;
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    const checks = harness.routeNativeElement!.querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
    checks[0].click();
    if (signed) {
      const pad = harness.routeDebugElement!.query(By.directive(RentalSignaturePad)).componentInstance as RentalSignaturePad;
      pad.signatureChange.emit('data:image/png;base64,test-signature');
      checks[1].click();
    }
    await harness.fixture.whenStable();
  }
  function submit(harness: RouterTestingHarness) {
    harness.routeNativeElement!.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  }

  it('reviews rental dates and fees in the cart and passes the selection to checkout without creating a request', async () => {
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/shop/cart', ShopPage);
    await vi.waitFor(() => expect(page.loading()).toBe(false));
    await harness.fixture.whenStable();
    expect(page.subtotal()).toBe(40);
    expect(page.delivery()).toBe(5);
    expect(page.rentalRows()[0].quote).toMatchObject({ rentalCost: 18, deposit: 4.5, total: 29.5 });
    expect(harness.routeNativeElement!.textContent).toContain('2099-12-18');
    const button = [...harness.routeNativeElement!.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.trim() === 'Rental checkout')!;
    button.click();
    await vi.waitFor(() => expect(TestBed.inject(Router).url).toContain('cartItemId=rent-line'));
    await harness.fixture.whenStable();
    expect(harness.routeNativeElement!.textContent).toContain('2099-12-21');
    expect(createRental).not.toHaveBeenCalled();
  });

  it('keeps rental cart items when completing a purchase checkout', async () => {
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/shop/checkout', ShopPage);
    await vi.waitFor(() => expect(page.loading()).toBe(false));
    page.accepted = true;
    page.address = { contactName: 'Test', phone: '0790000000', city: 'Amman', street: 'Demo' };
    await page.checkout();
    expect(checkoutSale).toHaveBeenCalledWith([expect.objectContaining({ productId: '1' })], page.address, 'checkout-token', 45);
    expect(items()).toEqual([rental]);
    expect(createRental).not.toHaveBeenCalled();
  });

  it('creates the reviewed rental and removes only that cart line after submission', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url, RentalCheckout);
    await harness.fixture.whenStable();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    await fill(harness);
    submit(harness);
    await vi.waitFor(() => expect(remove).toHaveBeenCalledWith(rental));
    expect(createRental).toHaveBeenCalledWith(expect.objectContaining({ productId: '2', quantity: 3,
      startDate: rental.startDate, endDate: rental.endDate, userId: '25', checkoutKey: 'rent-line', expectedTotal: 29.5,
      customerSignatureImage: 'data:image/png;base64,test-signature' }));
    expect(items()).toEqual([expect.objectContaining({ productId: '1' })]);
    expect(navigate).toHaveBeenCalledWith(['/rentals/orders', 'r1', 'confirmation']);
  });

  it('retains the cart when creating the rental fails', async () => {
    createRental.mockReturnValue(throwError(() => new Error('Offline')));
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url, RentalCheckout);
    await harness.fixture.whenStable();
    await fill(harness);
    submit(harness);
    await vi.waitFor(() => expect(harness.routeNativeElement!.textContent).toContain('Offline'));
    expect(items()).toHaveLength(2);
    expect(remove).not.toHaveBeenCalled();
  });

  it('keeps the cart and does not send an unsigned rental request', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url, RentalCheckout);
    await harness.fixture.whenStable();
    await fill(harness, false);
    submit(harness);
    await harness.fixture.whenStable();
    expect(createRental).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
    expect(items()).toHaveLength(2);
    expect(harness.routeNativeElement!.textContent).toContain('Draw your signature');
  });

  it('retries cart cleanup after a saved request without submitting another rental', async () => {
    remove.mockRejectedValueOnce(new Error('Offline'));
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url, RentalCheckout);
    await harness.fixture.whenStable();
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    await fill(harness);
    submit(harness);
    await vi.waitFor(() => expect(harness.routeNativeElement!.textContent).toContain('cart could not be updated'));
    const update = [...harness.routeNativeElement!.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.trim() === 'Update cart')!;
    update.click();
    await vi.waitFor(() => expect(items()).toHaveLength(1));
    expect(createRental).toHaveBeenCalledTimes(1);
  });
});
