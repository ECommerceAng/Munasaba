import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { recordName } from '@core/models/display-name';
import { AdminDashboardService, DashboardData, DashboardRecord } from '../data-access/admin-dashboard.service';

@Component({
  selector: 'app-admin-dashboard',
  standalone: false,
  templateUrl: './admin-dashboard.html',
  styleUrl: './admin-dashboard.scss',
})
export class AdminDashboard implements OnInit {
  private readonly api = inject(AdminDashboardService);
  private readonly destroyRef = inject(DestroyRef);
  readonly data = signal<DashboardData | null>(null);
  readonly loading = signal(false);
  readonly updatedAt = signal<Date | null>(null);
  readonly selectedMonth = signal('2026-12');
  readonly activityPeriod = signal<'month' | 'week'>('month');
  changeMonth(value: string): void {
    if (/^\d{4}-(0[1-9]|1[0-2])$/.test(value) && Number(value.slice(0, 4)) >= 1000) this.selectedMonth.set(value);
  }
  get monthTitle(): string {
    if (this.activityPeriod() === 'week') return 'Last 7 days (including today)';
    const [year, month] = this.selectedMonth().split('-').map(Number);
    return new Date(year, month - 1, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  }
  readonly labels: Record<keyof DashboardData, string> = {
    users: 'Users', companies: 'Companies', products: 'Products',
    services: 'Services & venues', orders: 'Orders', rentals: 'Rentals',
  };
  readonly destinations: Record<keyof DashboardData, string> = {
    users: '/admin/users', companies: '/admin/companies', products: '/admin/products',
    services: '/admin/services', orders: '/admin/transactions', rentals: '/admin/transactions',
  };

  ngOnInit(): void { this.refresh(); }

  refresh(): void {
    if (this.loading()) return;
    this.loading.set(true);
    this.api.load().pipe(takeUntilDestroyed(this.destroyRef)).subscribe((data) => {
      this.data.set(data);
      this.updatedAt.set(new Date());
      this.loading.set(false);
    });
  }

  get failedSources(): string[] {
    const data = this.data();
    return data ? (Object.keys(this.labels) as (keyof DashboardData)[])
      .filter((key) => data[key].failed).map((key) => this.labels[key]) : [];
  }

  get cards() {
    const data = this.data();
    return (Object.keys(this.labels) as (keyof DashboardData)[]).map((key) => ({
      key, label: this.labels[key], value: data && !data[key].failed ? data[key].data.length : null,
      route: this.destinations[key], params: key === 'orders' ? { kind: 'order' } : key === 'rentals' ? { kind: 'rental' } : {},
    }));
  }

  get activityChart() {
    const data = this.data();
    const [year, month] = this.selectedMonth().split('-').map(Number);
    const weekly = this.activityPeriod() === 'week';
    const today = this.updatedAt() ?? new Date();
    const first = weekly ? new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6) : new Date(year, month - 1, 1);
    const months = Array.from({ length: weekly ? 7 : new Date(year, month, 0).getDate() }, (_, index) => {
      const start = new Date(first.getFullYear(), first.getMonth(), first.getDate() + index);
      const end = new Date(first.getFullYear(), first.getMonth(), first.getDate() + index + 1);
      const count = (key: 'orders' | 'rentals') => !data || data[key].failed ? null : data[key].data.filter(record => {
        const time = this.timestamp(record.createdAt);
        return time >= start.getTime() && time < end.getTime();
      }).length;
      return { key: start.getTime(), label: weekly ? start.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : String(index + 1), fullLabel: start.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }), orders: count('orders'), rentals: count('rentals') };
    });
    const max = Math.max(1, ...months.flatMap(month => [month.orders ?? 0, month.rentals ?? 0]));
    return months.map(month => ({ ...month, orderHeight: (month.orders ?? 0) / max * 100, rentalHeight: (month.rentals ?? 0) / max * 100 }));
  }

  get undatedTransactions(): number {
    const data = this.data();
    return data ? [...data.orders.data, ...data.rentals.data].filter(record => !Number.isFinite(Date.parse(record.createdAt ?? ''))).length : 0;
  }

  get maxOrderStatus(): number { return Math.max(1, ...this.orderStatuses.map(status => status.count)); }
  get orderPie() {
    const colors = ['#6d1f3b', '#b65c80', '#d6a746', '#527d9d', '#9d879b', '#737373'];
    const statuses = this.orderStatuses;
    const total = statuses.reduce((sum, status) => sum + status.count, 0);
    let cursor = 0;
    return statuses.map((status, index) => {
      const percent = total ? status.count / total * 100 : 0;
      const start = cursor; cursor += percent;
      const middle = (start + percent / 2) / 100 * Math.PI * 2 - Math.PI / 2;
      return { ...status, percent, color: colors[index], start, end: cursor,
        x: 50 + Math.cos(middle) * 32, y: 50 + Math.sin(middle) * 32 };
    });
  }
  get orderPieBackground(): string {
    return `conic-gradient(${this.orderPie.filter(status => status.count).map(status => `${status.color} ${status.start}% ${status.end}%`).join(', ')})`;
  }

  get recentOrders(): DashboardRecord[] {
    return [...(this.data()?.orders.data ?? [])].sort((a, b) =>
      this.timestamp(b.createdAt) - this.timestamp(a.createdAt)).slice(0, 5);
  }
  orderName(order: DashboardRecord): string { return recordName(order, 'Purchase order'); }

  private timestamp(value?: string): number {
    const result = Date.parse(value ?? '');
    return Number.isFinite(result) ? result : 0;
  }

  date(value?: string): string {
    return this.timestamp(value) ? new Date(value!).toLocaleDateString('en-GB') : 'Unavailable';
  }

  get pendingCompanies() {
    return this.data()?.companies.data.filter((company) => company.status === 'pending') ?? [];
  }

  get serviceTypes() {
    const records = this.data()?.services.data ?? [];
    return [
      { label: 'Services', count: records.filter((item) => item.type === 'service').length },
      { label: 'Venues', count: records.filter((item) => item.type === 'venue').length },
      { label: 'Catering', count: records.filter((item) => item.type === 'catering').length },
      { label: 'Other', count: records.filter((item) => !['service', 'venue', 'catering'].includes(item.type ?? '')).length },
    ].map((item) => ({ ...item, percent: records.length ? item.count / records.length * 100 : 0 }));
  }

  get orderStatuses() {
    const records = this.data()?.orders.data ?? [];
    return [
      { key: 'pending', label: 'Pending' }, { key: 'confirmed', label: 'Confirmed' },
      { key: 'shipped', label: 'Shipped' }, { key: 'delivered', label: 'Delivered' },
      { key: 'cancelled', label: 'Cancelled' },
      { key: 'other', label: 'Other' },
    ].map((item) => ({ ...item, count: records.filter((record) => item.key === 'other'
      ? !['pending', 'confirmed', 'shipped', 'delivered', 'cancelled'].includes(record.orderStatus ?? '')
      : record.orderStatus === item.key).length }));
  }

  statusLabel(status?: string): string {
    return this.orderStatuses.find((item) => item.key === status)?.label ?? 'Unknown';
  }
}
