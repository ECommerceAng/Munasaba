import { completedReport, isCompleted } from '../data-access/admin-completed-report';
import { downloadReportPdf } from '../data-access/admin-report-pdf';
import { formatAdminDetail } from '../components/admin-detail-format';
import { Component, DestroyRef, ElementRef, Injector, OnInit, ViewChild, afterNextRender, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { AdminTransactionsService, MonitorTransaction, TransactionData } from '../data-access/admin-transactions.service';
import { AdminRecordNamesService, emptyAdminNames } from '../data-access/admin-record-names.service';

@Component({
  selector: 'app-manage-transactions', standalone: false,
  templateUrl: './manage-transactions.html', styleUrl: './manage-transactions.scss',
})
export class ManageTransactions implements OnInit {
  @ViewChild('transactionDialog') private dialog?: ElementRef<HTMLDialogElement>;
  private readonly api = inject(AdminTransactionsService);
  private readonly labels = inject(AdminRecordNamesService);
  readonly names = signal(emptyAdminNames());
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly injector = inject(Injector);
  private readonly router = inject(Router, { optional: true });
  private detailRequest = 0;
  readonly data = signal<TransactionData | null>(null);
  readonly loading = signal(false);
  readonly selected = signal<MonitorTransaction | null>(null);
  readonly detailLoading = signal(false);
  readonly detailError = signal('');
  readonly query = signal('');
  readonly kind = signal('');
  readonly status = signal('');
  readonly payment = signal('');
  readonly page = signal(1);
  readonly pageSize = 10;
  readonly transactions = computed(() => [...(this.data()?.orders.data ?? []), ...(this.data()?.rentals.data ?? [])]);
  readonly sourceFiltered = computed(() => this.transactions().filter((item) => !this.kind() || item.kind === this.kind()));
  readonly statuses = computed(() => [...new Set(this.sourceFiltered().map((item) => item.status))].sort());
  readonly paymentStatuses = computed(() => [...new Set(this.sourceFiltered().map((item) => item.paymentStatus))].sort());
  readonly failedSources = computed(() => {
    const data = this.data();
    return data ? [data.orders.failed ? 'purchase orders' : '', data.rentals.failed ? 'rentals' : ''].filter(Boolean) : [];
  });
  readonly filtered = computed(() => {
    const query = this.query().trim().toLowerCase();
    return this.sourceFiltered().filter((item) => (!this.status() || item.status === this.status()) &&
      (!this.payment() || item.paymentStatus === this.payment()) && (!query ||
        [this.title(item), this.customer(item), this.company(item), item.number, item.id, item.record['userId'], item.record['companyId'], item.record['eventId'],
          ...this.rows(item.record['items']).map((row) => row['productName'])]
          .some((value) => String(value ?? '').toLowerCase().includes(query))))
      .sort((a, b) => this.timestamp(b.createdAt) - this.timestamp(a.createdAt));
  });
  readonly pageCount = computed(() => Math.max(1, Math.ceil(this.filtered().length / this.pageSize)));
  readonly currentPage = computed(() => Math.min(this.page(), this.pageCount()));
  readonly visible = computed(() => this.filtered().slice((this.currentPage() - 1) * this.pageSize, this.currentPage() * this.pageSize));
  readonly history = computed(() => this.rows(this.selected()?.record['statusHistory']).map((entry) => ({
    status: this.text(entry['status']), date: this.date(entry['changedAt'] ?? entry['at']),
    lateDays: entry['lateDays'], lateFee: entry['lateFee'],
  })));

  ngOnInit(): void {
    this.labels.load(true).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(names => this.names.set(names));
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      const kind = params.get('kind');
      this.filterKind(kind === 'order' || kind === 'rental' ? kind : '');
      this.filterStatus(params.get('status') ?? '');
      if (kind !== 'rental' && kind !== 'order') return;
      const parameter = kind === 'rental' ? 'rentalId' : 'orderId';
      const transactionId = params.get(parameter);
      if (transactionId) afterNextRender(() => {
        const current = this.route.snapshot.queryParamMap;
        if (current.get('kind') === kind && current.get(parameter) === transactionId) this.openDetails(kind, transactionId, null);
      }, { injector: this.injector });
    });
    this.loading.set(true);
    this.api.load().pipe(takeUntilDestroyed(this.destroyRef)).subscribe((data) => { this.data.set(data); this.loading.set(false); });
  }
  search(value: string): void { this.query.set(value); this.page.set(1); }
  filterKind(value: string): void { this.kind.set(value); this.status.set(''); this.payment.set(''); this.page.set(1); }
  filterStatus(value: string): void { this.status.set(value); this.page.set(1); }
  filterPayment(value: string): void { this.payment.set(value); this.page.set(1); }

  view(transaction: MonitorTransaction): void {
    this.openDetails(transaction.kind, transaction.id, transaction);
  }

  private openDetails(kind: MonitorTransaction['kind'], id: string, transaction: MonitorTransaction | null): void {
    this.reportError.set('');
    const request = ++this.detailRequest;
    this.selected.set(transaction); this.detailLoading.set(true); this.detailError.set('');
    if (!this.dialog?.nativeElement.open) this.dialog?.nativeElement.showModal?.();
    this.api.get(kind, id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (fresh) => { if (request === this.detailRequest) { this.selected.set(fresh); this.detailLoading.set(false); } },
      error: () => { if (request === this.detailRequest) {
        this.detailLoading.set(false); this.detailError.set(transaction ? 'Latest details could not be loaded. Showing the previously loaded record. Reload the page for current information.' : 'Transaction details could not be loaded.');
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
      const title = (selected.kind === 'order' ? 'Purchase order: ' : 'Rental transaction: ') + this.title(selected);
      await downloadReportPdf(completedReport(title, selected.status, { ...selected.record, transactionType: selected.kind }), 'Finalized record', new Date().toLocaleString('en-GB'));
    } catch { this.reportError.set('The PDF could not be downloaded. Please try again.'); }
    finally { this.exporting.set(false); }
  }
  close(): void {
    ++this.detailRequest;
    this.dialog?.nativeElement.close?.();
    this.selected.set(null);
    this.detailLoading.set(false);
    const params = this.route.snapshot?.queryParamMap;
    if (params?.has('rentalId') || params?.has('orderId')) {
      void this.router?.navigate([], { relativeTo: this.route, queryParams: { rentalId: null, orderId: null }, queryParamsHandling: 'merge', replaceUrl: true });
    }
  }
  title(item: MonitorTransaction): string {
    return this.labels.title(item.record, this.names(), item.kind === 'order' ? 'Purchase order' : 'Equipment rental');
  }
  customer(item: MonitorTransaction): string { return this.labels.customer(item.record, this.names()); }
  company(item: MonitorTransaction): string { return this.labels.company(item.record, this.names()); }
  rows(value: unknown): Record<string, unknown>[] {
    return Array.isArray(value) ? value.filter((item) => item && typeof item === 'object' && !Array.isArray(item)) : [];
  }
  field(value: unknown, key: string): unknown {
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>)[key] : undefined;
  }
  text(value: unknown): string {
    if (value === null || value === undefined || value === '' || /invalid faker method/i.test(String(value))) return 'Unavailable';
    if (typeof value === 'boolean') return value ? 'Yes' : 'No';
    return typeof value === 'object' ? formatAdminDetail(value) : String(value);
  }
  money(value: unknown): string {
    if (value === null || value === undefined || value === '' || !['string', 'number'].includes(typeof value)) return 'Unavailable';
    const number = Number(value);
    return Number.isFinite(number) ? number.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : 'Unavailable';
  }
  private timestamp(value: unknown): number {
    const parsed = typeof value === 'string' ? Date.parse(value) : NaN;
    return Number.isFinite(parsed) ? parsed : 0;
  }
  date(value: unknown): string {
    const timestamp = this.timestamp(value);
    return timestamp ? new Date(timestamp).toLocaleString('en-GB') : 'Unavailable';
  }
}
