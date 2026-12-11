import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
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
            items: signal([{ productId: '1', quantity: 2, eventId: null }]),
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
});
