import { TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { SharedModule } from '@shared/shared-module';
import { of, Subject, throwError } from 'rxjs';
import { AdminTransactionsService, MonitorTransaction } from '../data-access/admin-transactions.service';
import { ManageTransactions } from './manage-transactions';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { AdminUsersApiService, AdminCompaniesApiService } from '../data-access/admin-accounts.service';
import { AdminProductsService } from '../data-access/admin-products.service';

describe('ManageTransactions', () => {
  const order: MonitorTransaction = { id: '1', kind: 'order', number: 'ORD-1', status: 'confirmed', paymentStatus: 'paid',
    createdAt: '2026-12-08T10:00:00Z', record: { userId: '5', companyId: '2', items: [{ productName: 'Event Chair', quantity: 3 }],
      statusHistory: [{ status: 'confirmed', at: '2026-12-08T10:00:00Z' }], totalPrice: 123 },
  };
  const rental: MonitorTransaction = { ...order, kind: 'rental', number: 'RNT-1', status: 'returned', paymentStatus: 'pending',
    createdAt: '2026-12-09T10:00:00Z', record: { ...order.record, rentalDays: 5, depositStatus: 'held', statusHistory: [{ status: 'returned', changedAt: '2026-12-09T10:00:00Z', lateDays: 2, lateFee: 20 }] },
  };
  let api: { load: ReturnType<typeof vi.fn>; get: ReturnType<typeof vi.fn> };
  beforeEach(async () => {
    api = { load: vi.fn(() => of({ orders: { data: [order], failed: false }, rentals: { data: [rental], failed: false } })), get: vi.fn(() => of(order)) };
    await TestBed.configureTestingModule({ declarations: [ManageTransactions], imports: [SharedModule, FormsModule],
      providers: [{ provide: AdminTransactionsService, useValue: api },
        { provide: AdminUsersApiService, useValue: { list: () => of([{ id: '5', fullName: 'Maya Customer' }]) } },
        { provide: AdminCompaniesApiService, useValue: { list: () => of([{ id: '2', name: 'Event Equipment' }]) } },
        { provide: AdminProductsService, useValue: { list: () => of([]) } },
        { provide: ActivatedRoute, useValue: { queryParamMap: of(convertToParamMap({})) } }],
    }).compileComponents();
  });
  function create() { const fixture = TestBed.createComponent(ManageTransactions); fixture.detectChanges(); return fixture; }
  it('requires confirmed completed status for both purchase and rental reports', () => {
    const fixture = create(); const page = fixture.componentInstance;
    for (const transaction of [order, rental]) {
      api.get.mockReturnValue(of(transaction)); page.view(transaction); expect(page.canExportReport).toBe(transaction.status === 'returned');
      const completed = { ...transaction, status: 'completed' };
      api.get.mockReturnValue(of(completed)); page.view(completed); fixture.detectChanges(); expect(page.canExportReport).toBe(true);
      expect(fixture.nativeElement.querySelector('dialog').textContent).toContain('Download full report');
      page.detailError.set('Could not verify'); expect(page.canExportReport).toBe(false);
    }
  });
  it('opens the transaction type and status selected from the dashboard', () => {
    TestBed.overrideProvider(ActivatedRoute, { useValue: { queryParamMap: of(convertToParamMap({ kind: 'rental', status: 'returned' })) } });
    const page = create().componentInstance;
    expect(page.kind()).toBe('rental'); expect(page.status()).toBe('returned'); expect(page.filtered()).toEqual([rental]);
  });

  it('sorts newest first and filters type, process, payment, and product snapshots', () => {
    const page = create().componentInstance;
    expect(page.visible()[0].kind).toBe('rental');
    page.filterKind('order'); page.filterStatus('confirmed'); page.filterPayment('paid'); page.search('EVENT CHAIR');
    expect(page.filtered()).toEqual([order]);
    page.filterKind('rental'); expect(page.status()).toBe(''); expect(page.payment()).toBe('');
    expect(page.filtered()).toEqual([rental]);
  });

  it('offers View only and displays rental process history in the popup', () => {
    const fixture = create(); const page = fixture.componentInstance;
    const labels = Array.from(fixture.nativeElement.querySelectorAll('button')).map((button) => (button as HTMLButtonElement).textContent?.trim());
    expect(labels).not.toContain('Edit'); expect(labels).not.toContain('Delete'); expect(labels).not.toContain('Confirm');
    const dialog = fixture.nativeElement.querySelector('dialog') as HTMLDialogElement;
    dialog.showModal = vi.fn(); dialog.close = vi.fn();
    api.get.mockReturnValue(of(rental));
    fixture.nativeElement.querySelector('[aria-label="View rental: Event Chair"]').click(); fixture.detectChanges();
    expect(dialog.showModal).toHaveBeenCalled(); expect(api.get).toHaveBeenCalledWith('rental', '1');
    expect(fixture.nativeElement.querySelector('dialog form')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Rental days'); expect(page.history()[0].lateFee).toBe(20);
  });

  it('keeps previous data and explains when fetching current details fails', () => {
    api.get.mockReturnValue(throwError(() => new Error('offline')));
    const page = create().componentInstance; page.view(order);
    expect(page.selected()).toEqual(order); expect(page.detailError()).toContain('previously loaded record'); expect(page.detailLoading()).toBe(false);
  });

  it('does not let a late response replace the selected transaction', () => {
    const pending = new Subject<MonitorTransaction>(); const page = create().componentInstance;
    api.get.mockReturnValueOnce(pending).mockReturnValueOnce(of(rental));
    page.view(order); page.view(rental); pending.next(order); pending.complete();
    expect(page.selected()).toEqual(rental);
    page.close(); expect(page.selected()).toBeNull();
  });

  it('shows partial source failures while preserving the available records', () => {
    api.load.mockReturnValue(of({ orders: { data: [order], failed: false }, rentals: { data: [], failed: true } }));
    const page = create().componentInstance;
    expect(page.failedSources()).toEqual(['rentals']); expect(page.transactions()).toEqual([order]);
  });

  it('displays missing prices and dates accurately instead of inventing zeros', () => {
    const page = create().componentInstance;
    expect(page.money(null)).toBe('Unavailable'); expect(page.money('invalid')).toBe('Unavailable');
    expect(page.money(0)).toBe('0.00'); expect(page.date('invalid')).toBe('Unavailable');
    expect(page.text('Invalid faker method - random.word')).toBe('Unavailable');
  });
  it('shows product, customer and company names on cards and details without transaction codes', () => {
    const fixture = create(); const page = fixture.componentInstance;
    expect(fixture.nativeElement.textContent).toContain('Event Chair');
    expect(fixture.nativeElement.textContent).toContain('Maya Customer');
    expect(fixture.nativeElement.textContent).toContain('Event Equipment');
    expect(fixture.nativeElement.textContent).not.toMatch(/ORD-1|RNT-1|Customer ID|Company ID/);
    page.search('maya customer'); expect(page.filtered()).toHaveLength(2);
    page.search('event equipment'); expect(page.filtered()).toHaveLength(2);
    page.view(order); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('dialog').textContent).toContain('Maya Customer');
    expect(api.get).toHaveBeenCalledWith('order', '1');
  });
});
