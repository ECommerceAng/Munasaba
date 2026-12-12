import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { AuthService } from '@core/auth/auth.service';
import { accountSession } from '@core/auth/account-access.testing';
import { AiService } from '@core/ai/ai.service';
import { OrdersApiService } from '@core/api/orders-api.service';
import { RfqsApiService } from '@core/api/rfqs-api.service';
import { EventsService } from '../../events/data-access/events.service';
import { ProductService } from '../../marketplace/data-access/product.service';
import { Product } from '../../marketplace/data-access/marketplace.models';
import { RentalService } from '../../rentals/data-access/rental.service';
import { SellerProductService } from '../../seller/data-access/seller-product.service';
import { MemberFiveDataService } from '../../services/data-access/member-five-data.service';
import { CartService } from '../../shop/data-access/cart.service';
import { UserAssistantPage } from './user-assistant';

describe('External AI assistant cart cycle', () => {
  let session: ReturnType<typeof accountSession>;
  let page: UserAssistantPage;
  let cart: CartService;
  let model: { json: ReturnType<typeof vi.fn> };
  let product: Product;
  let save: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    session = accountSession('customer', 'customer-1');
    product = { id: '58', name: 'Chair', company: 'Test company', salePrice: 20,
      offerType: 'sale', status: 'active', stockVerified: true, quantity: 10 } as Product;
    save = vi.fn(async changes => { session.user.update(user => ({ ...user!, ...changes })); });
    Object.assign(session.auth, { updateProfile: save });
    model = { json: vi.fn(async () => ({ data: { action: 'add-to-cart', product: 'Chair', quantity: 2 } })) };
    TestBed.configureTestingModule({ providers: [
      { provide: AuthService, useValue: session.auth }, { provide: AiService, useValue: model },
      { provide: ProductService, useValue: { getProducts: () => of([product]), getProduct: () => of(product) } },
      ...[OrdersApiService, RfqsApiService, EventsService, RentalService, SellerProductService, MemberFiveDataService]
        .map(provide => ({ provide, useValue: {} })),
    ] });
    page = TestBed.runInInjectionContext(() => new UserAssistantPage());
    cart = TestBed.inject(CartService);
  });
  async function ask(request: string) { page.request = request; await page.ask(); }
  async function add() { await ask('Add 2 Chair'); await page.confirm(); }

  it('adds, remembers the product, sets to 5 and increases by 5 only after confirmation', async () => {
    await ask('Add 2 Chair');
    expect(cart.items()).toEqual([]);
    await page.confirm();
    await ask('زيد العدد ل 5');
    expect(page.pending()?.title).toContain('from 2 to 5');
    expect(page.chat().filter(message => message.from === 'ai' && message.text.includes('from 2 to 5'))).toHaveLength(1);
    expect(cart.items()[0].quantity).toBe(2);
    await page.confirm();
    expect(cart.items()[0].quantity).toBe(5);
    await ask('زيده 5');
    expect(page.pending()?.title).toContain('from 5 to 10');
    await page.confirm();
    expect(cart.items()[0].quantity).toBe(10);
    expect(model.json).toHaveBeenCalledTimes(1);
  });

  it('does not save a cancelled proposal', async () => {
    await add(); await ask('make it 5'); page.cancel(); await page.confirm();
    expect(cart.items()[0].quantity).toBe(2);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('accepts the reported named request without depending on model classification', async () => {
    product.name = 'Apex Round Table';
    await cart.add('58', 10, null);
    await ask('update Apex Round Table Quantity to 5');
    expect(page.pending()?.title).toContain('from 10 to 5');
    expect(model.json).not.toHaveBeenCalled();
    await page.confirm();
    expect(cart.items()[0].quantity).toBe(5);
  });

  it('asks which item when the same product belongs to different events', async () => {
    await cart.save([{ productId: '58', quantity: 2, eventId: 'event-1' }, { productId: '58', quantity: 1, eventId: 'event-2' }]);
    await ask('make it 5');
    expect(page.pending()).toBeNull();
    expect(page.choices()?.list).toHaveLength(2);
    page.choices()!.pick(page.choices()!.list[1]);
    await page.confirm();
    expect(cart.items().map(item => item.quantity)).toEqual([2, 5]);
  });

  it('rejects quantities above stock including other event lines', async () => {
    await add();
    await cart.add('58', 4, 'other-event');
    await ask('make it 8');
    expect(page.pending()).toBeNull();
    expect(page.reply()).toContain('Only 10');
  });

  it('rechecks stock at confirmation', async () => {
    await add(); await ask('make it 5'); product.quantity = 3; await page.confirm();
    expect(cart.items()[0].quantity).toBe(2);
    expect(page.error()).toContain('Only 3');
  });

  it('rejects a stale proposal when cart quantities changed elsewhere', async () => {
    await add(); await ask('make it 5'); await cart.add('58', 1, null); await page.confirm();
    expect(cart.items()[0].quantity).toBe(3);
    expect(page.error()).toContain('cart changed');
  });

  it('clears the remembered item and pending action after an account switch', async () => {
    await add(); await ask('make it 5');
    session.user.update(user => ({ ...user!, id: 'customer-2', firebaseUid: 'uid-customer-2', cart: [] }));
    session.firebase.set({ uid: 'uid-customer-2', emailVerified: true });
    await page.confirm();
    expect(page.pending()).toBeNull();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('preserves quantities on a failed cart write', async () => {
    await add(); await ask('make it 5'); save.mockRejectedValueOnce(new Error('Offline')); await page.confirm();
    expect(cart.items()[0].quantity).toBe(2);
    expect(page.error()).toBe('Offline');
  });

  it('checks the full merged quantity when adding the same product again', async () => {
    await add(); product.quantity = 3; await ask('Add 2 Chair');
    expect(page.pending()).toBeNull();
    expect(page.reply()).toContain('Only 3');
  });
});
