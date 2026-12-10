
import { Component, inject, OnInit, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AiService } from '@core/ai/ai.service';
import { AuthService } from '@core/auth/auth.service';
import { AiSessionsApiService } from '@core/api/ai-sessions-api.service';
import { ProductService } from '../../marketplace/data-access/product.service';
import { CartService } from '../../shop/data-access/cart.service';
import { EventsService } from '../../events/data-access/events.service';
import { EVENT_TYPES, EventItem, newAiSession } from '../../events/data-access/event.model';
import { EquipmentAiService } from '../data-access/equipment-ai.service';
import { EquipmentOffer } from '../data-access/equipment-ai.models';
import { readEquipmentPhoto } from '../data-access/equipment-photo';
import {
  DESIGN_PROMPT_VERSION,
  DESIGN_STYLES,
  DesignInput,
  DesignItem,
  EventDesign,
  designMatches,
  designPrompt,
  designRequest,
  parseDesign,
} from '../data-access/event-designer';

/** One design line and the platform offers that can supply it. */
interface DesignRow {
  item: DesignItem;
  offers: EquipmentOffer[];
}


@Component({
  selector: 'app-event-designer-page',
  standalone: false,
  templateUrl: './event-designer-page.html',
  styleUrl: './equipment-ai-page.scss',
})
export class EventDesignerPage implements OnInit {
  private route = inject(ActivatedRoute);
  private auth = inject(AuthService);
  private ai = inject(AiService);
  private catalog = inject(ProductService);
  private equipment = inject(EquipmentAiService);
  private history = inject(AiSessionsApiService);
  private eventsApi = inject(EventsService);
  private cart = inject(CartService);

  readonly types = EVENT_TYPES;
  readonly styles = DESIGN_STYLES;
  readonly today = new Date().toLocaleDateString('en-CA');
  readonly events = signal<EventItem[]>([]);
  readonly design = signal<(EventDesign & { model: string; ms: number }) | null>(null);
  readonly rows = signal<DesignRow[]>([]);
  readonly image = signal('');
  readonly loading = signal(true);
  readonly busy = signal(false);
  readonly saved = signal(false);
  readonly error = signal('');
  readonly notice = signal('');

  input: DesignInput = {
    eventId: null,
    eventType: 'wedding',
    guests: 100,
    lengthM: null,
    widthM: null,
    style: 'modern',
    budget: 0,
    startDate: '',
    endDate: '',
  };

  async ngOnInit() {
    try {
      await this.auth.ready;
      const user = this.auth.requireAccount(['customer']);
      this.events.set(await firstValueFrom(this.eventsApi.listByUser(user.id)));
      // The design belongs to an event: open the one from the link, else the first event.
      const id = this.route.snapshot.queryParamMap.get('eventId');
      this.input.eventId = this.events().some((e) => e.id === id)
        ? id
        : (this.events()[0]?.id ?? null);
      this.useEvent();
    } catch (e) {
      this.fail(e);
    } finally {
      this.loading.set(false);
    }
  }

  /** Fills the form from the chosen event. */
  useEvent() {
    const e = this.events().find((x) => x.id === this.input.eventId);
    if (!e) return;
    // A design shown for another event must not be saved to this one.
    this.design.set(null);
    this.rows.set([]);
    this.saved.set(false);
    this.input = {
      ...this.input,
      eventType: e.eventType,
      guests: e.guestsCount,
      budget: e.budget,
      style: e.preferredStyle || this.input.style,
      lengthM: e.venueDimensions?.lengthM || null,
      widthM: e.venueDimensions?.widthM || null,
      startDate: e.startDate,
      endDate: e.endDate,
    };
  }

  async choosePhoto(event: Event) {
    const file = (event.target as HTMLInputElement).files?.[0];
    this.image.set('');
    this.error.set('');
    if (!file) return;
    try {
      this.image.set(await readEquipmentPhoto(file));
    } catch (e) {
      this.fail(e);
    }
  }

  async run() {
    await this.action(async () => {
      const i = this.input;
      if (!this.events().some((e) => e.id === i.eventId))
        throw new Error('Choose one of your events.');
      if (!Number.isSafeInteger(i.guests) || i.guests < 1 || i.guests > 100000)
        throw new Error('Enter the number of attendees (1 to 100,000).');
      if (!this.image() && !(i.lengthM && i.widthM))
        throw new Error('Enter the venue length and width, or add a venue photo.');
      if ((i.lengthM && i.lengthM < 2) || (i.widthM && i.widthM < 2))
        throw new Error('Venue sides must be at least 2 m.');
      if (!Number.isFinite(i.budget) || i.budget < 0) throw new Error('Enter a valid budget.');
      if (i.startDate && i.endDate && i.endDate < i.startDate)
        throw new Error('The end date must be after the start date.');

      this.design.set(null);
      this.rows.set([]);
      this.saved.set(false);
      const [products, categories] = await Promise.all([
        firstValueFrom(this.catalog.getProducts()),
        firstValueFrom(this.catalog.getCategories()),
      ]);
      const productCategories = categories
        .filter((c) => !c.type || c.type === 'product')
        .filter((c) => c.id)
        .map((c) => ({ id: c.id!, name: c.name }));
      const res = await this.ai.json(
        designPrompt(productCategories),
        designRequest(i, !!this.image()),
        this.image() || undefined,
      );
      const design = parseDesign(
        res.data,
        productCategories.map((c) => c.id),
      );
      // Prices and stock come from the platform, never from the AI.
      const rows = await Promise.all(
        design.items.map(async (item) => ({
          item,
          offers: await Promise.all(
            designMatches(item, products).map((p) => this.equipment.offer(p, item.quantity, i)),
          ),
        })),
      );
      this.design.set({ ...design, model: res.model, ms: res.processingTimeMs });
      this.rows.set(rows);
    });
  }

  /** Saves the layout on the event and records the run in aiSessions. */
  async save() {
    const d = this.design();
    if (!d) return;
    await this.action(async () => {
      const user = this.auth.requireAccount(['customer']);
      const { model, ms, ...layout } = d;
      const i = this.input;
      const event = this.events().find((e) => e.id === i.eventId);
      if (!event) throw new Error('Choose one of your events.');
      await firstValueFrom(
        this.eventsApi.update(event.id, {
          layout,
          preferredStyle: i.style,
          layoutPreferences: { seating: d.seating },
          venueDimensions:
            i.lengthM && i.widthM
              ? {
                  lengthM: i.lengthM,
                  widthM: i.widthM,
                  heightM: event.venueDimensions?.heightM ?? 0,
                }
              : event.venueDimensions,
        }),
      );
      const offers = this.rows().flatMap((r) => r.offers);
      await firstValueFrom(
        this.history.save(
          newAiSession({
            userId: user.id,
            eventId: event.id,
            featureType: 'event-designer',
            title: `Layout for ${event.name}`,
            input: { ...i, hasPhoto: !!this.image() }, // the photo itself is not stored
            output: layout,
            modelName: model,
            promptVersion: DESIGN_PROMPT_VERSION,
            processingTimeMs: ms,
            recommendations: offers.map((o) => ({ type: 'product', id: o.product.id! })),
            dataReferences: [
              { resource: 'events', id: event.id },
              ...offers.map((o) => ({ resource: 'products', id: o.product.id! })),
            ],
          }),
        ),
      );
      this.saved.set(true);
      this.notice.set('Design saved to your event.');
    });
  }

  async add(offer: EquipmentOffer) {
    await this.action(async () => {
      await this.cart.add(offer.product.id!, offer.quantity, this.input.eventId);
      this.notice.set('Product added to your cart.');
    });
  }

  async requirement(offer: EquipmentOffer) {
    if (!this.input.eventId) return;
    await this.action(async () => {
      await this.equipment.addRequirement(this.input.eventId!, offer);
      this.notice.set('Equipment added to your event requirements.');
    });
  }

  private fail(error: unknown) {
    this.error.set(
      error instanceof Error ? error.message : 'The AI could not design the event. Try again.',
    );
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
