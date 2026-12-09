import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { EventsService } from '../../data-access/events.service';
import { EventItem, OrderSummary, RentalSummary } from '../../data-access/event.model';

const CANCELLED = ['cancelled', 'rejected'];

@Component({
  selector: 'app-event-details',
  standalone: false,
  styleUrl: '../events-page.scss',
  templateUrl: './event-details.html',
})
export class EventDetails {
  protected readonly event = signal<EventItem | null>(null);
  protected readonly error = signal('');
  protected readonly orders = signal<OrderSummary[] | null>(null);
  protected readonly rentals = signal<RentalSummary[] | null>(null);
  protected readonly linkedError = signal('');
  /** Money committed through orders and rentals that were not cancelled or rejected. */
  protected readonly spent = computed(() =>
    [
      ...(this.orders() ?? []).map((o) => [o.orderStatus, o.totalPrice] as const),
      ...(this.rentals() ?? []).map((r) => [r.rentalStatus, r.totalPrice] as const),
    ]
      .filter(([status]) => !CANCELLED.includes(status))
      .reduce((sum, [, price]) => sum + price, 0),
  );

  protected readonly doneCount = computed(
    () => this.event()?.requirements.filter((r) => r.status === 'done').length ?? 0,
  );
  protected readonly progress = computed(() => {
    const total = this.event()?.requirements.length ?? 0;
    return total ? Math.round((this.doneCount() / total) * 100) : 0;
  });
  protected readonly budgetPlan = computed(() => Object.entries(this.event()?.budgetPlan ?? {}));
  protected readonly planned = computed(() => this.budgetPlan().reduce((sum, [, v]) => sum + v, 0));

  constructor() {
    const id = inject(ActivatedRoute).snapshot.paramMap.get('id')!;
    const api = inject(EventsService);
    api.get(id).subscribe({
      next: (e) => this.event.set(e),
      error: () => this.error.set('Event not found.'),
    });
    const failed = () => this.linkedError.set('Some linked orders or rentals could not be loaded.');
    api.ordersFor(id).subscribe({
      next: (o) => this.orders.set(o),
      error: () => (this.orders.set([]), failed()),
    });
    api.rentalsFor(id).subscribe({
      next: (r) => this.rentals.set(r),
      error: () => (this.rentals.set([]), failed()),
    });
  }
}
