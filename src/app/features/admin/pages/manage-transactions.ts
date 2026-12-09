import { Component, DestroyRef, ElementRef, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AdminTransactionsService, MonitorTransaction, TransactionData } from '../data-access/admin-transactions.service';

@Component({
  selector: 'app-manage-transactions', standalone: false,
  templateUrl: './manage-transactions.html', styleUrl: './manage-transactions.scss',
})
export class ManageTransactions implements OnInit {
  @ViewChild('transactionDialog') private dialog?: ElementRef<HTMLDialogElement>;
  private readonly api = inject(AdminTransactionsService);
  private readonly destroyRef = inject(DestroyRef);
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
        [item.number, item.id, item.record['userId'], item.record['companyId'], item.record['eventId'],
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
    this.loading.set(true);
    this.api.load().pipe(takeUntilDestroyed(this.destroyRef)).subscribe((data) => { this.data.set(data); this.loading.set(false); });
  }
  search(value: string): void { this.query.set(value); this.page.set(1); }
  filterKind(value: string): void { this.kind.set(value); this.status.set(''); this.payment.set(''); this.page.set(1); }
  filterStatus(value: string): void { this.status.set(value); this.page.set(1); }
  filterPayment(value: string): void { this.payment.set(value); this.page.set(1); }

  view(transaction: MonitorTransaction): void {
    const request = ++this.detailRequest;
    this.selected.set(transaction); this.detailLoading.set(true); this.detailError.set('');
    if (!this.dialog?.nativeElement.open) this.dialog?.nativeElement.showModal?.();
    this.api.get(transaction.kind, transaction.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (fresh) => { if (request === this.detailRequest) { this.selected.set(fresh); this.detailLoading.set(false); } },
      error: () => { if (request === this.detailRequest) {
        this.detailLoading.set(false); this.detailError.set('Latest details could not be loaded. Showing the previously loaded record. Reload the page for current information.');
      } },
    });
  }
  close(): void { ++this.detailRequest; this.dialog?.nativeElement.close?.(); this.selected.set(null); this.detailLoading.set(false); }
  rows(value: unknown): Record<string, unknown>[] {
    return Array.isArray(value) ? value.filter((item) => item && typeof item === 'object' && !Array.isArray(item)) : [];
  }
  field(value: unknown, key: string): unknown {
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>)[key] : undefined;
  }
  text(value: unknown): string {
    if (value === null || value === undefined || value === '' || /invalid faker method/i.test(String(value))) return 'Unavailable';
    if (typeof value === 'boolean') return value ? 'Yes' : 'No';
    return typeof value === 'object' ? JSON.stringify(value) : String(value);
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
