import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AiService } from '@core/ai/ai.service';
import { AuthService } from '@core/auth/auth.service';
import { EventsService } from '../../data-access/events.service';
import {
  EventItem,
  OrderSummary,
  RentalSummary,
  newAiSession,
} from '../../data-access/event.model';
import {
  BUDGET_PROMPT_VERSION,
  BUDGET_SYSTEM_PROMPT,
  BudgetPlanResult,
  budgetUserPrompt,
  validateBudgetPlan,
} from '../../data-access/budget-planner';

const CANCELLED = ['cancelled', 'rejected'];

@Component({
  selector: 'app-event-details',
  standalone: false,
  styleUrl: '../events-page.scss',
  templateUrl: './event-details.html',
})
export class EventDetails {
  private readonly api = inject(EventsService);
  private readonly ai = inject(AiService);
  private readonly auth = inject(AuthService);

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

  // AI Budget Planner: suggestion is shown first and saved only when the user applies it.
  protected readonly aiPlan = signal<(BudgetPlanResult & { model: string; ms: number }) | null>(
    null,
  );
  protected readonly aiBusy = signal(false);
  protected readonly aiError = signal('');
  protected readonly aiPlanEntries = computed(() => Object.entries(this.aiPlan()?.plan ?? {}));

  protected async suggestBudget(): Promise<void> {
    const e = this.event()!;
    this.aiBusy.set(true);
    this.aiError.set('');
    try {
      const res = await this.ai.json(BUDGET_SYSTEM_PROMPT, budgetUserPrompt(e));
      this.aiPlan.set({
        ...validateBudgetPlan(res.data, e.budget),
        model: res.model,
        ms: res.processingTimeMs,
      });
    } catch {
      this.aiError.set('The AI could not make a plan right now. Try again.');
    } finally {
      this.aiBusy.set(false);
    }
  }

  protected async applyBudget(): Promise<void> {
    const e = this.event()!;
    const suggestion = this.aiPlan()!;
    this.aiBusy.set(true);
    this.aiError.set('');
    try {
      const saved = await firstValueFrom(this.api.update(e.id, { budgetPlan: suggestion.plan }));
      this.event.set({ ...e, budgetPlan: saved.budgetPlan });
      this.aiPlan.set(null);
      // History record; the plan itself is already saved on the event.
      await firstValueFrom(
        this.api.saveAiSession(
          newAiSession({
            userId: this.auth.profile()?.id ?? '',
            eventId: e.id,
            featureType: 'budget-planner',
            title: `Budget plan for ${e.name}`,
            input: { eventType: e.eventType, guestsCount: e.guestsCount, budget: e.budget },
            output: { plan: suggestion.plan, tips: suggestion.tips },
            modelName: suggestion.model,
            promptVersion: BUDGET_PROMPT_VERSION,
            processingTimeMs: suggestion.ms,
            dataReferences: [{ resource: 'events', id: e.id }],
          }),
        ),
      ).catch(() => {}); // losing the history entry must not undo the applied plan
    } catch {
      this.aiError.set('Could not save the plan. Try again.');
    } finally {
      this.aiBusy.set(false);
    }
  }

  constructor() {
    const id = inject(ActivatedRoute).snapshot.paramMap.get('id')!;
    const api = this.api;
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
