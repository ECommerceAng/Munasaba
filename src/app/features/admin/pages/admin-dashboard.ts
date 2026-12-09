import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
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
  readonly labels: Record<keyof DashboardData, string> = {
    users: 'Users', companies: 'Companies', products: 'Products',
    services: 'Services & venues', orders: 'Orders', rentals: 'Rentals',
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
    }));
  }

  get recentOrders(): DashboardRecord[] {
    return [...(this.data()?.orders.data ?? [])].sort((a, b) =>
      this.timestamp(b.createdAt) - this.timestamp(a.createdAt)).slice(0, 5);
  }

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
