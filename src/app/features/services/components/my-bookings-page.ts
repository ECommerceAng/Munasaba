import { Component, OnDestroy, OnInit, ViewChild, inject, signal } from '@angular/core';
import { AuthService } from '@core/auth/auth.service';
import { SandboxPaymentDialog } from '@shared/components/sandbox-payment-dialog';
import { ConfirmationService } from '@shared/components/confirmation-dialog/confirmation.service';
import { SharedModule } from '@shared/shared-module';
import { Booking, BookingStatus } from '../data-access/booking.model';
import { MemberFiveDataService } from '../data-access/member-five-data.service';

type BookingFilter = 'all' | 'pending' | 'confirmed' | 'in-progress' | 'completed' | 'cancelled';

@Component({
  selector: 'app-my-bookings-page',
  standalone: true,
  imports: [SharedModule, SandboxPaymentDialog],
  templateUrl: './my-bookings-page.html',
  styleUrl: './my-bookings-page.scss',
})
export class MyBookingsPage implements OnInit, OnDestroy {
  @ViewChild(SandboxPaymentDialog) private paymentDialog!: SandboxPaymentDialog;

  private readonly auth = inject(AuthService);
  private readonly data = inject(MemberFiveDataService);
  private readonly confirmation = inject(ConfirmationService);
  private userId: string | null = null;
  private toastTimer?: ReturnType<typeof setTimeout>;

  readonly bookings = signal<Booking[]>([]);
  readonly loading = signal(false);
  readonly working = signal(false);
  readonly loadError = signal('');
  readonly toast = signal('');
  bookingStatusFilter: BookingFilter = 'all';

  readonly customerBookingTabs: readonly { id: BookingFilter; label: string }[] = [
    { id: 'all', label: 'All Bookings' },
    { id: 'pending', label: 'Pending' },
    { id: 'confirmed', label: 'Confirmed' },
    { id: 'in-progress', label: 'In Progress' },
    { id: 'completed', label: 'Completed' },
    { id: 'cancelled', label: 'Cancelled / Rejected' },
  ];

  get visibleBookingTabs(): readonly { id: BookingFilter; label: string }[] {
    return this.customerBookingTabs.filter((tab) => tab.id === 'all' || this.bookingStatusCount(tab.id) > 0);
  }

  ngOnInit(): void { void this.refresh(); }

  ngOnDestroy(): void {
    if (this.toastTimer) clearTimeout(this.toastTimer);
  }

  get visibleBookings(): Booking[] {
    let result: Booking[];
    if (this.bookingStatusFilter === 'all') result = this.bookings();
    else if (this.bookingStatusFilter === 'cancelled') {
      result = this.bookings().filter((booking) => booking.status === 'cancelled' || booking.status === 'rejected');
    } else {
      result = this.bookings().filter((booking) => booking.status === this.bookingStatusFilter);
    }
    return [...result].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  }

  bookingStatusCount(filter: BookingFilter): number {
    if (filter === 'all') return this.bookings().length;
    if (filter === 'cancelled') {
      return this.bookings().filter((booking) => booking.status === 'cancelled' || booking.status === 'rejected').length;
    }
    return this.bookings().filter((booking) => booking.status === filter).length;
  }

  async refresh(): Promise<void> {
    this.loading.set(true);
    this.loadError.set('');
    try {
      await this.auth.ready;
      const firebaseUid = this.auth.firebaseUser()?.uid;
      if (!firebaseUid || this.auth.profile()?.role !== 'customer') {
        throw new Error('Sign in with your customer account to view your bookings.');
      }

      const context = await this.data.getSignedInUser(firebaseUid);
      this.userId = context.user.id;
      this.bookings.set(await this.data.getMyBookings(context.user.id));
    } catch (error) {
      this.loadError.set(error instanceof Error ? error.message : 'Could not load your bookings.');
    } finally {
      this.loading.set(false);
    }
  }

  async payBooking(booking: Booking): Promise<void> {
    if (this.working()) return;
    this.working.set(true);
    try {
      await this.paymentDialog.open(booking.totalPrice, async () => {
        const saved = await this.data.payBooking(booking.id);
        this.replaceBooking(saved);
        this.showToast('Sandbox payment completed.');
      });
    } catch (error) {
      this.showToast(error instanceof Error ? error.message : 'Could not record payment.');
    } finally {
      this.working.set(false);
    }
  }

  async cancelBooking(booking: Booking): Promise<void> {
    if (this.working()) return;
    if (!this.userId) {
      this.showToast('Updating bookings requires your customer account profile.');
      return;
    }
    const confirmed = await this.confirmation.confirm({
      title: 'Cancel this booking?',
      message: 'The booking request will be cancelled. This action cannot be undone.',
      confirmLabel: 'Cancel booking',
      tone: 'danger',
    });
    if (!confirmed) return;

    this.working.set(true);
    try {
      const saved = await this.data.updateBookingStatus(booking.id, { status: 'cancelled' }, this.userId);
      if (!saved) {
        this.showToast('This booking cannot be cancelled in its current status.');
        return;
      }
      this.replaceBooking(saved);
      this.showToast('Booking cancelled.');
    } catch (error) {
      this.showToast(error instanceof Error ? error.message : 'Could not cancel this booking.');
    } finally {
      this.working.set(false);
    }
  }

  bookingThumbnail(booking: Booking): string {
    if (booking.offeringImage) return booking.offeringImage;
    if (booking.bookingType === 'catering') return 'https://cdn.pixabay.com/photo/2013/09/05/10/38/catering-179046_1280.jpg';
    if (booking.bookingType === 'venue') return 'https://cdn.pixabay.com/photo/2016/03/08/10/30/wedding-1243717_1280.jpg';
    return 'https://cdn.pixabay.com/photo/2020/09/18/21/13/wedding-photography-5582980_1280.jpg';
  }

  kindLabel(kind: Booking['bookingType']): string {
    return { service: 'Service', venue: 'Venue', catering: 'Catering', package: 'Package' }[kind];
  }

  statusLabel(status: BookingStatus): string {
    return {
      pending: 'Pending Approval',
      confirmed: 'Confirmed',
      'in-progress': 'In Progress',
      rejected: 'Declined',
      completed: 'Completed',
      cancelled: 'Cancelled',
    }[status];
  }

  bookingFilterLabel(filter: BookingFilter): string {
    return this.customerBookingTabs.find((tab) => tab.id === filter)?.label.toLowerCase() ?? 'filtered';
  }

  private replaceBooking(saved: Booking): void {
    this.bookings.update((bookings) => bookings.map((booking) => booking.id === saved.id ? saved : booking));
  }

  private showToast(message: string): void {
    this.toast.set(message);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toast.set(''), 4800);
  }
}
