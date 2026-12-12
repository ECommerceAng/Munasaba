import { SharedModule } from '@shared/shared-module';
import { recordName, readableName } from '@core/models/display-name';
import { LanguageService } from '@core/i18n/language.service';
import { Component, HostListener, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { AuthService } from '@core/auth/auth.service';
import { Booking, BookingStatus } from '../../../services/data-access/booking.model';
import { MemberFiveDataService } from '../../../services/data-access/member-five-data.service';
import { TeamUser } from '../../../services/data-access/team-api.model';
import { ConfirmationService } from '@shared/components/confirmation-dialog/confirmation.service';

type BookingFilter = 'all' | BookingStatus;

@Component({
  selector: 'app-manage-bookings',
  standalone: true,
  imports: [SharedModule],
  templateUrl: './manage-bookings.html',
  styleUrl: './manage-bookings.css',
})
export class ManageBookings implements OnInit, OnDestroy {
  private readonly auth = inject(AuthService);
  private readonly language = inject(LanguageService);
  private readonly data = inject(MemberFiveDataService);
  private readonly confirmation = inject(ConfirmationService);

  readonly filters: { id: BookingFilter; label: string }[] = [
    { id: 'all', label: 'All Bookings' }, { id: 'pending', label: 'Pending' },
    { id: 'confirmed', label: 'Confirmed' }, { id: 'in-progress', label: 'In Progress' },
    { id: 'completed', label: 'Completed' }, { id: 'cancelled', label: 'Cancelled' },
  ];
  readonly bookingKinds = { service: 'Service', venue: 'Venue', catering: 'Catering', package: 'Package' };
  readonly fallbackImage = 'https://cdn.pixabay.com/photo/2016/03/08/10/30/wedding-1243717_1280.jpg';

  readonly companyId = signal('');
  readonly companyName = signal('Your provider company');
  readonly profileEmail = signal('');
  readonly profileUserId = signal('');
  readonly bookings = signal<Booking[]>([]);
  readonly customers = signal(new Map<string, TeamUser>());
  selectedFilter: BookingFilter = 'all';
  readonly loading = signal(true);
  readonly syncing = signal(false);
  readonly busyId = signal('');
  readonly selectedBooking = signal<Booking | null>(null);
  rejectionBooking: Booking | null = null;
  readonly error = signal('');
  readonly toast = signal('');
  private toastTimer?: ReturnType<typeof setTimeout>;
  private refreshTimer?: ReturnType<typeof setInterval>;
  private providerUid = '';
  private destroyed = false;

  async ngOnInit(): Promise<void> {
    await this.auth.ready;
    this.profileEmail.set(this.auth.profile()?.email ?? this.auth.firebaseUser()?.email ?? '');
    const uid = this.auth.firebaseUser()?.uid;
    if (!uid) {
      this.error.set('Sign in with your provider account to review booking requests.');
      this.loading.set(false);
      return;
    }
    this.providerUid = uid;
    try {
      const { user, serviceCompany } = await this.data.getSignedInUser(uid);
      this.profileUserId.set(user.id);
      if (!serviceCompany) {
        this.error.set('This account is not connected to an approved service-provider company.');
        return;
      }
      this.companyId.set(serviceCompany.id);
      this.companyName.set(serviceCompany.name);
      await this.reload();
      if (!this.destroyed) this.refreshTimer = setInterval(() => this.refreshPaymentStatus(), 20000);
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'Could not load your provider bookings.');
    } finally { this.loading.set(false); }
  }

  get visibleBookings(): Booking[] {
    const visible = this.selectedFilter === 'all' ? this.bookings() : this.bookings().filter((booking) => this.selectedFilter === 'cancelled' ? booking.status === 'cancelled' || booking.status === 'rejected' : booking.status === this.selectedFilter);
    return [...visible].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  }
  get pendingCount(): number { return this.bookings().filter((booking) => booking.status === 'pending').length; }
  get confirmedUpcomingCount(): number {
    const today = this.today();
    return this.bookings().filter((booking) => booking.status === 'confirmed' && booking.bookingDate >= today).length;
  }
  get inProgressTodayCount(): number {
    return this.bookings().filter((booking) => booking.status === 'in-progress' && booking.bookingDate === this.today()).length;
  }
  get completedThisMonthCount(): number {
    const now = new Date();
    return this.bookings().filter((booking) => {
      const date = new Date(booking.completedAt ?? booking.bookingDate);
      return booking.status === 'completed' && date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth();
    }).length;
  }
  count(filter: BookingFilter): number { return filter === 'all' ? this.bookings().length : this.bookings().filter((booking) => filter === 'cancelled' ? booking.status === 'cancelled' || booking.status === 'rejected' : booking.status === filter).length; }
  customer(booking: Booking): TeamUser | undefined { return this.customers().get(booking.userId); }
  customerLabel(booking: Booking): string { return readableName(this.customer(booking)?.fullName) || readableName(booking.customerName) || 'Customer'; }
  customerEmail(booking: Booking): string { return this.customer(booking)?.email ?? ''; }
  image(booking: Booking): string { return booking.offeringImage || this.fallbackImage; }
  reference(booking: Booking): string { return recordName(booking, 'Booking'); }
  statusLabel(status: BookingStatus): string {
    return { pending: 'Pending Approval', confirmed: 'Confirmed', 'in-progress': 'In Progress', rejected: 'Rejected', completed: 'Completed', cancelled: 'Cancelled' }[status];
  }
  receivedDate(value: string): string { return value ? new Date(value).toLocaleDateString(this.language.language() === 'ar' ? 'ar-JO' : 'en-JO', { month: 'short', day: 'numeric', year: 'numeric' }) : 'Date not provided'; }
  today(): string { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`; }
  setFilter(filter: BookingFilter): void { this.selectedFilter = filter; }
  trackById(_index: number, booking: Booking): string { return booking.id; }
  viewDetails(booking: Booking): void { this.toast.set(''); this.selectedBooking.set(booking); }
  closeDetails(): void { this.selectedBooking.set(null); }
  isPaid(booking: Booking): boolean { return (booking.payment?.status ?? booking.paymentStatus) === 'paid'; }

  @HostListener('window:focus')
  @HostListener('document:visibilitychange')
  refreshPaymentStatus(): void {
    if (document.visibilityState === 'hidden' || this.busyId()) return;
    void this.reload(true);
  }

  async reload(silent = false): Promise<void> {
    if (!this.companyId() || this.destroyed || this.syncing()) return;
    const companyId = this.companyId();
    const isCurrent = () => !this.destroyed && companyId === this.companyId() &&
      this.auth.firebaseUser()?.uid === this.providerUid;
    if (!isCurrent()) return;
    this.syncing.set(true);
    if (!silent) this.loading.set(true);
    try {
      const bookings = await this.data.getSellerBookings(companyId);
      if (!isCurrent()) return;
      this.bookings.set(bookings);
      const selected = this.selectedBooking();
      if (selected) this.selectedBooking.set(bookings.find((booking) => booking.id === selected.id) ?? null);
      const userIds = [...new Set(this.bookings().map((booking) => booking.userId).filter(Boolean))];
      const existing = silent ? this.customers() : new Map<string, TeamUser>();
      const profiles = await Promise.all(userIds.map(async (id) => {
        if (existing.has(id)) return existing.get(id);
        try { return await this.data.getCustomer(id); } catch { return undefined; }
      }));
      if (!isCurrent()) return;
      this.customers.set(new Map(profiles.filter((user): user is TeamUser => Boolean(user)).map((user) => [user.id, user])));
      this.error.set('');
    } catch (error) {
      if (isCurrent()) this.error.set(error instanceof Error ? error.message : 'Could not load booking requests from the Bookings API.');
    } finally { this.syncing.set(false); if (!silent) this.loading.set(false); }
  }

  async updateStatus(booking: Booking, status: BookingStatus): Promise<void> {
    if (this.busyId()) return;
    if (status === 'rejected' && !(await this.confirmation.confirm({ title: 'Reject this booking request?', message: `Reject the request for “${booking.offeringTitle}”?`, confirmLabel: 'Reject', tone: 'danger' }))) return;
    this.busyId.set(booking.id);
    try {
      const updated = await this.data.updateBookingStatus(booking.id, { status }, this.profileUserId());
      if (!updated) { this.notify('This booking cannot move to that status from its current state.'); return; }
      await this.reload();
      this.notify(status === 'confirmed' ? 'Booking accepted.' : status === 'rejected' ? 'Booking request rejected.' : status === 'in-progress' ? 'Booking marked in progress.' : 'Booking marked completed.');
    } catch (error) { this.notify(error instanceof Error ? error.message : 'Could not update this booking.'); }
    finally { this.busyId.set(''); }
  }

  messageCustomer(booking: Booking): void {
    const email = this.customerEmail(booking);
    if (!email) { this.notify('Customer email is not available in the shared Accounts API.'); return; }
    window.location.href = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(`Munasaba booking ${this.reference(booking)}`)}`;
  }
  notify(message: string): void {
    this.toast.set(message);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toast.set(''), 3800);
  }
  ngOnDestroy(): void {
    this.destroyed = true;
    if (this.toastTimer) clearTimeout(this.toastTimer);
    if (this.refreshTimer) clearInterval(this.refreshTimer);
  }
}
