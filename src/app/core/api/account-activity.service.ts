import { inject, Injectable } from '@angular/core';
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
@Injectable({ providedIn: 'root' })
export class AccountActivityService {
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
      rows = [
        ...orders.map((o) => ({
          id: 'order-' + o.id + '-' + o.orderStatus + '-' + o.payment?.status,
          title: o.orderNumber,
          status: o.orderStatus,
          date: o.createdAt,
          path: '/shop/orders/' + o.id,
        })),
        ...rentals.map((r) => ({
          id: 'rental-' + r.id + '-' + r.rentalStatus + '-' + r.payment?.status,
          title: r.rentalNumber,
          status: r.rentalStatus,
          date: r.createdAt,
          path: '/rentals/orders/' + r.id,
        })),
        ...bookings
          .filter((b) => b.userId === actor.id)
          .map((b) => ({
            id: 'booking-' + b.id + '-' + b.status + '-' + b.payment?.status,
            title: b.bookingNumber,
            status: b.status,
            date: b.createdAt,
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
          title: o.orderNumber,
          status: o.orderStatus,
          date: o.createdAt,
          path: '/seller/orders/' + o.id,
        })),
        ...d.rentals.map((r) => ({
          id: 'rental-' + r.id + '-' + r.rentalStatus,
          title: r.rentalNumber,
          status: r.rentalStatus,
          date: r.createdAt,
          path: '/seller/rentals',
        })),
        ...d.bookings.map((b) => ({
          id: 'booking-' + b.id + '-' + b.status,
          title: b.bookingNumber,
          status: b.status,
          date: b.createdAt,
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
  markRead(ids: string[]) {
    this.auth.requireAccount(['customer', 'equipmentOwner', 'serviceProvider']);
    try {
      const before = JSON.parse(localStorage.getItem(this.key()) || '[]');
      localStorage.setItem(
        this.key(),
        JSON.stringify([...new Set([...before, ...ids])].slice(-500)),
      );
    } catch {}
  }
}
