import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { signal } from '@angular/core';
import { of } from 'rxjs';
import { ShopModule } from '../shop-module';
import { AuthService } from '@core/auth/auth.service';
import { OrdersApiService } from '@core/api/orders-api.service';
import { RfqsApiService } from '@core/api/rfqs-api.service';
import { ProductService } from '../../marketplace/data-access/product.service';
import { CartService } from '../data-access/cart.service';
import { ShopPage } from './shop-page';
import { RentalService } from '../../rentals/data-access/rental.service';

describe('Shop route screens', () => {
  beforeEach(() => {
    const cartItems = signal([{ productId: '1', quantity: 2, eventId: null as string | null }]);
    TestBed.configureTestingModule({
      imports: [ShopModule],
      providers: [
        provideRouter([
          { path: 'shop/cart', component: ShopPage, data: { view: 'cart' } },
          { path: 'shop/checkout', component: ShopPage, data: { view: 'checkout' } },
          { path: 'shop/payment/:id', component: ShopPage, data: { view: 'payment' } },
          { path: 'shop/orders/:id', component: ShopPage, data: { view: 'detail' } },
        ]),
        {
          provide: AuthService,
          useValue: {
            ready: Promise.resolve(),
            profile: () => ({ id: 'u1', fullName: 'Amal', phone: '0790000000', addresses: [] }),
          },
        },
        {
          provide: CartService,
          useValue: {
            items: cartItems,
            save: vi.fn(async (items) => {
              cartItems.set(items);
            }),
            token: () => 'test-checkout',
            busy: signal(false),
          },
        },
        {
          provide: ProductService,
          useValue: {
            getProducts: () =>
              of([{ id: '1', name: 'Chairs', companyId: 'c1', salePrice: 20, deliveryFee: 5 }]),
          },
        },
        { provide: RfqsApiService, useValue: {} },
        { provide: RentalService, useValue: {} },
        {
          provide: OrdersApiService,
          useValue: {
            checkout: vi.fn(async () => [{ id: 'new-order' }]),
            pay: vi.fn(async () => ({ id: 'o1' })),
            mine: async () => [
              {
                id: 'o1',
                orderNumber: 'ORD-1',
                items: [],
                orderStatus: 'pending',
                totalPrice: 20,
                payment: { status: 'pending' },
                statusHistory: [],
                deliveryAddress: {},
              },
            ],
          },
        },
      ],
    });
  });

  it('renders delivery fields and the reviewed total after navigating from cart to checkout', async () => {
    const harness = await RouterTestingHarness.create();
    const cart = await harness.navigateByUrl('/shop/cart', ShopPage);
    expect(cart.view).toBe('cart');
    const checkout = await harness.navigateByUrl('/shop/checkout', ShopPage);
    expect(checkout.view).toBe('checkout');
    await vi.waitFor(() => expect(checkout.loading()).toBe(false));
    harness.detectChanges();
    expect(harness.routeNativeElement?.querySelector('input[name="phone"]')).toBeTruthy();
  });

  it('does not keep the previous order visible when the route changes to an unknown ID', async () => {
    const harness = await RouterTestingHarness.create();
    const detail = await harness.navigateByUrl('/shop/orders/o1', ShopPage);
    expect(detail.selected()?.id).toBe('o1');
    await harness.navigateByUrl('/shop/orders/other', ShopPage);
    expect(detail.selected()).toBeUndefined();
  });
  it('autosaves the latest typed quantity once and updates totals without an Update button', async () => {
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/shop/cart', ShopPage);
    await vi.waitFor(() => expect(page.loading()).toBe(false));
    harness.detectChanges();
    const input = harness.routeNativeElement!.querySelector(
      'input[type="number"]',
    ) as HTMLInputElement;
    input.value = '1';
    input.dispatchEvent(new Event('input'));
    harness.detectChanges();
    expect(page.subtotal()).toBe(20);
    expect(page.quantityPending()).toBe(true);
    input.value = '3';
    input.dispatchEvent(new Event('input'));
    harness.detectChanges();
    expect(harness.routeNativeElement!.querySelector('input[type="number"]')).toBe(input);
    await vi.waitFor(() => expect(page.quantityPending()).toBe(false));
    expect(TestBed.inject(CartService).save).toHaveBeenCalledTimes(1);
    expect(page.cart.items()[0].quantity).toBe(3);
    expect(page.subtotal() + page.delivery()).toBe(65);
  });

  it('keeps invalid or failed quantity edits from reaching checkout and allows retry', async () => {
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/shop/cart', ShopPage);
    const save = vi.mocked(TestBed.inject(CartService).save);
    page.quantity('1', null, null);
    await page.continueToCheckout();
    expect(save).not.toHaveBeenCalled();
    expect(page.view).toBe('cart');
    save.mockRejectedValueOnce(new Error('Offline'));
    page.quantity('1', null, 1);
    await page.saveQuantities();
    expect(page.error()).toBe('Offline');
    expect(page.quantityPending()).toBe(true);
    expect(page.cart.items()[0].quantity).toBe(2);
    await page.continueToCheckout();
    expect(page.cart.items()[0].quantity).toBe(1);
    expect(page.quantityPending()).toBe(false);
    expect(TestBed.inject(Router).url).toBe('/shop/checkout');
  });

  it('opens the card form without marking the order paid until gateway approval', async () => {
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/shop/payment/o1', ShopPage);
    let approve!: () => Promise<void>;
    page.paymentDialog = {
      entering: signal(false),
      open: vi.fn((_amount, commit) => {
        approve = commit;
        return Promise.resolve(false);
      }),
    } as never;
    page.paymentAccepted = true;
    await page.pay({ id: 'o1', totalPrice: 25 } as never);
    expect(page.paymentDialog.entering()).toBe(true);
    expect(TestBed.inject(OrdersApiService).pay).not.toHaveBeenCalled();
    await approve();
    expect(TestBed.inject(OrdersApiService).pay).toHaveBeenCalledWith('o1');
  });

  it('takes a single saved order directly to its card payment page', async () => {
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/shop/checkout', ShopPage);
    await vi.waitFor(() => expect(page.loading()).toBe(false));
    page.accepted = true;
    await page.checkout();
    expect(TestBed.inject(Router).url).toBe('/shop/payment/new-order');
    expect(page.cart.items()).toEqual([]);
  });
});
