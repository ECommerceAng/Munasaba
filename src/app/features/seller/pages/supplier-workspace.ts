import { Component, inject, OnInit, signal } from '@angular/core';
import { AuthService } from '@core/auth/auth.service';
import { ActivatedRoute } from '@angular/router';
import {
  SupplierSnapshot,
  SupplierWorkspaceService,
  supplierRevenue,
} from '../data-access/supplier-workspace.service';
@Component({
  selector: 'app-supplier-workspace',
  standalone: false,
  templateUrl: './supplier-workspace.html',
  styleUrl: './seller-page.scss',
})
export class SupplierWorkspace implements OnInit {
  private api = inject(SupplierWorkspaceService);
  private auth = inject(AuthService);
  readonly view = inject(ActivatedRoute).snapshot.data['view'] as string;
  readonly availabilityPanel = signal<'calendar' | 'create' | 'closed'>('calendar');
  data = signal<SupplierSnapshot | null>(null);
  loading = signal(true);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  from = '';
  until = '';
  serviceId = '';
  start = '';
  end = '';
  startTime = '09:00';
  endTime = '17:00';
  async ngOnInit() {
    await this.load();
  }
  async load() {
    this.loading.set(true);
    try {
      this.data.set(await this.api.load());
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Could not load company data.');
    } finally {
      this.loading.set(false);
    }
  }
  serviceName(id: string): string { return this.data()?.services.find(service => service.id === id)?.name || 'Service unavailable'; }
  get filtered(): SupplierSnapshot | null {
    const d = this.data();
    if (!d) return null;
    const inside = (date: string) =>
      (!this.from && !this.until) ||
      ((!this.from || date.slice(0, 10) >= this.from) &&
        (!this.until || date.slice(0, 10) <= this.until));
    return {
      ...d,
      orders: d.orders.filter((o) => inside(o.createdAt)),
      rentals: d.rentals.filter((r) => inside(r.createdAt)),
      bookings: d.bookings.filter((b) => inside(b.createdAt)),
    };
  }
  get revenue() {
    const d = this.filtered;
    return d ? supplierRevenue(d) : { sales: 0, rentals: 0, bookings: 0, total: 0 };
  }
  get reportPayments() {
    const data = this.filtered;
    const records = data ? [...data.orders, ...data.rentals, ...data.bookings] : [];
    const paid = records.filter(record => record.payment?.status === 'paid').length;
    const refunded = records.filter(record => record.payment?.status === 'refunded').length;
    return { total: records.length, paid, refunded, unpaid: records.length - paid - refunded };
  }
  get provider() {
    return this.auth.role() === 'serviceProvider';
  }
  async block() {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await this.api.block(this.serviceId, this.start, this.end, this.startTime, this.endTime);
      this.notice.set('Availability updated.');
      await this.load();
      this.availabilityPanel.set('closed');
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Could not save availability.');
    } finally {
      this.busy.set(false);
    }
  }
  async unblock(id: string) {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      await this.api.unblock(id);
      await this.load();
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Could not update availability.');
    } finally {
      this.busy.set(false);
    }
  }
  exportReport() {
    const d = this.filtered;
    if (!d) return;
    const rows = [
      ['Type', 'Reference', 'Created', 'Status', 'Total JOD'],
      ...d.orders.map((o) => ['Sale', o.orderNumber, o.createdAt, o.orderStatus, o.totalPrice]),
      ...d.rentals.map((r) => [
        'Rental',
        r.rentalNumber,
        r.createdAt,
        r.rentalStatus,
        r.totalPrice,
      ]),
      ...d.bookings.map((b) => ['Booking', b.bookingNumber, b.createdAt, b.status, b.totalPrice]),
    ];
    const csv =
      '\uFEFF' +
      rows
        .map((row) => row.map((v) => '"' + String(v).replace(/"/g, '""') + '"').join(','))
        .join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'company-report.csv';
    a.click();
    URL.revokeObjectURL(url);
  }
}
