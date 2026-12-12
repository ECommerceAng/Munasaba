import { ContactMessage, ContactMessagesService } from '@core/api/contact-messages.service';
import { Component, computed, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AccountActivity, AccountActivityService } from '@core/api/account-activity.service';
import { RentalService } from '../../rentals/data-access/rental.service';
import { Rental } from '../../rentals/data-access/rental-api.models';
@Component({
  selector: 'app-account-activity',
  standalone: false,
  templateUrl: './account-activity.html',
  styleUrl: './account-page.scss',
})
export class AccountActivityPage implements OnInit, OnDestroy {
  private api = inject(AccountActivityService);
  readonly unreadCount = this.api.unreadCount;
  private support = inject(ContactMessagesService);
  messages = signal<ContactMessage[]>([]);
  private rentalsApi = inject(RentalService);
  readonly view = inject(ActivatedRoute).snapshot.data['view'];
  rows = signal<AccountActivity[]>([]);
  readonly notificationFilter = signal<'all' | 'unread'>('all');
  readonly notificationRows = computed(() => this.rows().filter(row => this.notificationFilter() === 'all' || !row.read));
  readonly notificationUnread = computed(() => this.rows().filter(row => !row.read).length);
  notificationKind(row: AccountActivity): string {
    if (row.path.includes('/rentals')) return 'Rental';
    if (row.path.includes('/orders')) return 'Order';
    if (row.path.includes('bookings')) return 'Booking';
    if (row.path.includes('quotes') || row.path.includes('rfqs')) return 'Price request';
    return 'Equipment update';
  }
  statusLabel(status: string): string {
    const labels: Record<string, string> = { pending: 'Pending', confirmed: 'Confirmed', 'in-progress': 'In progress',
      delivered: 'Delivered', shipped: 'Shipped', returned: 'Returned', approved: 'Approved',
      completed: 'Completed', cancelled: 'Cancelled', rejected: 'Rejected', 'payment-paid': 'Payment received' };
    return labels[status] || status.replace(/-/g, ' ');
  }
  statusTone(status: string): string {
    if (['delivered', 'returned', 'completed', 'paid', 'payment-paid'].includes(status)) return 'success';
    return ['cancelled', 'rejected'].includes(status) ? 'danger' : 'info';
  }
  rentals = signal<Rental[]>([]);
  loading = signal(true);
  readonly error = signal('');
  private timer?: ReturnType<typeof setInterval>;
  async ngOnInit() {
    await this.refresh();
    if (this.view === 'notifications')
      this.timer = setInterval(() => void this.refresh(false), 30000);
  }
  ngOnDestroy() {
    if (this.timer) clearInterval(this.timer);
  }
  async refresh(show = true) {
    if (show) this.loading.set(true);
    this.error.set('');
    try {
      if (this.view === 'support') this.messages.set(await this.support.inbox());
      else if (this.view === 'contracts')
        this.rentals.set(await firstValueFrom(this.rentalsApi.listRentals()));
      else this.rows.set(await this.api.refresh());
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Could not load account activity.');
    } finally {
      this.loading.set(false);
    }
  }
  content(message: ContactMessage) {
    try {
      return JSON.parse(message.message) as { name: string; email: string; text: string };
    } catch {
      return { name: '', email: '', text: message.message };
    }
  }
  async readMessage(id: string) {
    try {
      await this.support.read(id);
      await this.refresh();
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Could not update message.');
    }
  }
  read() {
    this.api.markRead(this.rows().map((r) => r.id));
    this.rows.update((rows) => rows.map((r) => ({ ...r, read: true })));
  }
  markNotificationRead(row: AccountActivity): void {
    if (row.read) return;
    this.api.markRead([row.id]);
    this.rows.update((rows) => rows.map((item) => item.id === row.id ? { ...item, read: true } : item));
  }
}
