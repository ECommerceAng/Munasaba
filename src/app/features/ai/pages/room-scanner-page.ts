import { Component, inject, OnInit, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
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
import { designMatches } from '../data-access/event-designer';
import {
  RoomScan,
  RoomSuggestion,
  SCAN_PROMPT_VERSION,
  afterImagePrompt,
  parseRoomScan,
  scanPrompt,
  scanRequest,
} from '../data-access/room-scanner';
import { videoFrames } from '../data-access/room-video';

interface ScanRow {
  item: RoomSuggestion;
  offers: EquipmentOffer[];
}

/** AI Room Scanner: photos or a video of the hall -> analysis, placement on the photo, after preview, products. */
@Component({
  selector: 'app-room-scanner-page',
  standalone: false,
  templateUrl: './room-scanner-page.html',
  styleUrls: ['./equipment-ai-page.scss', './room-scanner-page.scss'],
})
export class RoomScannerPage implements OnInit {
  private route = inject(ActivatedRoute);
  private auth = inject(AuthService);
  private ai = inject(AiService);
  private catalog = inject(ProductService);
  private equipment = inject(EquipmentAiService);
  private history = inject(AiSessionsApiService);
  private eventsApi = inject(EventsService);
  private cart = inject(CartService);

  readonly types = EVENT_TYPES;
  readonly events = signal<EventItem[]>([]);
  /** Photos sent to the AI: up to 3 photos, or 3 frames of a video. The first one is the "before". */
  readonly photos = signal<string[]>([]);
  readonly scan = signal<(RoomScan & { model: string; ms: number }) | null>(null);
  readonly rows = signal<ScanRow[]>([]);
  readonly after = signal('');
  readonly afterBusy = signal(false);
  readonly afterError = signal('');
  readonly loading = signal(true);
  readonly busy = signal(false);
  readonly saved = signal(false);
  readonly error = signal('');
  readonly notice = signal('');

  input = {
    eventId: null as string | null,
    eventType: 'wedding',
    guests: 100,
    notes: '',
    startDate: '',
    endDate: '',
  };

  async ngOnInit() {
    try {
      await this.auth.ready;
      const user = this.auth.requireAccount(['customer']);
      this.events.set(await firstValueFrom(this.eventsApi.listByUser(user.id)));
      // The scan belongs to an event: the one from the link, else the first event.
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

  useEvent() {
    const e = this.events().find((x) => x.id === this.input.eventId);
    if (!e) return;
    this.clearResult(); // a scan shown for another event must not be saved to this one
    this.input = {
      ...this.input,
      eventType: e.eventType,
      guests: e.guestsCount,
      startDate: e.startDate,
      endDate: e.endDate,
    };
  }

  async chooseFiles(event: Event) {
    const files = [...((event.target as HTMLInputElement).files ?? [])];
    this.photos.set([]);
    this.clearResult();
    this.error.set('');
    if (!files.length) return;
    try {
      const video = files.find((f) => f.type.startsWith('video/'));
      if (video) {
        if (files.length > 1) throw new Error('Choose one video, or up to 3 photos.');
        this.photos.set(await videoFrames(video, 3));
      } else {
        if (files.length > 3) throw new Error('Choose up to 3 photos.');
        this.photos.set(await Promise.all(files.map(readEquipmentPhoto)));
      }
    } catch (e) {
      this.fail(e);
    }
  }

  async run() {
    await this.action(async () => {
      const i = this.input;
      if (!this.events().some((e) => e.id === i.eventId))
        throw new Error('Choose one of your events.');
      if (!this.photos().length) throw new Error('Add a photo or a video of the space.');
      if (!Number.isSafeInteger(i.guests) || i.guests < 1 || i.guests > 100000)
        throw new Error('Enter the number of attendees (1 to 100,000).');

      this.clearResult();
      const [products, categories] = await Promise.all([
        firstValueFrom(this.catalog.getProducts()),
        firstValueFrom(this.catalog.getCategories()),
      ]);
      const productCategories = categories
        .filter((c) => (!c.type || c.type === 'product') && c.id)
        .map((c) => ({ id: c.id!, name: c.name }));
      const res = await this.ai.json(
        scanPrompt(productCategories),
        scanRequest(i.eventType, i.guests, this.photos().length, i.notes),
        this.photos(),
      );
      const scan = parseRoomScan(
        res.data,
        productCategories.map((c) => c.id),
      );
      // Prices and stock come from the platform, never from the AI.
      const rows = await Promise.all(
        scan.suggestions.map(async (item) => ({
          item,
          offers: await Promise.all(
            designMatches(item, products).map((p) => this.equipment.offer(p, item.quantity, i)),
          ),
        })),
      );
      this.scan.set({ ...scan, model: res.model, ms: res.processingTimeMs });
      this.rows.set(rows);
      void this.makeAfter(); // the analysis is usable even if the preview fails
    });
  }

  /** Generates the "after" concept image. A separate step so a failure does not lose the scan. */
  async makeAfter() {
    const scan = this.scan();
    if (!scan || this.afterBusy()) return;
    this.afterBusy.set(true);
    this.afterError.set('');
    try {
      this.after.set(await this.ai.image(afterImagePrompt(scan, this.input.eventType)));
    } catch {
      this.afterError.set('The after preview could not be generated. Try again.');
    } finally {
      this.afterBusy.set(false);
    }
  }

  /** Records the scan in aiSessions for the event. Photos and the generated image are not stored. */
  async save() {
    const s = this.scan();
    if (!s) return;
    await this.action(async () => {
      const user = this.auth.requireAccount(['customer']);
      const event = this.events().find((e) => e.id === this.input.eventId);
      if (!event) throw new Error('Choose one of your events.');
      const { model, ms, ...output } = s;
      const offers = this.rows().flatMap((r) => r.offers);
      await firstValueFrom(
        this.history.save(
          newAiSession({
            userId: user.id,
            eventId: event.id,
            featureType: 'room-scanner',
            title: `Room scan for ${event.name}`,
            input: {
              eventType: this.input.eventType,
              guests: this.input.guests,
              notes: this.input.notes.slice(0, 500),
              photos: this.photos().length,
            },
            output,
            modelName: model,
            promptVersion: SCAN_PROMPT_VERSION,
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
      this.notice.set('Scan saved to your event history.');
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

  private clearResult() {
    this.scan.set(null);
    this.rows.set([]);
    this.after.set('');
    this.afterError.set('');
    this.saved.set(false);
  }

  private fail(error: unknown) {
    if (error instanceof HttpErrorResponse) {
      const response = error.error;
      const detail = typeof response === 'string'
        ? response.slice(0, 400)
        : response?.error?.message || response?.message || error.statusText;
      this.error.set(error.status === 0
        ? 'Could not reach the room analysis service. Check the connection and try again.'
        : `Room analysis request failed (${error.status}): ${detail || 'No error details returned.'}`);
      return;
    }
    this.error.set(
      error instanceof Error ? error.message : 'The AI could not analyse the space. Try again.',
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
