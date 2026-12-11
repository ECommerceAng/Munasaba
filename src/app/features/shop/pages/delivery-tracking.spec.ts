import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { BehaviorSubject, of, throwError } from 'rxjs';
import { accountSession } from '@core/auth/account-access.testing';
import { AuthService } from '@core/auth/auth.service';
import { OrdersApiService } from '@core/api/orders-api.service';
import { SalesOrder } from '@core/models/order.model';
import { Rental } from '../../rentals/data-access/rental-api.models';
import { RentalService } from '../../rentals/data-access/rental.service';
import { ShopModule } from '../shop-module';
import { DeliveryTrackingPage } from './delivery-tracking';

const sale = (userId = '25'): SalesOrder => ({ id: '1', userId, orderNumber: 'ORD-1', orderStatus: 'shipped', createdAt: '2026-12-10',
  deliveryAddress: { city: 'Amman', street: 'Test street', phone: '123', contactName: 'Customer' }, items: [],
  statusHistory: [{ status: 'pending', at: '2026-12-09T09:00:00Z' }, { status: 'shipped', at: '2026-12-10T09:00:00Z' }],
} as unknown as SalesOrder);
const rental = (userId = '25'): Rental => ({ id: '1', userId, rentalNumber: 'RNT-1', rentalStatus: 'approved', createdAt: '2026-12-10',
  startDate: '2026-12-15', deliveryAddress: { city: 'Irbid' }, items: [],
  statusHistory: [{ status: 'approved', changedAt: '2026-12-10T08:00:00Z' }],
} as unknown as Rental);

describe('Customer delivery tracking', () => {
  let session: ReturnType<typeof accountSession>;
  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let query: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let mine: ReturnType<typeof vi.fn>;
  let listRentals: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    session = accountSession('customer', '25'); params = new BehaviorSubject(convertToParamMap({})); query = new BehaviorSubject(convertToParamMap({}));
    mine = vi.fn(async () => [sale(), sale('other')]); listRentals = vi.fn(() => of([rental(), rental('other')]));
    TestBed.configureTestingModule({ imports: [ShopModule], providers: [
      { provide: AuthService, useValue: session.auth }, { provide: OrdersApiService, useValue: { mine } },
      { provide: RentalService, useValue: { listRentals } },
      { provide: ActivatedRoute, useValue: { paramMap: params, queryParamMap: query, snapshot: { paramMap: params.value, queryParamMap: query.value } } },
    ] });
  });
  async function open() {
    const fixture = TestBed.createComponent(DeliveryTrackingPage); fixture.detectChanges();
    await vi.waitFor(() => expect(fixture.componentInstance.loading()).toBe(false)); await fixture.whenStable(); return fixture;
  }
  it('lists only the signed-in customer records and separates purchases from rentals', async () => {
    const fixture = await open(); const page = fixture.componentInstance;
    expect(page.deliveries()).toHaveLength(2); expect(listRentals).toHaveBeenCalledWith({ userId: '25' });
    page.filter.set('rental'); expect(page.filtered().map(d => d.number)).toEqual(['RNT-1']);
    expect(fixture.nativeElement.textContent).toContain('Track delivery');
  });
  it('uses type and ID together, so equal MockAPI IDs do not show a different request', async () => {
    const fixture = await open(); const page = fixture.componentInstance;
    params.next(convertToParamMap({ id: '1' })); query.next(convertToParamMap({ type: 'rental' })); await fixture.whenStable();
    expect(page.selected()?.number).toBe('RNT-1');
    expect(fixture.nativeElement.textContent).toContain('Approved — awaiting delivery');
    query.next(convertToParamMap({ type: 'sale' })); expect(page.selected()?.number).toBe('ORD-1');
    params.next(convertToParamMap({ id: 'other' })); await fixture.whenStable();
    expect(page.selected()).toBeUndefined(); expect(fixture.nativeElement.textContent).toContain('does not belong to your account');
  });
  it('shows recorded history times without inventing a courier location or missing timestamp', async () => {
    const fixture = await open(); const page = fixture.componentInstance; const order = page.deliveries().find(d => d.kind === 'sale')!;
    expect(page.stepIndex(order)).toBe(2); expect(page.stepDate(order, 'confirmed')).toBeNull();
    expect(page.stepDate(order, 'shipped')).toBe('2026-12-10T09:00:00Z');
    expect(page.validDate('invalid')).toBeNull(); expect(page.closed({ ...order, status: 'cancelled' })).toBe(true);
  });
  it('keeps successfully loaded orders visible when the rental endpoint fails', async () => {
    listRentals.mockReturnValue(throwError(() => new Error('Offline')));
    const fixture = await open(); const page = fixture.componentInstance;
    expect(page.deliveries()).toHaveLength(1); expect(page.rentalError()).not.toBe(''); expect(page.saleError()).toBe('');
  });
  it('refreshes status from the API and hides old account data immediately on logout', async () => {
    const fixture = await open(); const page = fixture.componentInstance;
    mine.mockResolvedValue([{ ...sale(), orderStatus: 'delivered' }]); await page.refresh();
    expect(page.deliveries().find(d => d.kind === 'sale')?.status).toBe('delivered');
    session.user.set(null); expect(page.deliveries()).toEqual([]); await fixture.whenStable();
    expect(page.loading()).toBe(false);
  });
  it('does not publish responses that arrive after the account changes', async () => {
    let finish!: (value: SalesOrder[]) => void;
    mine.mockReturnValue(new Promise<SalesOrder[]>(resolve => { finish = resolve; }));
    const fixture = TestBed.createComponent(DeliveryTrackingPage); fixture.detectChanges(); await Promise.resolve();
    session.user.set(null); fixture.detectChanges(); finish([sale()]); await fixture.whenStable();
    expect(fixture.componentInstance.deliveries()).toEqual([]);
  });
});
