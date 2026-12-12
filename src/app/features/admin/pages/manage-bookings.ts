import { completedReport, isCompleted } from '../data-access/admin-completed-report';
import { downloadReportPdf } from '../data-access/admin-report-pdf';
import { Component, DestroyRef, ElementRef, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AdminBookingsService, BookingMonitorData, MonitorBooking } from '../data-access/admin-bookings.service';
import { AdminRecordNamesService, emptyAdminNames } from '../data-access/admin-record-names.service';

@Component({ selector: 'app-manage-bookings', standalone: false, templateUrl: './manage-bookings.html', styleUrl: './manage-bookings.scss' })
export class ManageBookings implements OnInit {
  @ViewChild('bookingDialog') private dialog?: ElementRef<HTMLDialogElement>;
  private readonly api = inject(AdminBookingsService);
  private readonly labels = inject(AdminRecordNamesService);
  readonly names = signal(emptyAdminNames());
  private readonly destroyRef = inject(DestroyRef);
  private detailRequest = 0;
  readonly data = signal<BookingMonitorData | null>(null);
  readonly loading = signal(false);
  readonly selected = signal<MonitorBooking | null>(null);
  readonly detailLoading = signal(false);
  readonly detailError = signal('');
  readonly query = signal('');
  readonly type = signal('');
  readonly status = signal('');
  readonly payment = signal('');
  readonly page = signal(1);
  readonly pageSize = 10;
  readonly bookings = computed(() => (this.data()?.bookings ?? []).filter((booking) => booking.type !== 'catering'));
  readonly invalidCount = computed(() => this.bookings().filter((item) => item.invalidData).length);
  readonly statuses = computed(() => [...new Set(this.bookings().map((item) => item.status))].sort());
  readonly payments = computed(() => [...new Set(this.bookings().map((item) => item.paymentStatus))].sort());
  readonly filtered = computed(() => {
    const query = this.query().trim().toLowerCase();
    return this.bookings().filter((booking) => (!this.type() || booking.type === this.type()) &&
      (!this.status() || booking.status === this.status()) && (!this.payment() || booking.paymentStatus === this.payment()) &&
      (!query || [this.title(booking), this.customer(booking), this.company(booking), booking.number, booking.id, booking.listingName, booking.record['userId'], booking.record['companyId'], booking.record['serviceId'], booking.record['eventId']]
        .some((value) => String(value ?? '').toLowerCase().includes(query))))
      .sort((a, b) => this.timestamp(b.record['createdAt']) - this.timestamp(a.record['createdAt']));
  });
  readonly pageCount = computed(() => Math.max(1, Math.ceil(this.filtered().length / this.pageSize)));
  readonly currentPage = computed(() => Math.min(this.page(), this.pageCount()));
  readonly visible = computed(() => this.filtered().slice((this.currentPage() - 1) * this.pageSize, this.currentPage() * this.pageSize));
  readonly summary = computed(() => [
    { label: 'Bookings in scope', count: this.bookings().length },
    { label: 'Venue bookings', count: this.bookings().filter((item) => item.type === 'venue').length },
    { label: 'Service bookings', count: this.bookings().filter((item) => item.type === 'service').length },
    { label: 'Unclassified bookings', count: this.bookings().filter((item) => item.type === 'unknown').length },
  ]);
  ngOnInit(): void {
    this.labels.load().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(names => this.names.set(names));
    this.loading.set(true);
    this.api.load().pipe(takeUntilDestroyed(this.destroyRef)).subscribe((data) => { this.data.set(data); this.loading.set(false); });
  }
  search(value: string): void { this.query.set(value); this.page.set(1); }
  filterType(value: string): void { this.type.set(value); this.page.set(1); }
  filterStatus(value: string): void { this.status.set(value); this.page.set(1); }
  filterPayment(value: string): void { this.payment.set(value); this.page.set(1); }
  view(booking: MonitorBooking): void {
    this.reportError.set('');
    const request = ++this.detailRequest;
    this.selected.set(booking); this.detailLoading.set(true); this.detailError.set('');
    if (!this.dialog?.nativeElement.open) this.dialog?.nativeElement.showModal?.();
    this.api.get(booking.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (fresh) => { if (request === this.detailRequest) { this.selected.set(fresh); this.detailLoading.set(false); } },
      error: () => { if (request === this.detailRequest) {
        this.detailLoading.set(false); this.detailError.set('Latest details could not be loaded. Showing the previously loaded booking. Reload the page for current information.');
      } },
    });
  }
  readonly exporting = signal(false);
  readonly reportError = signal('');
  get canExportReport(): boolean {
    const selected = this.selected();
    return !!selected && isCompleted(selected.status) && !this.detailLoading() && !this.detailError();
  }
  async exportCompleted(): Promise<void> {
    const selected = this.selected();
    if (!selected || !this.canExportReport || this.exporting()) return;
    this.exporting.set(true); this.reportError.set('');
    try {
      const title = 'Booking: ' + this.title(selected);
      await downloadReportPdf(completedReport(title, selected.status, { ...selected.record, listingName: selected.listingName, bookingType: selected.type }), 'Finalized record', new Date().toLocaleString('en-GB'));
    } catch { this.reportError.set('The PDF could not be downloaded. Please try again.'); }
    finally { this.exporting.set(false); }
  }
  close(): void { ++this.detailRequest; this.dialog?.nativeElement.close?.(); this.selected.set(null); this.detailLoading.set(false); }
  rows(value: unknown): Record<string, unknown>[] { return Array.isArray(value) ? value.filter((item) => item && typeof item === 'object' && !Array.isArray(item)) : []; }
  title(booking: MonitorBooking): string { return this.labels.name(booking.listingName) || this.labels.title(booking.record, this.names(), 'Booking details'); }
  customer(booking: MonitorBooking): string { return this.labels.customer(booking.record, this.names()); }
  company(booking: MonitorBooking): string { return this.labels.company(booking.record, this.names()); }
  field(value: unknown, key: string): unknown { return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>)[key] : undefined; }
  text(value: unknown): string {
    if (value === null || value === undefined || value === '' || value === 'unknown' || /invalid faker method/i.test(String(value))) return 'Unavailable';
    if (typeof value === 'boolean') return value ? 'Yes' : 'No';
    return typeof value === 'object' ? JSON.stringify(value) : String(value);
  }
  money(value: unknown): string {
    return value !== null && value !== undefined && value !== '' && ['string', 'number'].includes(typeof value) && Number.isFinite(Number(value))
      ? Number(value).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : 'Unavailable';
  }
  private timestamp(value: unknown): number { const date = typeof value === 'string' ? Date.parse(value) : NaN; return Number.isFinite(date) ? date : 0; }
  date(value: unknown): string { const date = this.timestamp(value); return date ? new Date(date).toLocaleString('en-GB') : 'Unavailable'; }
  typeLabel(value: string): string { return value === 'venue' ? 'Venue' : value === 'service' ? 'Service' : 'Unclassified'; }
}
