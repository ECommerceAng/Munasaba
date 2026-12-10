import { Component, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '@core/auth/auth.service';
import { EventsService } from '../../data-access/events.service';
import { EventItem, NO_PROFILE, eventMembers, eventAccess } from '../../data-access/event.model';

@Component({
  selector: 'app-my-events',
  standalone: false,
  styleUrl: '../events-page.scss',
  templateUrl: './my-events.html',
})
export class MyEvents {
  private readonly api = inject(EventsService);
  protected readonly auth = inject(AuthService);

  protected readonly events = signal<EventItem[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal('');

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
      this.events.set(list.sort((a, b) => a.startDate.localeCompare(b.startDate)));
    } catch {
      this.error.set('Could not load your events. Try again later.');
    } finally {
      this.loading.set(false);
    }
  }

  protected invited(e:EventItem){return e.userId!==this.auth.profile()?.id&&!eventAccess(e,this.auth.profile()?.id||'');}
  protected async accept(e:EventItem){try{await this.api.acceptInvitation(e.id);await this.load();}catch(error){this.error.set(error instanceof Error?error.message:'Could not accept invitation.');}}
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
