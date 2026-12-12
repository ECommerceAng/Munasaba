import { TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { SharedModule } from '@shared/shared-module';
import { of, Subject, throwError } from 'rxjs';
import { AdminBookingsService, MonitorBooking } from '../data-access/admin-bookings.service';
import { ManageBookings } from './manage-bookings';
import { AdminUsersApiService, AdminCompaniesApiService } from '../data-access/admin-accounts.service';
import { AdminProductsService } from '../data-access/admin-products.service';

describe('ManageBookings', () => {
  const venue: MonitorBooking = { id: '1', number: 'BKG-1', type: 'venue', listingName: 'Amman Hall', status: 'confirmed',
    paymentStatus: 'paid', invalidData: false, record: { userId: '5', companyId: '2', serviceId: '1', createdAt: '2026-12-08T10:00:00Z', bookingDate: '2026-12-20', guestsCount: 80,
      statusHistory: [{ status: 'confirmed', changedAt: '2026-12-08T10:00:00Z' }] },
  };
  const service: MonitorBooking = { ...venue, id: '2', type: 'service', number: 'BKG-2', listingName: 'Event Planning', paymentStatus: 'pending' };
  const invalid: MonitorBooking = { ...venue, id: '3', type: 'unknown', status: 'unknown', invalidData: true };
  let api: { load: ReturnType<typeof vi.fn>; get: ReturnType<typeof vi.fn> };
  beforeEach(async () => {
    api = { load: vi.fn(() => of({ bookings: [venue, service, invalid, { ...venue, id: '4', type: 'catering' }], bookingsFailed: false, listingsFailed: false })), get: vi.fn(() => of(venue)) };
    await TestBed.configureTestingModule({ declarations: [ManageBookings], imports: [SharedModule, FormsModule], providers: [
      { provide: AdminBookingsService, useValue: api },
      { provide: AdminUsersApiService, useValue: { list: () => of([{ id: '5', fullName: 'Maya Customer' }]) } },
      { provide: AdminCompaniesApiService, useValue: { list: () => of([{ id: '2', name: 'Event Services' }]) } },
      { provide: AdminProductsService, useValue: { list: () => of([]) } },
    ] }).compileComponents();
  });
  function create() { const fixture = TestBed.createComponent(ManageBookings); fixture.detectChanges(); return fixture; }
  it('offers a full report only after completed status is confirmed by the detail request', () => {
    const fixture = create(); const page = fixture.componentInstance;
    page.view(venue); fixture.detectChanges(); expect(page.canExportReport).toBe(false);
    const pending = new Subject<MonitorBooking>(); api.get.mockReturnValue(pending);
    page.view({ ...venue, status: 'completed' }); expect(page.canExportReport).toBe(false);
    pending.next({ ...venue, status: 'completed' }); pending.complete(); fixture.detectChanges();
    expect(page.canExportReport).toBe(true); expect(fixture.nativeElement.querySelector('dialog').textContent).toContain('Download full report');
    page.detailError.set('Could not verify'); fixture.detectChanges(); expect(page.canExportReport).toBe(false);
  });

  it('filters venue and service processes and keeps unknown records visible without taking over catering', () => {
    const page = create().componentInstance; expect(page.bookings().length).toBe(3); expect(page.invalidCount()).toBe(1);
    page.filterType('venue'); page.search('AMMAN'); page.filterStatus('confirmed'); page.filterPayment('paid'); expect(page.filtered()).toEqual([venue]);
    page.filterType('service'); page.search(''); page.filterPayment('pending'); expect(page.filtered()).toEqual([service]);
  });

  it('offers only View, displays a compact booking popup, and closes on Escape', () => {
    const fixture = create(); const page = fixture.componentInstance;
    const labels = Array.from(fixture.nativeElement.querySelectorAll('button')).map((button) => (button as HTMLButtonElement).textContent?.trim());
    expect(labels).not.toContain('Edit'); expect(labels).not.toContain('Delete'); expect(labels).not.toContain('Approve');
    const dialog = fixture.nativeElement.querySelector('dialog') as HTMLDialogElement; dialog.showModal = vi.fn(); dialog.close = vi.fn();
    fixture.nativeElement.querySelector('[aria-label="View booking: Amman Hall"]').click(); fixture.detectChanges();
    expect(dialog.showModal).toHaveBeenCalled(); expect(api.get).toHaveBeenCalledWith('1');
    expect(fixture.nativeElement.querySelector('dialog form')).toBeNull(); expect(fixture.nativeElement.querySelector('dialog').textContent).not.toContain('Booking process history');
    dialog.dispatchEvent(new Event('cancel', { cancelable: true })); expect(page.selected()).toBeNull();
  });

  it('retains the previous record if latest details cannot be fetched', () => {
    api.get.mockReturnValue(throwError(() => new Error('offline')));
    const page = create().componentInstance; page.view(venue);
    expect(page.selected()).toEqual(venue); expect(page.detailError()).toContain('previously loaded booking'); expect(page.detailLoading()).toBe(false);
  });

  it('does not let late responses replace the currently selected booking', () => {
    const pending = new Subject<MonitorBooking>(); const page = create().componentInstance;
    api.get.mockReturnValueOnce(pending).mockReturnValueOnce(of(service)); page.view(venue); page.view(service); pending.next(venue); pending.complete();
    expect(page.selected()).toEqual(service);
  });

  it('displays source failures and missing data accurately', () => {
    api.load.mockReturnValue(of({ bookings: [], bookingsFailed: true, listingsFailed: false }));
    const fixture = create(); const page = fixture.componentInstance;
    expect(fixture.nativeElement.textContent).toContain('Bookings could not be loaded');
    expect(page.money(null)).toBe('Unavailable'); expect(page.money(0)).toBe('0.00');
    expect(page.date('Invalid faker method - random.word')).toBe('Unavailable'); expect(page.text('unknown')).toBe('Unavailable');
  });
  it('uses venue and customer names on the card and in the popup while keeping booking IDs internal', () => {
    const fixture = create(); const page = fixture.componentInstance;
    expect(fixture.nativeElement.textContent).toContain('Amman Hall');
    expect(fixture.nativeElement.textContent).toContain('Maya Customer');
    expect(fixture.nativeElement.textContent).toContain('Event Services');
    expect(fixture.nativeElement.textContent).not.toMatch(/BKG-[123]|Customer ID|Company ID/);
    page.search('maya customer'); expect(page.filtered()).toHaveLength(3);
    page.view(venue); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('dialog').textContent).toContain('Amman Hall');
    expect(fixture.nativeElement.querySelector('dialog').textContent).toContain('Maya Customer');
    expect(api.get).toHaveBeenCalledWith('1');
  });
});
