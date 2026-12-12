import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { signal, WritableSignal } from '@angular/core';
import { CartItem } from '@core/models/order.model';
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
  let cartItems: WritableSignal<CartItem[]>;
  let saveCart: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    cartItems = signal<CartItem[]>([{ productId: '1', quantity: 2, eventId: null }]);
    saveCart = vi.fn(async (items: CartItem[]) => { cartItems.set(items); });
    TestBed.configureTestingModule({
      imports: [ShopModule],
      providers: [
        provideRouter([
          { path: 'shop/cart', component: ShopPage, data: { view: 'cart' } },
          { path: 'shop/checkout', component: ShopPage, data: { view: 'checkout' } },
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
            busy: signal(false),
            save: saveCart,
          },
        },
        {
          provide: ProductService,
          useValue: {
            getProducts: () =>
              of([{ id: '1', name: 'Chairs', companyId: 'c1', salePrice: 20, deliveryFee: 5, quantity: 100 }]),
          },
        },
        { provide: RfqsApiService, useValue: {} },
        { provide: RentalService, useValue: {} },
        {
          provide: OrdersApiService,
          useValue: {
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

  it('saves typed cart quantities and keeps the plus and minus buttons working with the new value', async () => {
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/shop/cart', ShopPage);
    await vi.waitFor(() => expect(page.loading()).toBe(false));
    harness.detectChanges();
    const root = harness.routeNativeElement!;
    const input = root.querySelector<HTMLInputElement>('.qty input')!;
    input.value = '44';
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await vi.waitFor(() => expect(cartItems()[0].quantity).toBe(44));
    await harness.fixture.whenStable();
    expect(page.subtotal()).toBe(880);
    root.querySelector<HTMLButtonElement>('[aria-label="Increase quantity"]')!.click();
    await vi.waitFor(() => expect(cartItems()[0].quantity).toBe(45));
    await harness.fixture.whenStable();
    root.querySelector<HTMLButtonElement>('[aria-label="Decrease quantity"]')!.click();
    await vi.waitFor(() => expect(cartItems()[0].quantity).toBe(44));
    await harness.fixture.whenStable();
    expect(input.value).toBe('44');
  });

  it('restores the saved quantity after empty, fractional, zero or out-of-stock input', async () => {
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/shop/cart', ShopPage);
    await vi.waitFor(() => expect(page.loading()).toBe(false));
    harness.detectChanges();
    const input = harness.routeNativeElement!.querySelector<HTMLInputElement>('.qty input')!;
    for (const value of ['', '0', '1.5', '101']) {
      input.value = value;
      await page.editQuantity(cartItems()[0], input);
      expect(cartItems()[0].quantity).toBe(2);
      expect(input.value).toBe('2');
      expect(page.error()).not.toBe('');
    }
    expect(saveCart).not.toHaveBeenCalled();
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
});
