import { newestFirst } from '@core/models/newest-first';
import { Component, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '@core/auth/auth.service';
import { EventsService } from '../../data-access/events.service';
import { ConfirmationService } from '@shared/components/confirmation-dialog/confirmation.service';
import {
  EventItem,
  EventStatus,
  NO_PROFILE,
  eventMembers,
  eventAccess,
  eventTasks,
} from '../../data-access/event.model';

@Component({
  selector: 'app-my-events',
  standalone: false,
  styleUrl: '../events-page.scss',
  templateUrl: './my-events.html',
})
export class MyEvents {
  private readonly api = inject(EventsService);
  protected readonly auth = inject(AuthService);
  private readonly confirmation = inject(ConfirmationService);

  protected readonly events = signal<EventItem[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  /** Multi-event management (brief #27): filter by status and totals across the user's events. */
  protected readonly statuses: EventStatus[] = ['draft', 'planning', 'confirmed', 'completed', 'cancelled'];
  protected readonly statusFilter = signal<EventStatus | ''>('');
  protected readonly shown = computed(() =>
    this.events().filter((e) => !this.statusFilter() || e.status === this.statusFilter()),
  );
  protected readonly totals = computed(() => {
    const today = new Date().toLocaleDateString('en-CA');
    const mine = this.events().filter((e) => e.userId === this.auth.profile()?.id);
    return {
      events: this.events().length,
      owned: mine.length,
      upcoming: this.events().filter(
        (e) => (e.endDate || e.startDate) >= today && !['completed', 'cancelled'].includes(e.status),
      ).length,
      budget: mine
        .filter((e) => e.status !== 'cancelled')
        .reduce((sum, e) => sum + (Number(e.budget) || 0), 0),
      openTasks: this.events().reduce((n, e) => n + eventTasks(e).filter((t) => !t.done).length, 0),
    };
  });

  constructor() {
    this.load();
  }

  private async load(): Promise<void> {
    try {
      await this.auth.ready;
      const userId = this.auth.profile()?.id;
      if (!userId) {
        this.error.set(NO_PROFILE);
        return;
      }
      const list = await firstValueFrom(this.api.listAccessible(userId));
      this.events.set(newestFirst(list));
    } catch {
      this.error.set('Could not load your events. Try again later.');
    } finally {
      this.loading.set(false);
    }
  }

  protected statusTone(status: string): string {
    if (['confirmed', 'completed'].includes(status)) return 'success';
    if (status === 'cancelled') return 'danger';
    if (status === 'planning') return 'info';
    return 'warning';
  }
  protected role(e: EventItem) {
    return eventAccess(e, this.auth.profile()?.id || '') ?? 'invited';
  }
  protected summary(e: EventItem) {
    const tasks = eventTasks(e);
    const planned = Object.values(e.budgetPlan ?? {}).reduce((n, v) => n + (Number(v) || 0), 0);
    return {
      tasks: `${tasks.filter((t) => t.done).length}/${tasks.length}`,
      schedule: e.schedule?.length ?? 0,
      team: eventMembers(e).filter((m) => m.status === 'accepted').length,
      planned,
      overPlan: planned > e.budget,
    };
  }
  protected invited(e:EventItem){return e.userId!==this.auth.profile()?.id&&!eventAccess(e,this.auth.profile()?.id||'');}
  protected async accept(e:EventItem){try{await this.api.acceptInvitation(e.id);await this.load();}catch(error){this.error.set(error instanceof Error?error.message:'Could not accept invitation.');}}
  protected progress(e: EventItem): number {
    const total = e.requirements.length;
    return total
      ? Math.round((e.requirements.filter((r) => r.status === 'done').length / total) * 100)
      : 0;
  }

  protected async remove(e: EventItem): Promise<void> {
    if (!(await this.confirmation.confirm({ title: `Delete “${e.name}”?`, message: 'This event will be permanently deleted.', confirmLabel: 'Delete', tone: 'danger' }))) return;
    this.api.remove(e.id).subscribe({
      next: () => this.events.update((list) => list.filter((x) => x.id !== e.id)),
      error: () => this.error.set('Could not delete the event.'),
    });
  }
}
