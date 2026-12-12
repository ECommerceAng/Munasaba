import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { of, throwError } from 'rxjs';
import { SharedModule } from '@shared/shared-module';
import { RentalAvailability } from '@shared/components/rental-availability';
import { CartItem } from '@core/models/order.model';
import { CartService } from '../../shop/data-access/cart.service';
import { RentalService } from './rental.service';

describe('Rental calendar range selection', () => {
  const product = { id: '59', companyId: '5', name: 'Chairs', stock: 10, dailyRate: 3,
    deliveryFee: 5, depositPerItem: 2, minimumDays: 1, availabilityEnd: '2027-12-31' };
  let items = signal<CartItem[]>([]);
  let api: { loadProduct: ReturnType<typeof vi.fn>; loadReservations: ReturnType<typeof vi.fn> };
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-10T09:00:00Z'));
    items = signal<CartItem[]>([]);
    api = { loadProduct: vi.fn(() => of(product)), loadReservations: vi.fn(() => of([
      { productId: '59', companyId: '5', startDate: '2026-12-11', endDate: '2026-12-11', quantity: null, kind: 'block' },
      { productId: '59', companyId: '5', startDate: '2026-12-12', endDate: '2026-12-13', quantity: 5, kind: 'rental' },
    ])) };
    TestBed.configureTestingModule({ imports: [SharedModule], providers: [
      { provide: RentalService, useValue: api }, { provide: CartService, useValue: { items } },
    ] });
  });
  afterEach(() => vi.useRealTimers());
  async function open() {
    const fixture = TestBed.createComponent(RentalAvailability);
    fixture.componentRef.setInput('productId', '59'); fixture.componentRef.setInput('quantity', 4);
    fixture.detectChanges(); await vi.waitFor(() => expect(fixture.componentInstance.loading()).toBe(false));
    await fixture.whenStable(); return fixture;
  }
  const day = (calendar: RentalAvailability, date: string) => calendar.rows().find(item => item.startDate === date)!;

  it('selects start then return date, emits incomplete state first and highlights the range', async () => {
    const fixture = await open(); const calendar = fixture.componentInstance; const selected = vi.fn();
    calendar.periodSelected.subscribe(selected);
    fixture.nativeElement.querySelector('[data-date="2026-12-12"]').click(); await fixture.whenStable();
    expect(selected).toHaveBeenLastCalledWith({ startDate: '2026-12-12', endDate: '' });
    expect(calendar.choosingEnd()).toBe(true); expect(calendar.selectionAvailable()).toBe(false);
    fixture.nativeElement.querySelector('[data-date="2026-12-14"]').click(); await fixture.whenStable();
    expect(selected).toHaveBeenLastCalledWith({ startDate: '2026-12-12', endDate: '2026-12-14' });
    expect(calendar.days()).toBe(2); expect(calendar.selectionAvailable()).toBe(true);
    expect(fixture.nativeElement.querySelector('[data-date="2026-12-13"]').classList.contains('in-range')).toBe(true);
    expect(calendar.selectionQuote()?.available).toBe(5);
  });
  it('rejects periods crossing maintenance even if the return day is otherwise free', async () => {
    const fixture = await open(); const calendar = fixture.componentInstance;
    calendar.pick(day(calendar, '2026-12-10'));
    expect(day(calendar, '2026-12-12').state).toBe('unavailable');
    const selected = vi.fn(); calendar.periodSelected.subscribe(selected);
    calendar.pick(day(calendar, '2026-12-12')); expect(selected).not.toHaveBeenCalled();
    expect(calendar.selectedEndDate()).toBe('');
    // Return day is excluded, so returning on the maintenance day itself remains valid.
    expect(day(calendar, '2026-12-11').canRent).toBe(true);
  });
  it('colors low stock separately from closed and past days', async () => {
    const fixture = await open(); fixture.componentRef.setInput('quantity', 6); await fixture.whenStable();
    expect(day(fixture.componentInstance, '2026-12-12')).toMatchObject({ state: 'insufficient', available: 5, canRent: false });
    expect(day(fixture.componentInstance, '2026-12-11').state).toBe('unavailable');
    expect(day(fixture.componentInstance, '2026-12-09').state).toBe('unavailable');
    expect(fixture.nativeElement.querySelector('[data-date="2026-12-12"]').disabled).toBe(true);
  });
  it('checks the entire range for stock and reacts to cart and quantity changes', async () => {
    const fixture = await open(); const calendar = fixture.componentInstance;
    calendar.pick(day(calendar, '2026-12-12')); calendar.pick(day(calendar, '2026-12-14'));
    items.set([{ id: 'cart', productId: '59', offerType: 'rent', quantity: 2, eventId: null, startDate: '2026-12-12', endDate: '2026-12-13' }]);
    await fixture.whenStable();
    expect(calendar.selectedEndDate()).toBe(''); expect(calendar.selectedDate()).toBe('');
    expect(calendar.selectionAvailable()).toBe(false); expect(calendar.selectionNotice()).not.toBe('');
    fixture.componentRef.setInput('quantity', 3); await fixture.whenStable();
    calendar.pick(day(calendar, '2026-12-12')); calendar.pick(day(calendar, '2026-12-14'));
    expect(calendar.selectionAvailable()).toBe(true);
  });
  it('blocks a return date crossing a middle day with too little stock, even when both endpoints are free', async () => {
    api.loadProduct.mockReturnValue(of({ ...product, stock: 20 }));
    api.loadReservations.mockReturnValue(of([{ productId: '59', companyId: '5', startDate: '2026-12-16', endDate: '2026-12-17', quantity: 12, kind: 'rental' }]));
    const fixture = await open(); const calendar = fixture.componentInstance;
    fixture.componentRef.setInput('quantity', 9); await fixture.whenStable();
    expect(day(calendar, '2026-12-13').canRent).toBe(true);
    const freeEndpoint = day(calendar, '2026-12-17'); expect(freeEndpoint.canRent).toBe(true);
    calendar.pick(day(calendar, '2026-12-13')); await fixture.whenStable();
    expect(day(calendar, '2026-12-17')).toMatchObject({ canRent: false, state: 'insufficient', available: 8 });
    expect(fixture.nativeElement.querySelector('[data-date="2026-12-17"]').disabled).toBe(true);
    calendar.pick(freeEndpoint); expect(calendar.selectedEndDate()).toBe('');
    calendar.pick(day(calendar, '2026-12-16')); expect(calendar.selectionAvailable()).toBe(true);
  });
  it('invalidates selected dates after increasing quantity and keeps only a still-valid start', async () => {
    const fixture = await open(); const calendar = fixture.componentInstance;
    calendar.pick(day(calendar, '2026-12-10')); calendar.pick(day(calendar, '2026-12-11'));
    fixture.componentRef.setInput('quantity', 11); await fixture.whenStable();
    expect(calendar.selectedDate()).toBe(''); expect(calendar.selectedEndDate()).toBe('');
    fixture.componentRef.setInput('quantity', 4); await fixture.whenStable();
    calendar.pick(day(calendar, '2026-12-12')); calendar.pick(day(calendar, '2026-12-14'));
    // A new reservation later in the selected range leaves the first day available.
    items.set([{ productId: '59', quantity: 8, offerType: 'rent', eventId: null, startDate: '2026-12-13', endDate: '2026-12-14' }]);
    await fixture.whenStable();
    expect(calendar.selectedDate()).toBe('2026-12-12'); expect(calendar.selectedEndDate()).toBe(''); expect(calendar.choosingEnd()).toBe(true);
  });
  it('enforces minimum days and prevents same-day or earlier return', async () => {
    api.loadProduct.mockReturnValue(of({ ...product, minimumDays: 3 }));
    const fixture = await open(); const calendar = fixture.componentInstance; calendar.pick(day(calendar, '2026-12-13'));
    expect(day(calendar, '2026-12-13').canRent).toBe(false); expect(day(calendar, '2026-12-12').canRent).toBe(false);
    expect(day(calendar, '2026-12-15').canRent).toBe(false); expect(day(calendar, '2026-12-16').canRent).toBe(true);
  });
  it('supports cross-month selection and a return exactly on the availability cutoff', async () => {
    api.loadProduct.mockReturnValue(of({ ...product, availabilityEnd: '2027-01-01' }));
    const fixture = await open(); const calendar = fixture.componentInstance;
    calendar.pick(day(calendar, '2026-12-30')); expect(calendar.canGoNext()).toBe(true);
    calendar.move(1); calendar.pick(day(calendar, '2027-01-01'));
    expect(calendar.selectionAvailable()).toBe(true); expect(calendar.days()).toBe(2);
    expect(calendar.selectedDate()).toBe('2026-12-30'); expect(calendar.selectedEndDate()).toBe('2027-01-01');
  });
  it('clears a complete selection before choosing a new start', async () => {
    const fixture = await open(); const calendar = fixture.componentInstance;
    calendar.pick(day(calendar, '2026-12-12')); calendar.pick(day(calendar, '2026-12-14'));
    calendar.pick(day(calendar, '2026-12-15'));
    expect(calendar.selectedEndDate()).toBe(''); expect(calendar.selectionAvailable()).toBe(false);
    calendar.clearSelection(); expect(calendar.selectedDate()).toBe(''); expect(calendar.choosingEnd()).toBe(false);
  });
  it('aligns weekdays and supports leap months and navigation boundaries', async () => {
    api.loadProduct.mockReturnValue(of({ ...product, availabilityEnd: '2028-03-02' }));
    const fixture = await open(); const calendar = fixture.componentInstance;
    expect(calendar.leadingDays()).toHaveLength(2); expect(calendar.rows()).toHaveLength(31);
    calendar.move(-1); expect(calendar.month()).toBe('2026-12-01');
    calendar.moveTo('2028-02-05'); expect(calendar.rows()).toHaveLength(29);
    calendar.move(1); expect(calendar.canGoNext()).toBe(false); expect(day(calendar, '2028-03-02').canRent).toBe(false);
  });
  it('restores incoming dates without emitting and blocks invalid quantities', async () => {
    const fixture = await open(); const calendar = fixture.componentInstance; const selected = vi.fn(); calendar.periodSelected.subscribe(selected);
    fixture.componentRef.setInput('selectedStart', '2027-01-12'); fixture.componentRef.setInput('selectedEnd', '2027-01-14'); await fixture.whenStable();
    expect(calendar.month()).toBe('2027-01-01'); expect(calendar.selectionAvailable()).toBe(true); expect(selected).not.toHaveBeenCalled();
    fixture.componentRef.setInput('quantity', 0.75);
    await fixture.whenStable();
    expect(calendar.rows()).toHaveLength(31);
    expect(calendar.selectedDate()).toBe('2027-01-12');
    expect(calendar.selectedEndDate()).toBe('2027-01-14');
    expect(calendar.selectionQuote()).toBeNull();
    expect(calendar.selectionAvailable()).toBe(false);
    expect(selected).not.toHaveBeenCalled();
  });
  it('keeps the calendar usable and lets customers select a range before entering quantity', async () => {
    const fixture = await open();
    const calendar = fixture.componentInstance;
    const selected = vi.fn();
    calendar.periodSelected.subscribe(selected);
    fixture.componentRef.setInput('quantity', null);
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('[data-date="2026-12-11"]').disabled).toBe(true);
    fixture.nativeElement.querySelector('[data-date="2026-12-12"]').click();
    await fixture.whenStable();
    expect(calendar.choosingEnd()).toBe(true);
    fixture.nativeElement.querySelector('[data-date="2026-12-14"]').click();
    await fixture.whenStable();
    expect(selected).toHaveBeenLastCalledWith({ startDate: '2026-12-12', endDate: '2026-12-14' });
    expect(calendar.selectionAvailable()).toBe(false);

    fixture.componentRef.setInput('quantity', 4);
    await fixture.whenStable();
    expect(calendar.selectionAvailable()).toBe(true);
    expect(calendar.selectionQuote()?.available).toBe(5);
  });
  it('fails closed on availability API errors', async () => {
    api.loadReservations.mockReturnValue(throwError(() => new Error('Availability API offline')));
    const fixture = await open(); expect(fixture.componentInstance.rows()).toEqual([]);
    expect(fixture.componentInstance.selectionAvailable()).toBe(false);
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('Availability API offline');
  });
});
