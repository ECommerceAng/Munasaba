import { Component, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { CurrentUserService, NO_PROFILE } from '@core/users/current-user.service';
import { EventsService } from '../../data-access/events.service';
import { EventItem } from '../../data-access/event.model';

@Component({
  selector: 'app-my-events',
  standalone: false,
  styleUrl: '../events-page.scss',
  templateUrl: './my-events.html',
})
export class MyEvents {
  private readonly api = inject(EventsService);
  private readonly currentUser = inject(CurrentUserService);

  protected readonly events = signal<EventItem[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal('');

  constructor() {
    this.load();
  }

  private async load(): Promise<void> {
    try {
      const userId = await this.currentUser.id();
      if (!userId) {
        this.error.set(NO_PROFILE);
        return;
      }
      const list = await firstValueFrom(this.api.listByUser(userId));
      this.events.set(list.sort((a, b) => a.startDate.localeCompare(b.startDate)));
    } catch {
      this.error.set('Could not load your events. Try again later.');
    } finally {
      this.loading.set(false);
    }
  }

  protected progress(e: EventItem): number {
    const total = e.requirements.length;
    return total
      ? Math.round((e.requirements.filter((r) => r.status === 'done').length / total) * 100)
      : 0;
  }

  protected remove(e: EventItem): void {
    if (!confirm(`Delete "${e.name}"? This cannot be undone.`)) return;
    this.api.remove(e.id).subscribe({
      next: () => this.events.update((list) => list.filter((x) => x.id !== e.id)),
      error: () => this.error.set('Could not delete the event.'),
    });
  }
}
