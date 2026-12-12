import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { signal, WritableSignal } from '@angular/core';
import { CartItem, SalesOrder } from '@core/models/order.model';
import { of } from 'rxjs';
import { ShopModule } from '../shop-module';
import { AuthService } from '@core/auth/auth.service';
import { OrdersApiService } from '@core/api/orders-api.service';
import { RfqsApiService } from '@core/api/rfqs-api.service';
import { ProductService } from '../../marketplace/data-access/product.service';
import { CartService } from '../data-access/cart.service';
import { ShopPage } from './shop-page';
import { RentalService } from '../../rentals/data-access/rental.service';
import { SellerModule } from '../../seller/seller-module';
import { SalesOrders } from '../../seller/pages/sales-orders';

describe('Shop route screens', () => {
  let cartItems: WritableSignal<CartItem[]>;
  let saveCart: ReturnType<typeof vi.fn>;
  let unselected: WritableSignal<Set<string>>;
  beforeEach(() => {
    cartItems = signal<CartItem[]>([{ productId: '1', quantity: 2, eventId: null }]);
    unselected = signal(new Set<string>());
    saveCart = vi.fn(async (items: CartItem[]) => { cartItems.set(items); });
    TestBed.configureTestingModule({
      imports: [ShopModule, SellerModule],
      providers: [
        provideRouter([
          { path: 'shop/cart', component: ShopPage, data: { view: 'cart' } },
          { path: 'shop/checkout', component: ShopPage, data: { view: 'checkout' } },
          { path: 'shop/orders/:id', component: ShopPage, data: { view: 'detail' } },
          { path: 'shop/orders', component: ShopPage, data: { view: 'orders' } },
          { path: 'seller/orders/:id', component: SalesOrders, data: { view: 'detail', seller: true } },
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
            isSelected: (item: CartItem) => !unselected().has(item.productId),
            setSelected: (items: CartItem[], selected: boolean) => {
              const next = new Set(unselected());
              items.forEach((item) => (selected ? next.delete(item.productId) : next.add(item.productId)));
              unselected.set(next);
            },
          },
        },
        {
          provide: ProductService,
          useValue: {
            getProducts: () =>
              of([
                { id: '1', name: 'Chairs', companyId: 'c1', salePrice: 20, deliveryFee: 5, quantity: 100 },
                { id: '2', name: 'Tables', companyId: 'c1', salePrice: 30, deliveryFee: 5, quantity: 100 },
              ]),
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

  it('prices and enables checkout only for the items the customer ticks', async () => {
    cartItems.set([{ productId: '1', quantity: 2, eventId: null }, { productId: '2', quantity: 1, eventId: null }]);
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/shop/cart', ShopPage);
    await vi.waitFor(() => expect(page.loading()).toBe(false));
    harness.detectChanges();
    const root = harness.routeNativeElement!;
    expect(page.subtotal()).toBe(40 + 30);
    const boxes = root.querySelectorAll<HTMLInputElement>('.cart-item .pick input');
    expect(boxes.length).toBe(2);
    boxes[1].click();
    harness.detectChanges();
    expect(page.subtotal()).toBe(40);
    expect(page.allSaleSelected()).toBe(false);
    const selectAll = root.querySelector<HTMLInputElement>('.select-all input')!;
    selectAll.click();
    harness.detectChanges();
    expect(page.selectedSaleRows().length).toBe(2);
    selectAll.click();
    harness.detectChanges();
    expect(page.subtotal()).toBe(0);
    expect(page.delivery()).toBe(0);
    expect(root.querySelector<HTMLButtonElement>('.cart-summary button.block')!.disabled).toBe(true);
  });

  it('keeps order names, payment actions and delivery routes on the redesigned customer cards', async () => {
    const paid = {
      id: 'paid-order', orderNumber: 'ORD-private-reference', userId: 'u1', companyId: 'c1', eventId: null,
      createdAt: '2026-12-12T11:28:19Z', orderStatus: 'delivered', totalPrice: 50,
      items: [{ productId: '1', productName: 'Round Table', quantity: 2, unitPrice: 25, total: 50, eventId: null }],
      payment: { method: 'mock', status: 'paid', isMock: true },
    } as SalesOrder;
    vi.spyOn(TestBed.inject(OrdersApiService), 'mine').mockResolvedValue([
      paid, { ...paid, id: 'unpaid-order', orderStatus: 'pending', payment: { ...paid.payment, status: 'pending' } },
    ]);
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/shop/orders', ShopPage);
    await vi.waitFor(() => expect(page.loading()).toBe(false));
    await harness.fixture.whenStable();
    const root = harness.routeNativeElement!;
    expect(root.querySelectorAll('.customer-order-card')).toHaveLength(2);
    expect(root.querySelector('.orders-count')?.textContent).toContain('2');
    expect(root.textContent).toContain('Round Table');
    expect(root.textContent).not.toContain('ORD-private-reference');
    expect(root.querySelector('a[href="/shop/orders/paid-order"]')).not.toBeNull();
    expect(root.querySelector('a[href="/shop/delivery/paid-order?type=sale"]')).not.toBeNull();
    expect(root.querySelector('a[href="/shop/payment/unpaid-order"]')).not.toBeNull();
    expect(root.querySelector('a[href="/shop/payment/paid-order"]')).toBeNull();
  });

  it('shows the paid order snapshot with readable history and delivery information', async () => {
    const order = {
      id: 'o1', orderNumber: 'ORD-b3b70b8e-be40-465f-aa1b-80f23df89caa', userId: 'u1', companyId: 'c1', eventId: null,
      createdAt: '2026-12-12T11:28:19Z', orderStatus: 'delivered',
      items: [{ productId: '1', productName: 'Apex Round Table', quantity: 10, unitPrice: 30, total: 300, eventId: null }],
      subtotal: 300, deliveryFee: 25, discount: 0, totalPrice: 325,
      deliveryAddress: { contactName: 'Cycle Customer', phone: '0790000000', city: 'Amman', street: 'Demo delivery location' },
      payment: { method: 'mock', status: 'paid', isMock: true },
      statusHistory: [{ status: 'pending', at: '2026-12-12T11:28:19Z' }, { status: 'payment-paid', at: '2026-12-12T11:28:31Z' }, { status: 'delivered', at: '2026-12-12T11:30:50Z' }],
    } as SalesOrder;
    vi.spyOn(TestBed.inject(OrdersApiService), 'mine').mockResolvedValue([order]);
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/shop/orders/o1', ShopPage);
    await vi.waitFor(() => expect(page.loading()).toBe(false));
    await harness.fixture.whenStable();
    const root = harness.routeNativeElement!;
    expect(root.querySelector('.order-reference')?.textContent).toContain('Apex Round Table');
    expect(root.textContent).not.toContain(order.orderNumber);
    expect(root.querySelector('.order-item-row')?.textContent).toContain('Apex Round Table');
    expect(root.querySelector('.order-delivery-grid')?.textContent).toContain('0790000000');
    expect(root.querySelector('.order-payment-confirmed')?.textContent).toContain('Payment received');
    expect(root.querySelectorAll('.order-status-timeline time')).toHaveLength(3);
    expect(root.querySelector('.order-status-timeline')?.textContent).not.toContain('payment-paid');
    expect(root.querySelector('a[href="/shop/payment/o1"]')).toBeNull();
    expect(root.querySelector('a[href^="/shop/delivery/o1"]')).not.toBeNull();
    expect(page.selected()?.totalPrice).toBe(325);
  });
  it('refreshes equipment-owner payment details and ignores results after an account change', async () => {
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/seller/orders/o1', SalesOrders);
    await vi.waitFor(() => expect(page.loading()).toBe(false));
    const api = TestBed.inject(OrdersApiService);
    const saved = page.selected()!;
    const paid = { ...saved, payment: { ...saved.payment, status: 'paid' as const } };
    const mine = vi.spyOn(api, 'mine').mockResolvedValue([paid]);
    await page.refreshPaymentStatus();
    expect(mine).toHaveBeenCalledWith(true);
    expect(page.selected()?.payment.status).toBe('paid');
    let finish!: (orders: SalesOrder[]) => void;
    mine.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const pending = page.refreshPaymentStatus();
    const auth = TestBed.inject(AuthService);
    vi.spyOn(auth, 'profile').mockReturnValue({ ...auth.profile()!, id: 'another-owner' });
    finish([{ ...paid, totalPrice: 999 }]);
    await pending;
    expect(page.selected()?.totalPrice).toBe(saved.totalPrice);
  });
  it('does not keep the previous order visible when the route changes to an unknown ID', async () => {
    const harness = await RouterTestingHarness.create();
    const detail = await harness.navigateByUrl('/shop/orders/o1', ShopPage);
    expect(detail.selected()?.id).toBe('o1');
    await harness.navigateByUrl('/shop/orders/other', ShopPage);
    expect(detail.selected()).toBeUndefined();
  });
});
