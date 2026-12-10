import { Component, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';

@Component({
  selector: 'app-event-designer-page',
  standalone: false,
  template: `
    <main class="event-designer container">
      <a routerLink="/events">← My events</a>
      <section class="card">
        <p class="eyebrow">AI PLANNING</p>
        <h1>Event designer</h1>
        @if (eventId) {
          <p>Continue planning this event with its AI budget planner, schedule, tasks, and requirements.</p>
          <a class="button" [routerLink]="['/events', eventId]">Open event planner</a>
        } @else {
          <p>Choose an event first, then open its AI designer from the event details page.</p>
          <a class="button" routerLink="/events">View my events</a>
        }
      </section>
    </main>
  `,
  styles: [`
    .event-designer { max-width: 760px; margin: 2rem auto; }
    .card { margin-top: 1.5rem; padding: 2rem; border: 1px solid #dce5df; border-radius: 1rem; background: #fff; }
    .eyebrow { color: #476a58; font-size: .8rem; font-weight: 700; letter-spacing: .08em; }
    .button { display: inline-block; margin-top: .75rem; padding: .7rem 1rem; border-radius: .6rem; background: #285b43; color: #fff; text-decoration: none; }
  `],
})
export class EventDesignerPage {
  protected readonly eventId = inject(ActivatedRoute).snapshot.queryParamMap.get('eventId');
}
