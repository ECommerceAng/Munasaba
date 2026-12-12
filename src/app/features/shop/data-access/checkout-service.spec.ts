import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpClient } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { CheckoutService, money } from './checkout-service';
import { ShopSession } from './shop-session';
import { CartService } from './cart-service';
import { OrdersService } from './orders-service';
import { Order } from './order';
import { ShopProduct, ShopUser } from './shop-models';
import { validDate } from './rfqs-service';

describe('Checkout recovery', () => {
  let user: ShopUser;
  let products: ShopProduct[];
  let orders: Order[];
  let service: CheckoutService;
  const http = { get: vi.fn(), put: vi.fn() };
  const cart = { saveCart: vi.fn() };
  const orderApi = { getCheckoutOrders: vi.fn(), createOrder: vi.fn(), updateOrder: vi.fn() };

  beforeEach(() => {
    vi.resetAllMocks();
    sessionStorage.clear();
    user = {
      id: '1',
      firebaseUid: 'test',
      fullName: 'Test',
      role: 'customer',
      status: 'active',
      addresses: [],
      cart: [{ productId: '1', offerType: 'sale', quantity: 2 }],
    };
    products = [
      {
        id: '1',
        companyId: '1',
        name: 'Chair',
        description: '',
        salePrice: 25,
        totalQuantity: 20,
        soldQuantity: 2,
        deliveryFee: 10,
        offerType: 'both',
        status: 'active',
        tags: [],
      },
    ];
    orders = [];
    const session = { getUser: vi.fn(async () => user), getProducts: vi.fn(async () => products) };
    orderApi.getCheckoutOrders.mockImplementation(() => of(orders));
    orderApi.createOrder.mockImplementation((body: Omit<Order, 'id'>) => {
      const order = { ...structuredClone(body), id: String(orders.length + 1) };
      orders.push(order);
      return of(order);
    });
    orderApi.updateOrder.mockImplementation((id: string, changes: Partial<Order>) => {
      const index = orders.findIndex((order) => order.id === id);
      orders[index] = { ...orders[index], ...structuredClone(changes) };
      return of(orders[index]);
    });
    http.get.mockImplementation(() => of(products[0]));
    http.put.mockImplementation((url: string, changes: Partial<ShopProduct>) => {
      products[0] = { ...products[0], ...changes };
      return of(products[0]);
    });
    cart.saveCart.mockImplementation(async (items) => {
      user.cart = items;
    });
    service = new CheckoutService(
      http as unknown as HttpClient,
      session as unknown as ShopSession,
      cart as unknown as CartService,
      orderApi as unknown as OrdersService,
    );
  });

  it('merges repeated product lines and reuses the pending order on retry', async () => {
    user.cart.push({ productId: '1', offerType: 'sale', quantity: 3, eventId: 'event-1' });
    const first = await service.prepare({ city: 'Amman', street: 'One' });
    const second = await service.prepare({ city: 'Amman', street: 'Two' });
    expect(first[0].items).toHaveLength(1);
    expect(first[0].items[0].quantity).toBe(5);
    expect(first[0].totalPrice).toBe(135);
    expect(second[0].id).toBe(first[0].id);
    expect(second[0].deliveryAddress.street).toBe('Two');
    expect(orderApi.createOrder).toHaveBeenCalledTimes(1);
  });

  it('resumes a partially created multi-company checkout without duplicating orders', async () => {
    products.push({ ...products[0], id: '2', companyId: '2' });
    user.cart.push({ productId: '2', quantity: 1, offerType: 'sale' });
    const create = orderApi.createOrder.getMockImplementation()!;
    let failed = false;
    orderApi.createOrder.mockImplementation((body: Omit<Order, 'id'>) => {
      if (body.companyId === '2' && !failed) {
        failed = true;
        return throwError(() => new Error('Offline'));
      }
      return create(body);
    });
    await expect(service.prepare({ city: 'Amman', street: 'One' })).rejects.toThrow('Offline');
    expect(orders).toHaveLength(1);
    await service.prepare({ city: 'Amman', street: 'One' });
    expect(orders).toHaveLength(2);
    expect(new Set(orders.map((order) => order.checkoutGroupId)).size).toBe(1);
  });

  it.each([0, -1, NaN])('does not create orders for an invalid product price %s', async price => {
    products[0].salePrice = price;
    await expect(service.prepare({ city: 'Amman', street: 'One' })).rejects.toThrow('سعر أحد المنتجات');
    expect(orderApi.createOrder).not.toHaveBeenCalled();
  });

  it('does not sell unavailable quantities or accept a changed price', async () => {
    user.cart[0].quantity = 100;
    await expect(service.prepare({ city: 'Amman', street: 'One' })).rejects.toThrow();
    expect(orderApi.createOrder).not.toHaveBeenCalled();
    user.cart[0].quantity = 2;
    await service.prepare({ city: 'Amman', street: 'One' });
    products[0].salePrice = 30;
    await expect(service.validatePayment()).rejects.toThrow('تغيّر سعر');
  });

  it('recovers an interrupted stock update without incrementing it twice and preserves rentals', async () => {
    user.cart.push({ productId: '1', quantity: 1, offerType: 'rent' });
    await service.prepare({ city: 'Amman', street: 'One' });
    const update = orderApi.updateOrder.getMockImplementation()!;
    let failed = false;
    orderApi.updateOrder.mockImplementation((id: string, changes: Partial<Order>) => {
      if (changes.payment?.stockUpdates?.some((stock) => stock.applied) && !failed) {
        failed = true;
        return throwError(() => new Error('Interrupted'));
      }
      return update(id, changes);
    });
    await expect(service.savePayment('SANDBOX-1', 84.6)).rejects.toThrow('Interrupted');
    expect(products[0].soldQuantity).toBe(4);
    await service.savePayment('SANDBOX-1', 84.6);
    expect(products[0].soldQuantity).toBe(4);
    expect(http.put).toHaveBeenCalledTimes(1);
    expect(user.cart).toEqual([{ productId: '1', quantity: 1, offerType: 'rent' }]);
    await expect(service.cancelPending()).rejects.toThrow();
  });

  it('rejects impossible calendar dates and rounds monetary values', () => {
    expect(validDate('2026-02-31')).toBe(false);
    expect(validDate('2026-12-20')).toBe(true);
    expect(money(0.1 + 0.2)).toBe(0.3);
  });
});

