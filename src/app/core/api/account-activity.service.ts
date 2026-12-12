import { recordName } from '@core/models/display-name';
import { computed, inject, Injectable, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { OrdersApiService } from './orders-api.service';
import { RfqsApiService } from './rfqs-api.service';
import { RentalService } from '../../features/rentals/data-access/rental.service';
import { MemberFiveApiService } from '../../features/services/data-access/member-five-api.service';
import { SupplierWorkspaceService } from '../../features/seller/data-access/supplier-workspace.service';
export interface AccountActivity {
  id: string;
  title: string;
  status: string;
  date: string;
  path: string;
  read: boolean;
}
type ActivityHistoryEntry = { at?: unknown; changedAt?: unknown };
function latestActivityDate(createdAt: string, history?: readonly ActivityHistoryEntry[]): string {
  let latest = createdAt;
  let latestTime = Date.parse(createdAt) || 0;
  for (const entry of history ?? []) {
    const candidate = String(entry.changedAt ?? entry.at ?? '');
    const candidateTime = Date.parse(candidate);
    if (candidate && Number.isFinite(candidateTime) && candidateTime > latestTime) {
      latest = candidate;
      latestTime = candidateTime;
    }
  }
  return latest;
}
@Injectable({ providedIn: 'root' })
export class AccountActivityService {
  readonly activities = signal<AccountActivity[]>([]);
  readonly unreadCount = computed(() => this.activities().filter((activity) => !activity.read).length);
  private auth = inject(AuthService);
  private orders = inject(OrdersApiService);
  private rentals = inject(RentalService);
  private bookings = inject(MemberFiveApiService);
  private supplier = inject(SupplierWorkspaceService);
  private rfqs = inject(RfqsApiService);
  private key() {
    return 'munasaba-read-activity-' + this.auth.profile()?.id;
  }
  async list(): Promise<AccountActivity[]> {
    await this.auth.ready;
    const actor = this.auth.requireAccount(['customer', 'equipmentOwner', 'serviceProvider']);
    let rows: Omit<AccountActivity, 'read'>[] = [];
    if (actor.role === 'customer') {
      const [orders, rentals, bookings, quotes] = await Promise.all([
        this.orders.mine(false),
        firstValueFrom(this.rentals.listRentals()),
        firstValueFrom(this.bookings.listBookings({ userId: actor.id })),
        this.rfqs.mine(false),
      ]);
      const bookingTitles = new Map(await Promise.all(
        [...new Set(bookings.filter(b => b.userId === actor.id).map(b => b.serviceId))].map(async id => {
          try { return [id, recordName(await firstValueFrom(this.bookings.getService(id)), 'Booking')] as const; }
          catch { return [id, 'Booking'] as const; }
        }),
      ));
      rows = [
        ...orders.map((o) => ({
          id: 'order-' + o.id + '-' + o.orderStatus + '-' + o.payment?.status,
          title: recordName(o, 'Order'),
          status: o.orderStatus,
          date: latestActivityDate(o.createdAt, o.statusHistory),
          path: '/shop/orders/' + o.id,
        })),
        ...rentals.map((r) => ({
          id: 'rental-' + r.id + '-' + r.rentalStatus + '-' + r.payment?.status,
          title: recordName(r, 'Rental request'),
          status: r.rentalStatus,
          date: latestActivityDate(r.createdAt, r.statusHistory),
          path: '/rentals/orders/' + r.id,
        })),
        ...bookings
          .filter((b) => b.userId === actor.id)
          .map((b) => ({
            id: 'booking-' + b.id + '-' + b.status + '-' + b.payment?.status,
            title: recordName(b, bookingTitles.get(b.serviceId) || 'Booking'),
            status: b.status,
            date: latestActivityDate(b.createdAt, b.statusHistory),
            path: '/services/my-bookings',
          })),
        ...quotes.map((q) => ({
          id: 'quote-' + q.id + '-' + q.status,
          title: q.productName,
          status: q.status,
          date: q.createdAt,
          path: '/shop/quotes',
        })),
      ];
    } else {
      const d = await this.supplier.load();
      rows = [
        ...d.orders.map((o) => ({
          id: 'order-' + o.id + '-' + o.orderStatus,
          title: recordName(o, 'Order'),
          status: o.orderStatus,
          date: latestActivityDate(o.createdAt, o.statusHistory),
          path: '/seller/orders/' + o.id,
        })),
        ...d.rentals.map((r) => ({
          id: 'rental-' + r.id + '-' + r.rentalStatus,
          title: recordName(r, 'Rental request'),
          status: r.rentalStatus,
          date: latestActivityDate(r.createdAt, r.statusHistory),
          path: '/seller/rentals',
        })),
        ...d.bookings.map((b) => ({
          id: 'booking-' + b.id + '-' + b.status,
          title: recordName(b, recordName(d.services.find(s => s.id === b.serviceId), 'Booking')),
          status: b.status,
          date: latestActivityDate(b.createdAt, b.statusHistory),
          path: '/seller/manage-bookings',
        })),
        ...d.products
          .filter((p) => p.quantity <= 5)
          .map((p) => ({
            id: 'stock-' + p.id + '-' + p.quantity,
            title: p.name,
            status: 'Low stock',
            date: p.createdAt || '',
            path: '/seller/inventory-management',
          })),
      ];
    }
    if (this.auth.requireAccount([actor.role]).id !== actor.id)
      throw new Error('The account changed. Please try again.');
    let read: string[] = [];
    try {
      read = JSON.parse(localStorage.getItem(this.key()) || '[]');
    } catch {}
    return rows
      .sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0))
      .slice(0, 60)
      .map((row) => ({ ...row, read: read.includes(row.id) }));
  }
  async refresh(): Promise<AccountActivity[]> {
    const rows = await this.list();
    this.activities.set(rows);
    return rows;
  }
  clear(): void { this.activities.set([]); }
  markRead(ids: string[]) {
    this.auth.requireAccount(['customer', 'equipmentOwner', 'serviceProvider']);
    try {
      const before = JSON.parse(localStorage.getItem(this.key()) || '[]');
      localStorage.setItem(
        this.key(),
        JSON.stringify([...new Set([...before, ...ids])].slice(-500)),
      );
    } catch {}
    const readIds = new Set(ids);
    this.activities.update((rows) => rows.map((row) => readIds.has(row.id) ? { ...row, read: true } : row));
  }
}
