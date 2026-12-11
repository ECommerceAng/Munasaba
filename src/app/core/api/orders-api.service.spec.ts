import { HttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { CompaniesApiService } from './companies-api.service';
import { RfqsApiService } from './rfqs-api.service';
import { OrdersApiService } from './orders-api.service';
import { SalesOrder, orderUnits } from '../models/order.model';
import { environment } from '../../../environments/environment';

describe('Customer and supplier sales cycle (mock HTTP)', () => {
  const address = {
    contactName: 'Amal',
    city: 'Amman',
    street: 'Main Street',
    phone: '0790000000',
  };
  let orders: SalesOrder[];
  let customer: { id: string; role: string; status: string };
  let failCompany: string;
  let service: OrdersApiService;
  let products: Record<string, Record<string, unknown>>;
  let http: {
    get: ReturnType<typeof vi.fn>;
    post: ReturnType<typeof vi.fn>;
    put: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    orders = [];
    failCompany = '';
    customer = { id: 'buyer', role: 'customer', status: 'active' };
    products = {
      '1': {
        id: '1',
        companyId: 'c1',
        name: 'Chairs',
        status: 'active',
        offerType: 'sale',
        totalQuantity: 10,
        soldQuantity: 0,
        rentedQuantity: 0,
        quantity: 10,
        salePrice: 20,
        deliveryFee: 5,
      },
      '2': {
        id: '2',
        companyId: 'c2',
        name: 'Tables',
        status: 'active',
        offerType: 'sale',
        totalQuantity: 5,
        soldQuantity: 0,
        rentedQuantity: 0,
        quantity: 5,
        salePrice: 30,
        deliveryFee: 8,
      },
    };
    http = {
      get: vi.fn((url: string) => {
        if (url === environment.apiUrls.orders) return of(structuredClone(orders));
        if (url.startsWith(environment.apiUrls.products + '/'))
          return of(structuredClone(products[url.split('/').pop()!]));
        if (url.includes('/events/')) return of({ userId: 'buyer' });
        throw new Error(`Unexpected GET ${url}`);
      }),
      post: vi.fn((_url: string, body: SalesOrder) => {
        if (body.companyId === failCompany) {
          failCompany = '';
          return throwError(() => new Error('Temporary failure'));
        }
        const saved = structuredClone({ ...body, id: String(orders.length + 1) });
        orders.push(saved);
        return of(saved);
      }),
      put: vi.fn((_url: string, body: SalesOrder) => {
        orders = orders.map((o) => (o.id === body.id ? structuredClone(body) : o));
        return of(body);
      }),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: HttpClient, useValue: http },
        {
          provide: AuthService,
          useValue: {
            ready: Promise.resolve(),
            profile: () => customer,
            requireAccount: (roles: string[]) => {
              if (!roles.includes(customer.role))
                throw new Error('Your role cannot access this section.');
              return customer;
            },
            emailVerified: () => true,
          },
        },
        {
          provide: CompaniesApiService,
          useValue: {
            getById: (id: string) => of({ id, status: 'approved' }),
            getByOwner: () => of({ id: 'c1', status: 'approved' }),
          },
        },
        {
          provide: RfqsApiService,
          useValue: {
            mine: async () => [
              {
                id: 'q1',
                userId: 'buyer',
                companyId: 'c1',
                productId: '1',
                eventId: null,
                quantity: 2,
                status: 'quoted',
                quote: { unitPrice: 12, deliveryFee: 3, expiresOn: '2099-12-31' },
              },
            ],
            accepted: vi.fn(async () => undefined),
          },
        },
      ],
    });
    service = TestBed.inject(OrdersApiService);
  });

  it('accepts numeric string API prices but rejects empty or invalid prices', async () => {
    products['1']['salePrice'] = '20.00';
    const saved = await service.checkout(
      [{ productId: '1', quantity: 1, eventId: null }],
      address,
      'numeric-price',
      25,
    );
    expect(saved[0].subtotal).toBe(20);
    expect(saved[0].totalPrice).toBe(25);
    for (const price of [null, '', ' ', 'invalid', 'Infinity', '0', -1]) {
      products['1']['salePrice'] = price;
      await expect(
        service.checkout(
          [{ productId: '1', quantity: 1, eventId: null }],
          address,
          'invalid-price',
        ),
      ).rejects.toThrow('unavailable');
    }
  });

  it('splits companies and events, charges delivery once per group, and reserves stock', async () => {
    const saved = await service.checkout(
      [
        { productId: '1', quantity: 2, eventId: 'e1' },
        { productId: '1', quantity: 1, eventId: null },
        { productId: '2', quantity: 1, eventId: 'e1' },
      ],
      address,
      'group',
    );
    expect(saved).toHaveLength(3);
    expect(saved.map((o) => o.userId)).toEqual(['buyer', 'buyer', 'buyer']);
    expect(saved.map((o) => o.totalPrice)).toEqual([45, 25, 38]);
    expect(orderUnits(orders, '1')).toBe(3);
    expect(saved[0].eventId).toBe('e1');
  });

  it('retries a partially saved multi-company checkout without creating the first order twice', async () => {
    failCompany = 'c2';
    const cart = [
      { productId: '1', quantity: 2, eventId: null },
      { productId: '2', quantity: 1, eventId: null },
    ];
    await expect(service.checkout(cart, address, 'retry')).rejects.toThrow('Temporary');
    expect(orders).toHaveLength(1);
    await service.checkout(cart, address, 'retry');
    await service.checkout(cart, address, 'retry');
    expect(orders).toHaveLength(2);
    expect(orders[0].items[0].quantity).toBe(2);
  });

  it('rejects fractions, stale totals and insufficient stock before posting', async () => {
    await expect(
      service.checkout([{ productId: '1', quantity: 0.75, eventId: null }], address, 'x'),
    ).rejects.toThrow('whole');
    await expect(
      service.checkout([{ productId: '1', quantity: 1, eventId: null }], address, 'x', 2),
    ).rejects.toThrow('price changed');
    await expect(
      service.checkout([{ productId: '1', quantity: 11, eventId: null }], address, 'x'),
    ).rejects.toThrow('stock');
    expect(http.post).not.toHaveBeenCalled();
  });

  it('honours the accepted quotation price and makes quote conversion idempotent', async () => {
    const order = await service.acceptQuote('q1', address);
    expect(order.totalPrice).toBe(27);
    expect(order.items[0].unitPrice).toBe(12);
    expect(order.rfqId).toBe('q1');
    await service.acceptQuote('q1', address);
    expect(orders).toHaveLength(1);
  });

  it('blocks shipping before payment, refunds a cancelled paid order and releases its units', async () => {
    const [order] = await service.checkout(
      [{ productId: '1', quantity: 4, eventId: null }],
      address,
      'flow',
    );
    customer = { ...customer, id: 'owner', role: 'equipmentOwner' };
    await service.change(order.id, 'confirmed', true);
    await expect(service.change(order.id, 'shipped', true)).rejects.toThrow('Payment');
    customer = { ...customer, id: 'buyer', role: 'customer' };
    await service.pay(order.id);
    const cancelled = await service.change(order.id, 'cancelled', false);
    expect(cancelled.payment.status).toBe('refunded');
    expect(orderUnits(orders, '1')).toBe(0);
    await expect(service.pay(order.id)).rejects.toThrow('cannot be paid');
  });

  it('continues through shipping and delivery after payment is changed directly in stored data', async () => {
    const [order] = await service.checkout(
      [{ productId: '1', quantity: 2, eventId: null }],
      address,
      'external-payment',
    );
    customer = { ...customer, id: 'owner', role: 'equipmentOwner' };
    await service.change(order.id, 'confirmed', true);
    await expect(service.change(order.id, 'shipped', true)).rejects.toThrow('Payment');

    // Simulate editing only the persisted payment status, without a gateway callback.
    orders[0].payment = { ...orders[0].payment, status: 'paid' };
    http.put.mockClear();
    customer = { ...customer, id: 'buyer', role: 'customer' };
    expect((await service.mine())[0].payment.status).toBe('paid');
    expect((await service.pay(order.id)).payment.status).toBe('paid');
    expect(http.put).not.toHaveBeenCalled();

    customer = { ...customer, id: 'owner', role: 'equipmentOwner' };
    expect((await service.mine(true))[0].payment.status).toBe('paid');
    expect((await service.change(order.id, 'shipped', true)).orderStatus).toBe('shipped');
    const delivered = await service.change(order.id, 'delivered', true);
    expect(delivered.orderStatus).toBe('delivered');
    expect(delivered.payment.status).toBe('paid');
    expect(delivered.statusHistory.map((entry) => entry.status)).toEqual([
      'pending', 'confirmed', 'shipped', 'delivered',
    ]);
    expect(orderUnits(orders, '1')).toBe(2);
    customer = { ...customer, id: 'buyer', role: 'customer' };
    expect((await service.mine())[0].orderStatus).toBe('delivered');
  });
  it('does not expose or pay another customer’s order', async () => {
    const [order] = await service.checkout(
      [{ productId: '1', quantity: 1, eventId: null }],
      address,
      'private',
    );
    customer = { ...customer, id: 'someone-else' };
    expect(await service.mine()).toEqual([]);
    await expect(service.pay(order.id)).rejects.toThrow('cannot be paid');
    await expect(service.change(order.id, 'cancelled', false)).rejects.toThrow('not allowed');
  });

  it('rechecks remaining stock when the seller confirms an order', async () => {
    const [order] = await service.checkout(
      [{ productId: '1', quantity: 4, eventId: null }],
      address,
      'stock',
    );
    products['1']['totalQuantity'] = 3;
    customer = { ...customer, id: 'owner', role: 'equipmentOwner' };
    await expect(service.change(order.id, 'confirmed', true)).rejects.toThrow('stock');
    expect(orders[0].orderStatus).toBe('pending');
  });
});
