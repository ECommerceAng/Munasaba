import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AiService } from '@core/ai/ai.service';
import { AuthService } from '@core/auth/auth.service';
import { AiSessionsApiService } from '@core/api/ai-sessions-api.service';
import { ProductService } from '../../marketplace/data-access/product.service';
import { EventsService } from '../../events/data-access/events.service';
import { EventItem, newAiSession } from '../../events/data-access/event.model';
import { ConfirmationService } from '@shared/components/confirmation-dialog/confirmation.service';
import {
  EVENT_AI_TOOLS,
  EventAiMode,
  FEASIBILITY_PROMPT,
  FeasibilityResult,
  LAYOUT_NEEDS,
  LAYOUT_PROMPT,
  buildLayout,
  LayoutInput,
  LayoutResult,
  PlanItem,
  RISK_PROMPT,
  RiskResult,
  SCHEDULE_PROMPT,
  SEATING_STYLES,
  SUSTAINABILITY_PROMPT,
  ScheduleInput,
  ScheduleSlot,
  SustainabilityResult,
  eventFacts,
  parseFeasibility,
  parseLayout,
  parseRisks,
  parseSchedule,
  parseSustainability,
  riskScore,
  scheduleProblem,
  scheduleRequest,
} from '../data-access/event-ai-tools';

const CANCELLED = ['cancelled', 'rejected'];
const PLAN_COLORS: Record<string, string> = {
  stage: '#7b2d55',
  screen: '#334155',
  seating: '#c08497',
  tables: '#d4a5b5',
  buffet: '#e9b872',
  dance: '#9ec5ab',
  reception: '#8fb3d9',
  sound: '#6b7280',
  lighting: '#facc15',
  decor: '#86efac',
  aisle: '#f1f5f9',
  exit: '#16a34a',
  other: '#cbd5e1',
};

/** One page for the event AI tools; the route chooses the tool (brief #13, #16, #17, #20, #21). */
@Component({
  selector: 'app-event-ai-tools-page',
  standalone: false,
  templateUrl: './event-ai-tools-page.html',
  styleUrls: ['./equipment-ai-page.scss', './event-ai-tools-page.scss'],
})
export class EventAiToolsPage implements OnInit {
  private route = inject(ActivatedRoute);
  private auth = inject(AuthService);
  private ai = inject(AiService);
  private eventsApi = inject(EventsService);
  private catalog = inject(ProductService);
  private history = inject(AiSessionsApiService);
  private confirmation = inject(ConfirmationService);

  readonly mode = this.route.snapshot.data['mode'] as EventAiMode;
  readonly tool = EVENT_AI_TOOLS.find((t) => t.mode === this.mode)!;
  readonly tools = EVENT_AI_TOOLS;
  readonly needsList = LAYOUT_NEEDS;
  readonly seatingStyles = SEATING_STYLES;
  readonly colors = PLAN_COLORS;
  readonly riskScore = riskScore;

  readonly events = signal<EventItem[]>([]);
  readonly loading = signal(true);
  readonly busy = signal(false);
  readonly saved = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  readonly meta = signal<{ model: string; ms: number } | null>(null);

  readonly schedule = signal<{ slots: ScheduleSlot[]; tips: string[] } | null>(null);
  readonly feasibility = signal<FeasibilityResult | null>(null);
  readonly layout = signal<LayoutResult | null>(null);
  readonly risks = signal<RiskResult | null>(null);
  readonly green = signal<SustainabilityResult | null>(null);
  readonly hasResult = computed(
    () =>
      !!(this.schedule() || this.feasibility() || this.layout() || this.risks() || this.green()),
  );

  eventId: string | null = null;
  scheduleIn: ScheduleInput = {
    startTime: '09:00',
    endTime: '17:00',
    sessions: 4,
    speakers: '',
    breaks: 2,
    notes: '',
  };
  layoutIn: LayoutInput = {
    lengthM: 20,
    widthM: 12,
    guests: 100,
    seating: 'theater',
    needs: ['stage', 'screen'],
    accessible: true,
  };
  /** Room size used for the drawn plan (the result keeps its own copy). */
  planRoom = { lengthM: 20, widthM: 12 };

  get event(): EventItem | undefined {
    return this.events().find((e) => e.id === this.eventId);
  }

  async ngOnInit() {
    try {
      await this.auth.ready;
      const user = this.auth.requireAccount(['customer']);
      this.events.set(await firstValueFrom(this.eventsApi.listByUser(user.id)));
      const id = this.route.snapshot.queryParamMap.get('eventId');
      this.eventId = this.events().some((e) => e.id === id) ? id : (this.events()[0]?.id ?? null);
      this.useEvent();
    } catch (e) {
      this.fail(e);
    } finally {
      this.loading.set(false);
    }
  }

  /** Fills the inputs from the event and clears a result made for another event. */
  useEvent() {
    const e = this.event;
    this.clear();
    if (!e) return;
    this.layoutIn = {
      ...this.layoutIn,
      guests: e.guestsCount || this.layoutIn.guests,
      lengthM: e.venueDimensions?.lengthM || this.layoutIn.lengthM,
      widthM: e.venueDimensions?.widthM || this.layoutIn.widthM,
    };
  }

  toggleNeed(need: string, on: boolean) {
    const set = new Set(this.layoutIn.needs);
    if (on) set.add(need);
    else set.delete(need);
    this.layoutIn.needs = [...set];
  }

  async run() {
    await this.action(async () => {
      const e = this.event;
      if (!e) throw new Error('Choose one of your events.');
      this.clear();
      let res: { data: unknown; model: string; processingTimeMs: number };
      switch (this.mode) {
        case 'schedule': {
          const i = this.scheduleIn;
          if (!(i.startTime < i.endTime))
            throw new Error('The end time must be after the start time.');
          if (!(i.sessions >= 1 && i.sessions <= 20)) throw new Error('Sessions must be 1 to 20.');
          if (!(i.breaks >= 0 && i.breaks <= 6)) throw new Error('Breaks must be 0 to 6.');
          res = await this.ai.json(SCHEDULE_PROMPT, scheduleRequest(e, i));
          this.schedule.set(parseSchedule(res.data, i));
          break;
        }
        case 'feasibility':
          res = await this.ai.json(
            FEASIBILITY_PROMPT,
            JSON.stringify(await this.feasibilityFacts(e)),
          );
          this.feasibility.set(parseFeasibility(res.data));
          break;
        case 'layout': {
          const i = this.layoutIn;
          if (!(i.lengthM >= 3 && i.lengthM <= 300 && i.widthM >= 3 && i.widthM <= 300))
            throw new Error('Room sides must be between 3 and 300 m.');
          if (!(Number.isSafeInteger(i.guests) && i.guests >= 1 && i.guests <= 20000))
            throw new Error('Capacity must be 1 to 20,000 guests.');
          const plan = buildLayout(i); // throws if the room is too small
          res = await this.ai.json(
            LAYOUT_PROMPT,
            JSON.stringify({ event: { type: e.eventType, name: e.name }, room: i, plan }),
          );
          this.planRoom = { lengthM: i.lengthM, widthM: i.widthM };
          this.layout.set(parseLayout(res.data, i, plan));
          break;
        }
        case 'risks':
          res = await this.ai.json(RISK_PROMPT, JSON.stringify(await this.supplierFacts(e)));
          this.risks.set(parseRisks(res.data));
          break;
        case 'sustainability':
          res = await this.ai.json(SUSTAINABILITY_PROMPT, JSON.stringify(eventFacts(e)));
          this.green.set(parseSustainability(res.data));
          break;
      }
      this.meta.set({ model: res.model, ms: res.processingTimeMs });
    });
  }

  /** Saves the result on the event (where the event has a field for it) and records the run in aiSessions. */
  async save() {
    await this.action(async () => {
      const e = this.event;
      if (!e) throw new Error('Choose one of your events.');
      let output: object;
      let changes: Partial<EventItem> | null = null;
      switch (this.mode) {
        case 'schedule': {
          const slots = this.schedule()!.slots;
          const problem = scheduleProblem(slots);
          if (problem) throw new Error(problem);
          if (e.schedule.length && !(await this.confirmation.confirm({
            title: 'Replace current event schedule?',
            message: 'The generated schedule will replace the current event schedule.',
            confirmLabel: 'Replace schedule',
            tone: 'warning',
          })))
            return;
          changes = {
            schedule: slots.map((s) => ({
              id: crypto.randomUUID(),
              title: s.speaker ? `${s.title.trim()} — ${s.speaker}` : s.title.trim(),
              startTime: s.startTime,
              endTime: s.endTime,
            })),
          };
          output = this.schedule()!;
          break;
        }
        case 'layout':
          output = { room: this.planRoom, ...this.layout()! };
          changes = {
            layout: { ...(e.layout ?? {}), floorPlan: output },
            venueDimensions: {
              lengthM: this.planRoom.lengthM,
              widthM: this.planRoom.widthM,
              heightM: e.venueDimensions?.heightM ?? 0,
            },
          };
          break;
        case 'risks':
          output = this.risks()!;
          changes = { risks: this.risks()!.risks };
          break;
        case 'sustainability':
          output = this.green()!;
          changes = {
            sustainabilityPlan: { ...this.green()!, updatedAt: new Date().toISOString() },
          };
          break;
        default:
          output = this.feasibility()!; // analysis only: kept in the AI history
      }
      if (changes) {
        const updated = await firstValueFrom(this.eventsApi.update(e.id, changes));
        this.events.update((list) => list.map((x) => (x.id === e.id ? { ...x, ...updated } : x)));
      }
      const meta = this.meta();
      await firstValueFrom(
        this.history.save(
          newAiSession({
            userId: this.auth.requireAccount(['customer']).id,
            eventId: e.id,
            featureType: this.tool.path,
            title: `${this.tool.title}: ${e.name}`,
            input:
              this.mode === 'schedule'
                ? this.scheduleIn
                : this.mode === 'layout'
                  ? this.layoutIn
                  : {},
            output,
            modelName: meta?.model ?? null,
            promptVersion: `${this.mode}-1.0`,
            processingTimeMs: meta?.ms ?? null,
            dataReferences: [{ resource: 'events', id: e.id }],
          }),
        ),
      );
      this.saved.set(true);
      this.notice.set(changes ? 'Saved to your event.' : 'Saved to your event AI history.');
    });
  }

  // ----- schedule editing -----
  editSlot(index: number, field: 'title' | 'startTime' | 'endTime', value: string) {
    this.schedule.update((s) =>
      s ? { ...s, slots: s.slots.map((x, i) => (i === index ? { ...x, [field]: value } : x)) } : s,
    );
    this.saved.set(false);
  }
  removeSlot(index: number) {
    this.schedule.update((s) => (s ? { ...s, slots: s.slots.filter((_, i) => i !== index) } : s));
    this.saved.set(false);
  }

  // ----- floor plan drawing -----
  /** Decor, lighting and sound sit on top of other zones: drawn see-through and last. */
  overlay(p: PlanItem) {
    return ['decor', 'lighting', 'sound'].includes(p.kind);
  }
  drawOrder(items: PlanItem[]) {
    const rank = (p: PlanItem) => (this.overlay(p) ? 2 : p.kind === 'aisle' ? 0 : 1);
    return [...items].sort((a, b) => rank(a) - rank(b));
  }
  fontSize() {
    return Math.max(0.35, Math.min(this.planRoom.lengthM, this.planRoom.widthM) / 28);
  }
  labelFits(p: PlanItem) {
    return p.w >= this.fontSize() * 3 && p.h >= this.fontSize() * 1.4;
  }

  // ----- data the AI receives (facts only, from the platform) -----
  private async linked(e: EventItem) {
    const [orders, rentals, bookings] = await Promise.all([
      firstValueFrom(this.eventsApi.ordersFor(e.id)),
      firstValueFrom(this.eventsApi.rentalsFor(e.id)),
      firstValueFrom(this.eventsApi.bookingsFor(e.id)),
    ]);
    const mine = <T extends { userId?: string }>(list: T[]) =>
      list.filter((x) => x.userId === e.userId);
    return { orders: mine(orders), rentals: mine(rentals), bookings: mine(bookings) };
  }

  private async supplierFacts(e: EventItem) {
    const { orders, rentals, bookings } = await this.linked(e);
    return {
      event: eventFacts(e),
      today: new Date().toLocaleDateString('en-CA'),
      schedule: e.schedule.map((s) => `${s.startTime}-${s.endTime} ${s.title}`),
      teamSize: Array.isArray(e.teamMembers) ? e.teamMembers.length : 0,
      orders: orders.map((o) => ({
        number: o.orderNumber,
        status: o.orderStatus,
        deliveryDate: o.deliveryDate,
      })),
      rentals: rentals.map((r) => ({
        number: r.rentalNumber,
        status: r.rentalStatus,
        from: r.startDate,
        to: r.endDate,
      })),
      bookings: bookings.map((b) => ({
        number: b.bookingNumber,
        status: b.status,
        date: b.bookingDate,
        time: `${b.startTime}-${b.endTime}`,
      })),
    };
  }

  private async feasibilityFacts(e: EventItem) {
    const [{ orders, rentals, bookings }, products] = await Promise.all([
      this.linked(e),
      firstValueFrom(this.catalog.getProducts()),
    ]);
    const committed = [
      ...orders.map((o) => [o.orderStatus, o.totalPrice] as const),
      ...rentals.map((r) => [r.rentalStatus, r.totalPrice] as const),
      ...bookings.map((b) => [b.status, b.totalPrice] as const),
    ]
      .filter(([status]) => !CANCELLED.includes(status))
      .reduce((sum, [, price]) => sum + (Number(price) || 0), 0);
    const daysLeft = Math.round((Date.parse(e.startDate) - Date.now()) / 86400000);
    return {
      event: eventFacts(e),
      daysUntilEvent: Number.isFinite(daysLeft) ? daysLeft : null,
      committedJod: Math.round(committed),
      bookingsCount: bookings.filter((b) => !CANCELLED.includes(b.status)).length,
      // Platform stock for each requirement: the linked product, or how many products share a word with it.
      stock: e.requirements.map((r) => {
        const linked = products.find((p) => p.id === r.productId);
        const words = r.name
          .toLowerCase()
          .split(/\s+/)
          .filter((w) => w.length >= 3);
        const similar = products.filter((p) => words.some((w) => p.name.toLowerCase().includes(w)));
        return {
          item: r.name,
          needed: r.quantity,
          linkedProductStock: linked ? linked.quantity : null,
          similarProducts: similar.length,
          similarStockTotal: similar.reduce((n, p) => n + (Number(p.quantity) || 0), 0),
        };
      }),
    };
  }

  private clear() {
    this.schedule.set(null);
    this.feasibility.set(null);
    this.layout.set(null);
    this.risks.set(null);
    this.green.set(null);
    this.meta.set(null);
    this.saved.set(false);
  }

  private fail(error: unknown) {
    this.error.set(error instanceof Error ? error.message : 'The AI request failed. Try again.');
  }

  private async action(work: () => Promise<unknown>) {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.notice.set('');
    try {
      await work();
    } catch (e) {
      this.fail(e);
    } finally {
      this.busy.set(false);
    }
  }
}
