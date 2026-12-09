import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { Booking, BookingStatus } from '../../services/data-access/booking.model';
import { MemberFiveDataService } from '../../services/data-access/member-five-data.service';
import { TeamUser } from '../../services/data-access/team-api.model';

type BookingFilter = 'all' | BookingStatus;

@Component({
  selector: 'app-manage-bookings',
  standalone: true,
  imports: [CommonModule, RouterLink, RouterLinkActive],
  templateUrl: './manage-bookings.html',
  styleUrl: './manage-bookings.scss',
})
export class ManageBookings implements OnInit, OnDestroy {
  private readonly auth = inject(AuthService);
  private readonly data = inject(MemberFiveDataService);

  readonly filters: { id: BookingFilter; label: string }[] = [
    { id: 'all', label: 'All Bookings' }, { id: 'pending', label: 'Pending' },
    { id: 'confirmed', label: 'Confirmed' }, { id: 'in-progress', label: 'In Progress' },
    { id: 'completed', label: 'Completed' }, { id: 'cancelled', label: 'Cancelled' },
  ];
  readonly bookingKinds = { service: 'Service', venue: 'Venue', catering: 'Catering' };
  readonly fallbackImage = 'https://cdn.pixabay.com/photo/2016/03/08/10/30/wedding-1243717_1280.jpg';

  companyId = '';
  companyName = 'Your provider company';
  profileEmail = '';
  profileUserId = '';
  bookings: Booking[] = [];
  customers = new Map<string, TeamUser>();
  selectedFilter: BookingFilter = 'all';
  loading = true;
  busyId = '';
  error = '';
  toast = '';
  private toastTimer?: ReturnType<typeof setTimeout>;

  async ngOnInit(): Promise<void> {
    await this.auth.ready;
    this.profileEmail = this.auth.profile()?.email ?? this.auth.firebaseUser()?.email ?? '';
    const uid = this.auth.firebaseUser()?.uid;
    if (!uid) {
      this.error = 'Sign in with your provider account to review booking requests.';
      this.loading = false;
      return;
    }
    try {
      const { user, serviceCompany } = await this.data.getSignedInUser(uid);
      this.profileUserId = user.id;
      if (!serviceCompany) {
        this.error = 'This account is not connected to an approved service-provider company.';
        return;
      }
      this.companyId = serviceCompany.id;
      this.companyName = serviceCompany.name;
      await this.reload();
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Could not load your provider bookings.';
    } finally { this.loading = false; }
  }

  get visibleBookings(): Booking[] {
    return this.selectedFilter === 'all' ? this.bookings : this.bookings.filter((booking) => this.selectedFilter === 'cancelled' ? booking.status === 'cancelled' || booking.status === 'rejected' : booking.status === this.selectedFilter);
  }
  get pendingCount(): number { return this.bookings.filter((booking) => booking.status === 'pending').length; }
  get confirmedUpcomingCount(): number {
    const today = this.today();
    return this.bookings.filter((booking) => booking.status === 'confirmed' && booking.bookingDate >= today).length;
  }
  get inProgressTodayCount(): number {
    return this.bookings.filter((booking) => booking.status === 'in-progress' && booking.bookingDate === this.today()).length;
  }
  get completedThisMonthCount(): number {
    const now = new Date();
    return this.bookings.filter((booking) => {
      const date = new Date(booking.completedAt ?? booking.bookingDate);
      return booking.status === 'completed' && date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth();
    }).length;
  }
  count(filter: BookingFilter): number { return filter === 'all' ? this.bookings.length : this.bookings.filter((booking) => filter === 'cancelled' ? booking.status === 'cancelled' || booking.status === 'rejected' : booking.status === filter).length; }
  customer(booking: Booking): TeamUser | undefined { return this.customers.get(booking.userId); }
  customerLabel(booking: Booking): string { return this.customer(booking)?.fullName ?? `Customer #${booking.userId}`; }
  customerEmail(booking: Booking): string { return this.customer(booking)?.email ?? ''; }
  image(booking: Booking): string { return booking.offeringImage || this.fallbackImage; }
  reference(booking: Booking): string { return booking.id ? `MNS-${new Date(booking.createdAt).getFullYear()}-${booking.id.padStart(4, '0')}` : 'MNS-Booking'; }
  statusLabel(status: BookingStatus): string {
    return { pending: 'Pending Approval', confirmed: 'Confirmed', 'in-progress': 'In Progress', rejected: 'Rejected', completed: 'Completed', cancelled: 'Cancelled' }[status];
  }
  receivedDate(value: string): string { return value ? new Date(value).toLocaleDateString('en-JO', { month: 'short', day: 'numeric', year: 'numeric' }) : 'Date not provided'; }
  today(): string { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`; }
  setFilter(filter: BookingFilter): void { this.selectedFilter = filter; }
  trackById(_index: number, booking: Booking): string { return booking.id; }

  async reload(): Promise<void> {
    if (!this.companyId) return;
    this.loading = true;
    try {
      this.bookings = await this.data.getSellerBookings(this.companyId);
      const userIds = [...new Set(this.bookings.map((booking) => booking.userId).filter(Boolean))];
      const profiles = await Promise.all(userIds.map(async (id) => {
        try { return await this.data.getCustomer(id); } catch { return undefined; }
      }));
      this.customers = new Map(profiles.filter((user): user is TeamUser => Boolean(user)).map((user) => [user.id, user]));
      this.error = '';
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Could not load booking requests from the Bookings API.';
    } finally { this.loading = false; }
  }

  async updateStatus(booking: Booking, status: BookingStatus): Promise<void> {
    if (this.busyId) return;
    if (status === 'rejected' && !window.confirm(`Reject the booking request for “${booking.offeringTitle}”?`)) return;
    this.busyId = booking.id;
    try {
      const updated = await this.data.updateBookingStatus(booking.id, { status }, this.profileUserId);
      if (!updated) { this.notify('This booking cannot move to that status from its current state.'); return; }
      await this.reload();
      this.notify(status === 'confirmed' ? 'Booking accepted.' : status === 'rejected' ? 'Booking request rejected.' : status === 'in-progress' ? 'Booking marked in progress.' : 'Booking marked completed.');
    } catch (error) { this.notify(error instanceof Error ? error.message : 'Could not update this booking.'); }
    finally { this.busyId = ''; }
  }

  messageCustomer(booking: Booking): void {
    const email = this.customerEmail(booking);
    if (!email) { this.notify('Customer email is not available in the shared Accounts API.'); return; }
    window.location.href = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(`Munasaba booking ${this.reference(booking)}`)}`;
  }
  notify(message: string): void {
    this.toast = message;
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toast = '', 3800);
  }
  ngOnDestroy(): void { if (this.toastTimer) clearTimeout(this.toastTimer); }
}
