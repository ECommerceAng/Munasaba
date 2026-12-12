import { recordName } from '@core/models/display-name';
import { Component, Input, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AiService } from '@core/ai/ai.service';
import { AuthService } from '@core/auth/auth.service';
import { OrdersApiService } from '@core/api/orders-api.service';
import { RfqsApiService } from '@core/api/rfqs-api.service';
import { CartItem, sameCartItem, nextOrderStatuses, SalesOrder } from '@core/models/order.model';
import { ProductRfq } from '@core/models/rfq.model';
import { matchRecords } from '../../admin/data-access/admin-assistant';
import { EventsService } from '../../events/data-access/events.service';
import { EventItem, EventRequirement, EventStatus, newEvent } from '../../events/data-access/event.model';
import { ProductService } from '../../marketplace/data-access/product.service';
import { Product } from '../../marketplace/data-access/marketplace.models';
import { RentalService } from '../../rentals/data-access/rental.service';
import { Rental, RentalEquipmentCondition, RentalStatusChange } from '../../rentals/data-access/rental-api.models';
import { SellerProductService } from '../../seller/data-access/seller-product.service';
import { inventoryCounts } from '../../seller/data-access/inventory.models';
import { MemberFiveDataService } from '../../services/data-access/member-five-data.service';
import { Booking, BookingStatus } from '../../services/data-access/booking.model';
import { Offering } from '../../services/data-access/offering.model';
import { CartService } from '../../shop/data-access/cart.service';
import {
  AssistantRole,
  NewEvent,
  ROLE_CATALOG,
  ROLE_TITLES,
  UserEntity,
  describe,
  parseUserAssistant,
  userAssistantPrompt,
  cartQuantityFollowup,
  UserAction,
} from '../data-access/user-assistant';
import { NeedResult, ShopOption, matchNeeds, pickedTotal } from '../data-access/shopping-assistant';

interface Row {
  id: string;
  name: string;
  detail: string;
  status: string;
  raw: unknown;
}
interface Pending {
  title: string;
  run: () => Promise<unknown>;
  entity: UserEntity;
  danger?: boolean;
}

const LABELS: Record<UserEntity, string> = {
  event: 'events',
  order: 'orders',
  rental: 'rentals',
  booking: 'bookings',
  product: 'products',
  service: 'services & venues',
  rfq: 'price requests',
};
const PAGES: Record<AssistantRole, Partial<Record<UserEntity, string>>> = {
  customer: {
    event: '/events',
    order: '/shop/orders',
    rental: '/rentals/my',
    booking: '/services/my-bookings',
    rfq: '/shop/quotes',
    product: '/marketplace/products',
    service: '/services',
  },
  equipmentOwner: {
    product: '/seller/manage-products',
    order: '/seller/orders',
    rental: '/seller/rentals',
    rfq: '/seller/quotes',
  },
  serviceProvider: { service: '/seller/services', booking: '/seller/manage-bookings' },
};
const VERBS: Record<string, string> = {
  cancelled: 'Cancel',
  confirmed: 'Confirm',
  rejected: 'Reject',
  shipped: 'Mark shipped',
  delivered: 'Mark delivered',
  approved: 'Approve',
  returned: 'Mark returned',
  'in-progress': 'Start',
  completed: 'Complete',
  active: 'Publish',
  draft: 'Unpublish',
  planning: 'Mark planning',
};
/** Equipment condition the owner records at delivery and return (required by RentalService). */
const CONDITIONS: Row[] = [
  { id: 'good', name: 'Good', detail: 'no issues', status: 'condition', raw: null },
  { id: 'wear', name: 'Normal wear', detail: 'minor signs of use', status: 'condition', raw: null },
  { id: 'damage', name: 'Damaged', detail: 'needs repair', status: 'condition', raw: null },
];
/** Rental transitions available to equipment owners through the assistant. */
const RENTAL_NEXT: Record<string, string[]> = {
  pending: ['rejected'],
  approved: ['delivered'],
  delivered: ['returned'],
};
/** Same transitions as MemberFiveDataService.updateBookingStatus. */
const BOOKING_NEXT: Record<string, BookingStatus[]> = {
  pending: ['confirmed', 'rejected', 'cancelled'],
  confirmed: ['in-progress', 'completed', 'cancelled'],
  'in-progress': ['completed', 'cancelled'],
};
const RED = ['cancelled', 'rejected', 'draft'];
const SERVICE_PAGE: Record<string, string> = { service: '/services', venue: '/venues', catering: '/catering' };
const show = (v: unknown) => (v === undefined || v === null || v === '' ? '—' : String(v));
const today = () => new Date().toLocaleDateString('en-CA');

/**
 * AI assistant for customers, equipment owners and service providers. The AI proposes one action,
 * the user confirms, and the existing feature services run it (they re-check ownership and transitions).
 */
@Component({
  selector: 'app-user-assistant',
  standalone: false,
  templateUrl: './user-assistant.html',
  styleUrls: [
    '../../admin/pages/manage-companies.scss',
    '../../admin/pages/admin-assistant.scss',
    './user-assistant.scss',
  ],
})
export class UserAssistantPage {
  /** Floating chat mode: shows the conversation and puts the input at the bottom. */
  @Input() compact = false;
  readonly chat = signal<{ from: 'you' | 'ai'; text: string }[]>([]);
  private readonly ai = inject(AiService);
  private readonly auth = inject(AuthService);
  private readonly events = inject(EventsService);
  private readonly orders = inject(OrdersApiService);
  private readonly rfqs = inject(RfqsApiService);
  private readonly rentals = inject(RentalService);
  private readonly services = inject(MemberFiveDataService);
  private readonly sellerProducts = inject(SellerProductService);
  private readonly catalog = inject(ProductService);
  private readonly cart = inject(CartService);

  readonly role = computed(() => this.auth.profile()?.role as AssistantRole);
  readonly roleTitle = computed(() => ROLE_TITLES[this.role()] ?? '');
  readonly abilities = computed(() => (this.role() ? describe(this.role()) : ''));
  readonly examples = computed(
    () =>
      ({
        customer: [
          'Show my upcoming events',
          'Create a wedding "Sara & Omar" on 2027-05-20 in Amman for 150 guests, budget 9000',
          'I need 100 chairs, a sound system and a photographer for a wedding, budget 3000 JOD',
          'Add 2 of product Chair to my cart',
          'Show my cart and go to checkout',
        ],
        equipmentOwner: [
          'Show my pending orders',
          'Set the sale price of product Chair to 12',
          'Approve the pending rental requests',
          'Quote price request Tent at 40 JOD each, delivery 10, valid until 2027-01-31',
        ],
        serviceProvider: [
          'Show my pending bookings',
          'Confirm the booking for Grand Hall',
          'List my services',
        ],
      })[this.role()] ?? [],
  );
  request = '';
  readonly busy = signal(false);
  readonly error = signal('');
  readonly reply = signal('');
  readonly message = signal('');
  readonly rows = signal<{ title: string; list: Row[]; entity: UserEntity } | null>(null);
  readonly expanded = signal<string | null>(null);
  readonly choices = signal<{ question: string; list: Row[]; pick: (row: Row) => void } | null>(
    null,
  );
  readonly pending = signal<Pending | null>(null);
  /** Needs-based search results: one row per need, best option first, then alternatives. */
  readonly shop = signal<{ results: NeedResult[]; picked: number[]; budget: number; event: Row | null } | null>(null);
  readonly shopTotals = computed(() => {
    const s = this.shop();
    return s ? pickedTotal(s.results, s.picked) : { total: 0, perDay: 0 };
  });
  /** Cart summary shown before the customer goes to checkout. */
  readonly cartView = signal<{ lines: { name: string; detail: string; total: number | null }[]; total: number } | null>(null);
  readonly labels = LABELS;
  private lastFind: { entity: UserEntity; status: string; search: string } | null = null;
  private cache = new Map<UserEntity, Row[]>();
  private actorId = '';
  private lastCartItem: CartItem | null = null;

  private currentActor() {
    const actor = this.auth.requireAccount([this.role()]);
    if (this.actorId !== actor.id) {
      this.actorId = actor.id;
      this.lastCartItem = null;
      this.cache.clear();
      this.chat.set([]);
      this.pending.set(null);
      this.choices.set(null);
      this.shop.set(null);
      this.cartView.set(null);
    }
    return actor.id;
  }

  private assertActor(id: string) {
    if (this.auth.requireAccount([this.role()]).id !== id)
      throw new Error('The account changed. Please ask again.');
  }

  page(entity: UserEntity, row?: Row) {
    if (row && this.role() === 'customer') {
      if (entity === 'product') return `/marketplace/products/${row.id}`;
      if (entity === 'service') return `${SERVICE_PAGE[(row.raw as Offering).kind] ?? '/services'}/${row.id}`;
    }
    return PAGES[this.role()]?.[entity] ?? null;
  }

  async ask() {
    const request = this.request.trim();
    const role = this.role();
    if (request && !this.busy() && role) {
      this.currentActor();
      this.say('you', request);
      if (this.compact) this.request = '';
    }
    if (!request || this.busy() || !role) return;
    this.lastFind = null;
    await this.work(async () => {
      const actorId = this.currentActor();
      const followup = role === 'customer' ? cartQuantityFollowup(request) : null;
      const res = followup ? null : await this.ai.json(
        userAssistantPrompt(role, today()),
        JSON.stringify({ request: request.slice(0, 1000),
          lastCartItem: role === 'customer' && this.lastCartItem
            ? { productId: this.lastCartItem.productId, eventId: this.lastCartItem.eventId } : null }),
      );
      this.assertActor(actorId);
      const action = followup ?? parseUserAssistant(res!.data, role, today());
      switch (action.kind) {
        case 'none':
          this.reply.set(action.reply);
          break;
        case 'find':
          this.lastFind = action;
          await this.showFind();
          break;
        case 'set-status':
          await this.resolve(
            action.entity,
            action.target,
            (row) => this.proposeStatus(action.entity, row, action.status, action.note),
            (row) => this.quickActions(action.entity, row).some((a) => a.status === action.status),
          );
          break;
        case 'update':
          await this.resolve(action.entity, action.target, (row) =>
            this.proposeUpdate(action.entity, row, action.changes),
          );
          break;
        case 'delete':
          await this.resolve(action.entity, action.target, (row) =>
            this.proposeDelete(action.entity, row),
          );
          break;
        case 'create-event':
          this.proposeEvent(action.event);
          break;
        case 'update-cart':
          await this.proposeCartQuantity(action);
          break;
        case 'shop':
          await this.showShop(action.needs, action.budget, action.event);
          break;
        case 'add-requirement': {
          const event = action.event ? await this.findEvent(action.event) : null;
          if (event === undefined) return;
          const catalog = [...(await this.load('product')), ...(await this.load('service'))];
          this.choose(
            matchRecords(catalog, action.item, (r) => [r.name, r.detail]),
            `No product or service matches "${action.item}". Try the shopping search: "I need ${action.item}".`,
            `Several items match "${action.item}". Which one?`,
            (row) =>
              void this.withEvent(event, (ev) =>
                this.proposeRequirement(ev, row.name, action.quantity, row.raw as Product | Offering),
              ).catch((e) => this.error.set(e instanceof Error ? e.message : 'The request failed.')),
          );
          break;
        }
        case 'remove-from-cart': {
          const rows = await this.cartRows(action.event);
          if (!rows) return;
          const found = action.product
            ? matchRecords(rows, action.product, (r) => [r.name, (r.raw as { item: CartItem }).item.productId])
            : rows;
          this.choose(found, 'No matching item is in your cart.', 'Which cart item should I remove?', (row) => {
            const { item } = row.raw as { item: CartItem };
            this.pending.set({
              entity: 'product',
              danger: true,
              title: `Remove "${row.name}" (quantity ${item.quantity}${item.eventId ? ', linked to an event' : ''}) from your cart`,
              run: async () => {
                this.currentActor();
                await this.cart.remove(item);
                if (this.lastCartItem && sameCartItem(this.lastCartItem, item)) this.lastCartItem = null;
              },
            });
          });
          break;
        }
        case 'checkout':
          await this.showCart();
          break;
        case 'add-to-cart':
        case 'request-quote': {
          const event = action.event ? await this.findEvent(action.event) : null;
          if (event === undefined) return;
          await this.resolve('product', action.product, (row) =>
            this.proposeProduct(action, row, event),
          );
          break;
        }
        case 'quote': {
          const open = (await this.load('rfq')).filter((r) =>
            ['pending', 'quoted'].includes(r.status),
          );
          const q = action;
          this.choose(
            matchRecords(open, q.target, (r) => [r.name, r.detail]),
            `No open price request matches "${q.target}".`,
            'Several price requests match. Which one?',
            (row) =>
              this.pending.set({
                entity: 'rfq',
                title: `Quote "${row.name}": ${q.unitPrice} JOD each, delivery ${q.deliveryFee} JOD, valid until ${q.expiresOn}${q.note ? `, note "${q.note}"` : ''}`,
                run: () =>
                  this.rfqs.quote(row.id, {
                    unitPrice: q.unitPrice,
                    deliveryFee: q.deliveryFee,
                    expiresOn: q.expiresOn,
                    note: q.note,
                  }),
              }),
          );
        }
      }
    });
  }

  // ----- results table -----

  private async showFind() {
    const f = this.lastFind;
    if (!f) return;
    const list = (await this.load(f.entity)).filter(
      (r) =>
        (!f.status || r.status.toLowerCase() === f.status) &&
        (!f.search || matchRecords([r], f.search, (x) => [x.name, x.detail]).length),
    );
    const filter = [f.status, f.search && `"${f.search}"`].filter(Boolean).join(' ');
    const mine =
      this.role() === 'customer' && ['product', 'service'].includes(f.entity) ? '' : 'Your ';
    this.rows.set({
      title: `${mine}${LABELS[f.entity]}${filter ? ` · ${filter}` : ''} · ${list.length}`,
      list,
      entity: f.entity,
    });
  }

  /** Status buttons: the record's real next statuses that this role may set. */
  quickActions(entity: UserEntity, row: Row): { status: string; label: string }[] {
    const allowed = ROLE_CATALOG[this.role()]?.status[entity] ?? [];
    return this.nextStatuses(entity, row)
      .filter((s) => allowed.includes(s))
      .map((status) => ({ status, label: VERBS[status] ?? status }));
  }

  canDelete(entity: UserEntity, row: Row) {
    return (
      !!ROLE_CATALOG[this.role()]?.remove.includes(entity) &&
      !['suspended', 'draft'].includes(row.status)
    );
  }

  isRed(status: string) {
    return RED.includes(status);
  }

  details(row: Row): [string, string][] {
    return Object.entries((row.raw ?? {}) as Record<string, unknown>)
      .filter(
        ([k, v]) =>
          !/uid|password|token|credential|otp|secret|userId/i.test(k) &&
          ['string', 'number', 'boolean'].includes(typeof v) &&
          String(v).trim() !== '',
      )
      .slice(0, 16)
      .map(([k, v]) => [k, String(v).slice(0, 160)]);
  }

  quick(entity: UserEntity, row: Row, status: string | null) {
    this.reply.set('');
    this.message.set('');
    if (status) this.proposeStatus(entity, row, status, '');
    else this.proposeDelete(entity, row);
    setTimeout(() => document.querySelector('.confirm')?.scrollIntoView({ block: 'center' }));
  }

  // ----- proposals (nothing changes until Confirm) -----

  private nextStatuses(entity: UserEntity, row: Row): string[] {
    const customer = this.role() === 'customer';
    switch (entity) {
      case 'event':
        return ['planning', 'confirmed', 'completed', 'cancelled'].filter((s) => s !== row.status);
      case 'order':
        return nextOrderStatuses(row.raw as SalesOrder, !customer);
      case 'rental': {
        const r = row.raw as Rental;
        if (!customer) return RENTAL_NEXT[r.rentalStatus] ?? [];
        return ['pending', 'approved'].includes(r.rentalStatus) && r.startDate > today()
          ? ['cancelled']
          : [];
      }
      case 'booking': {
        const next = BOOKING_NEXT[row.status] ?? [];
        return customer ? next.filter((s) => s === 'cancelled') : next;
      }
      case 'rfq':
        return ['pending', 'quoted'].includes(row.status)
          ? [customer ? 'cancelled' : 'rejected']
          : [];
      case 'product':
        return customer || row.status === 'suspended'
          ? []
          : [row.status === 'active' ? 'draft' : 'active'];
      default:
        return [];
    }
  }

  private proposeStatus(entity: UserEntity, row: Row, status: string, note: string) {
    if (row.status === status) {
      this.reply.set(`${row.name} is already ${status}.`);
      return;
    }
    if (entity === 'rental' && this.role() === 'equipmentOwner' && status === 'approved') {
      this.reply.set('Open Rental Management to review and sign the rental agreement.');
      return;
    }
    const next = this.quickActions(entity, row).map((a) => a.status);
    if (!next.includes(status)) {
      this.reply.set(
        next.length
          ? `${row.name} is ${row.status}; it can be set to: ${next.join(', ')}.`
          : `${row.name} is ${row.status || 'not changeable'} and cannot be changed here.`,
      );
      return;
    }
    if (entity === 'rental' && (status === 'delivered' || status === 'returned')) {
      this.choices.set({
        question: `What is the equipment condition of "${row.name}" at ${status === 'delivered' ? 'delivery' : 'return'}?`,
        list: CONDITIONS,
        pick: (c) => {
          this.choices.set(null);
          this.confirmStatus(entity, row, status, note, c.id as RentalEquipmentCondition);
        },
      });
      return;
    }
    this.confirmStatus(entity, row, status, note);
  }

  private confirmStatus(
    entity: UserEntity,
    row: Row,
    status: string,
    note: string,
    condition?: RentalEquipmentCondition,
  ) {
    this.pending.set({
      entity,
      danger: status === 'cancelled' || status === 'rejected',
      title: `Change ${entity} "${row.name}" from ${row.status} to ${status}${condition ? `, condition: ${condition}` : ''}${note ? ` with the note "${note}"` : ''}`,
      run: () => this.statusChange(entity, row, status, note, condition),
    });
  }

  private proposeUpdate(entity: UserEntity, row: Row, changes: Record<string, string | number>) {
    const raw = row.raw as Record<string, unknown>;
    const current = (k: string) => {
      if (k === 'city') return (raw['location'] as { city?: string } | undefined)?.city;
      if (k === 'quantity' && entity === 'product') return inventoryCounts(raw as never).available;
      return raw[k];
    };
    const diff = Object.entries(changes).filter(([k, v]) => String(current(k) ?? '') !== String(v));
    if (!diff.length) {
      this.reply.set(`${row.name} already has these values.`);
      return;
    }
    if (entity === 'product') {
      const sale = (raw as unknown as Product).offerType === 'sale';
      const wrong = diff
        .map(([k]) => k)
        .filter((k) => (sale ? /RentalPrice|securityDeposit/.test(k) : k === 'salePrice'));
      if (wrong.length) {
        this.reply.set(
          `${row.name} is for ${sale ? 'sale' : 'rent'}, so ${wrong.join(', ')} does not apply.`,
        );
        return;
      }
      if (diff.some(([k, v]) => /Price$/.test(k) && Number(v) <= 0)) {
        this.reply.set('Prices must be greater than zero.');
        return;
      }
    }
    if (entity === 'event') {
      const start = String(changes['startDate'] ?? raw['startDate']);
      const end = String(changes['endDate'] ?? raw['endDate']);
      if (end < start) {
        this.reply.set('The end date must be on or after the start date.');
        return;
      }
    }
    this.pending.set({
      entity,
      title: `Edit ${entity} "${row.name}": ${diff
        .map(([k, v]) => `${k} ${show(current(k))} → ${show(v)}`)
        .join(', ')}`,
      run: () => this.update(entity, row, Object.fromEntries(diff)),
    });
  }

  private proposeDelete(entity: UserEntity, row: Row) {
    if (!this.canDelete(entity, row)) {
      this.reply.set(`${row.name} cannot be removed here.`);
      return;
    }
    if (entity === 'event')
      this.pending.set({
        entity,
        danger: true,
        title: `Delete event "${row.name}". This cannot be undone.`,
        run: () => firstValueFrom(this.events.remove(row.id)),
      });
    else
      this.pending.set({
        entity,
        danger: true,
        title: `Archive ${entity} "${row.name}": it is set to draft and hidden from customers. Its order and booking history is kept.`,
        run: () =>
          entity === 'product'
            ? firstValueFrom(this.sellerProducts.deleteProduct(row.id))
            : this.services.removeOffering(row.id),
      });
  }

  private proposeEvent(e: NewEvent) {
    const user = this.auth.requireAccount(['customer']);
    this.pending.set({
      entity: 'event',
      title: `Create ${e.eventType} "${e.name}" on ${e.startDate}${e.endDate !== e.startDate ? ` to ${e.endDate}` : ''} in ${e.city} for ${e.guestsCount} guests, budget ${e.budget} JOD`,
      run: () =>
        firstValueFrom(
          this.events.create({
            ...newEvent(user.id),
            name: e.name,
            eventType: e.eventType,
            startDate: e.startDate,
            endDate: e.endDate,
            location: { city: e.city },
            guestsCount: e.guestsCount,
            budget: e.budget,
            description: e.description,
            status: 'planning',
          }),
        ),
    });
  }

  private proposeProduct(
    a: { kind: 'add-to-cart' | 'request-quote'; quantity: number; requirements?: string },
    row: Row,
    event: Row | null,
  ) {
    const p = row.raw as Product;
    const forEvent = event ? ` for event "${event.name}"` : '';
    if (a.kind === 'add-to-cart') {
      if (p.offerType !== 'sale') {
        this.reply.set(`${p.name} is for rent. Rent it from its product page.`);
        return;
      }
      const selection: CartItem = { productId: row.id, eventId: event?.id ?? null, offerType: 'sale', quantity: a.quantity };
      const existing = this.cart.items().find(item => sameCartItem(item, selection));
      const total = this.cart.items().filter(item => item.offerType !== 'rent' && item.productId === row.id)
        .reduce((sum, item) => sum + item.quantity, a.quantity);
      if (p.stockVerified === false || total > p.quantity) {
        this.reply.set(`Only ${p.quantity} of ${p.name} are available.`);
        return;
      }
      this.pending.set({
        entity: 'product',
        title: `Add ${a.quantity} × ${p.name} (${p.salePrice} JOD each, ${p.company}) to your cart${forEvent}`,
        run: async () => {
          const actor = this.currentActor();
          const product = await firstValueFrom(this.catalog.getProduct(row.id));
          this.assertActor(actor);
          this.checkCartStock(product, selection, (existing?.quantity ?? 0) + a.quantity);
          const current = this.cart.items().find(item => sameCartItem(item, selection));
          if ((current?.quantity ?? 0) !== (existing?.quantity ?? 0))
            throw new Error('The cart changed. Ask again to review the new quantity.');
          await this.cart.add(row.id, a.quantity, event?.id ?? null);
          this.lastCartItem = { ...selection, quantity: (existing?.quantity ?? 0) + a.quantity };
        },
      });
    } else
      this.pending.set({
        entity: 'rfq',
        title: `Ask ${p.company} for a price quote: ${a.quantity} × ${p.name}${forEvent}${a.requirements ? `, "${a.requirements}"` : ''}`,
        run: () =>
          this.rfqs.request(row.id, a.quantity, a.requirements?.trim() || `${a.quantity} × ${p.name}`, event?.id ?? null),
      });
  }

  async confirm() {
    if (this.busy()) return;
    const originalActor = this.actorId;
    if (this.currentActor() !== originalActor) return;
    const p = this.pending();
    if (!p) return;
    this.say('you', 'Confirm');
    // Keep the search results so the customer can add the next item.
    const shop = this.shop();
    await this.work(async () => {
      if (shop) this.shop.set(shop);
      await p.run();
      this.cache.delete(p.entity);
      this.message.set(`Done: ${p.title.replace(/ This cannot be undone\.$/, '')}`);
      this.request = '';
      if (this.lastFind?.entity === p.entity) await this.showFind();
    });
  }

  cancel() {
    if (this.pending() || this.choices()) this.say('you', 'Cancel');
    this.pending.set(null);
    this.choices.set(null);
  }

  private checkCartStock(product: Product, target: CartItem, quantity: number) {
    if (product.offerType !== 'sale' || product.stockVerified === false)
      throw new Error('This product is unavailable for purchase or its stock could not be verified.');
    const otherUnits = this.cart.items()
      .filter(item => item.offerType !== 'rent' && item.productId === target.productId && !sameCartItem(item, target))
      .reduce((sum, item) => sum + item.quantity, 0);
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 10000)
      throw new Error('Use a whole cart quantity from 1 to 10,000.');
    if (!Number.isFinite(product.quantity) || quantity + otherUnits > product.quantity)
      throw new Error(`Only ${product.quantity} of ${product.name} are available; ${otherUnits} are already in other cart lines.`);
  }

  private async proposeCartQuantity(action: Extract<UserAction, { kind: 'update-cart' }>) {
    const actor = this.currentActor();
    this.auth.requireAccount(['customer']);
    const products = await firstValueFrom(this.catalog.getProducts());
    this.assertActor(actor);
    let items = this.cart.items().filter(item => item.offerType !== 'rent');
    if (action.event) {
      const event = await this.findEvent(action.event);
      this.assertActor(actor);
      if (!event) return;
      items = items.filter(item => item.eventId === event.id);
    }
    if (!action.product && !action.event && this.lastCartItem && items.some(item => sameCartItem(item, this.lastCartItem!)))
      items = items.filter(item => sameCartItem(item, this.lastCartItem!));
    const rows: Row[] = items.map((item, index) => {
      const product = products.find(product => product.id === item.productId);
      return { id: `cart-line-${index + 1}`, name: product?.name || 'Product unavailable',
        detail: `Quantity ${item.quantity}${item.eventId ? ' · Linked to an event' : ''}`,
        status: 'in cart', raw: { item, product } };
    });
    const found = action.product ? matchRecords(rows, action.product, row => [row.name, (row.raw as { item: CartItem }).item.productId]) : rows;
    this.choose(found, 'No matching purchase item is in your cart. Say which product to change.',
      'Which cart item should I change? Choose the product and linked event.', row => {
        this.assertActor(actor);
        const { item, product } = row.raw as { item: CartItem; product?: Product };
        if (!product) { this.reply.set('This product is no longer available.'); return; }
        const quantity = action.operation === 'set' ? action.quantity
          : item.quantity + (action.operation === 'increase' ? action.quantity : -action.quantity);
        try { this.checkCartStock(product, item, quantity); }
        catch (error) { this.reply.set((error as Error).message); return; }
        if (quantity === item.quantity) { this.reply.set('The cart item already has this quantity.'); return; }
        this.pending.set({ entity: 'product',
          title: `Change cart quantity of "${product.name}" from ${item.quantity} to ${quantity} ${item.eventId ? '(linked to an event)' : ''}`,
          run: async () => {
            this.assertActor(actor);
            const fresh = await firstValueFrom(this.catalog.getProduct(item.productId));
            this.assertActor(actor);
            const current = this.cart.items().find(current => sameCartItem(current, item));
            if (!current || current.quantity !== item.quantity)
              throw new Error('The cart changed. Ask again to review the new quantity.');
            this.checkCartStock(fresh, item, quantity);
            await this.cart.save(this.cart.items().map(current => sameCartItem(current, item) ? { ...current, quantity } : current));
            this.lastCartItem = { ...item, quantity };
          },
        });
        if (!this.busy()) this.logOutcome();
      });
  }

  // ----- shopping: needs search, requirements list, cart and checkout -----

  private async showShop(needs: Extract<UserAction, { kind: 'shop' }>['needs'], budget: number, eventName: string) {
    const actor = this.currentActor();
    // The model may put an event type ("wedding") here; an unknown name only drops the link to an event.
    const events = eventName ? matchRecords(await this.load('event'), eventName, (r) => [r.name, r.detail]) : [];
    const event = events.length === 1 ? events[0] : null;
    const [products, services] = await Promise.all([
      firstValueFrom(this.catalog.getProducts()),
      this.services.getOfferings(),
    ]);
    const results = matchNeeds(needs, products, services);
    this.assertActor(actor);
    this.shop.set({ results, picked: results.map(() => 0), budget, event });
    const found = results.filter((r) => r.options.length).length;
    this.reply.set(
      found
        ? `I found options for ${found} of ${results.length} needs. The first option is my suggestion; the others are alternatives.`
        : 'Nothing in the catalog matches these needs. Try other words, or send a quote request to suppliers.',
    );
  }

  pick(need: number, option: number) {
    this.shop.update((s) => (s ? { ...s, picked: s.picked.map((p, i) => (i === need ? option : p)) } : s));
  }

  /** Buttons on a search option. Each one still goes through Confirm. */
  async addOption(r: NeedResult, o: ShopOption, how: 'cart' | 'quote' | 'requirement') {
    this.reply.set('');
    this.message.set('');
    this.error.set('');
    const event = this.shop()?.event ?? null;
    const row: Row = { id: o.id, name: o.name, detail: '', status: '', raw: o.raw };
    try {
      if (how === 'requirement')
        await this.withEvent(event, (ev) => this.proposeRequirement(ev, o.name, r.need.quantity, o.raw));
      else
        this.proposeProduct(
          { kind: how === 'cart' ? 'add-to-cart' : 'request-quote', quantity: r.need.quantity, requirements: r.need.item },
          row,
          event,
        );
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'The request failed. Try again.');
    }
    this.logOutcome();
    setTimeout(() => document.querySelector('.confirm, .choices')?.scrollIntoView({ block: 'center' }));
  }

  /** One confirmation for every picked sale product that is in stock. */
  addPickedToCart() {
    const s = this.shop();
    if (!s) return;
    const lines = s.results
      .map((r, i) => ({ r, o: r.options[s.picked[i]] }))
      .filter((x) => x.o && x.o.type === 'product' && x.o.offer === 'sale' && !x.o.short);
    if (!lines.length) {
      this.reply.set('None of the picked options can be added to the cart directly. Rentals and services are booked from their pages.');
      this.logOutcome();
      return;
    }
    const eventId = s.event?.id ?? null;
    this.pending.set({
      entity: 'product',
      title: `Add to your cart${s.event ? ` for event "${s.event.name}"` : ''}: ${lines
        .map((x) => `${x.r.need.quantity} × ${x.o.name} (${x.o.unitPrice} JOD, ${x.o.company})`)
        .join(', ')}`,
      run: async () => {
        const actor = this.currentActor();
        for (const { r, o } of lines) {
          const product = await firstValueFrom(this.catalog.getProduct(o.id));
          this.assertActor(actor);
          const selection: CartItem = { productId: o.id, eventId, offerType: 'sale', quantity: r.need.quantity };
          const existing = this.cart.items().find((item) => sameCartItem(item, selection));
          this.checkCartStock(product, selection, (existing?.quantity ?? 0) + r.need.quantity);
          await this.cart.add(o.id, r.need.quantity, eventId);
          this.lastCartItem = { ...selection, quantity: (existing?.quantity ?? 0) + r.need.quantity };
        }
      },
    });
    this.logOutcome();
    setTimeout(() => document.querySelector('.confirm')?.scrollIntoView({ block: 'center' }));
  }

  /** Runs `then` with the given event, or asks which of the customer's open events to use. */
  private async withEvent(event: Row | null, then: (event: Row) => void) {
    if (event) return then(event);
    const open = (await this.load('event')).filter((e) => !['cancelled', 'completed'].includes(e.status));
    this.choose(
      open,
      'Create an event first: the requirements list belongs to an event.',
      'Which event should get this requirement?',
      then,
    );
  }

  private proposeRequirement(event: Row, name: string, quantity: number, item: Product | Offering) {
    const isProduct = 'offerType' in item;
    this.pending.set({
      entity: 'event',
      title: `Add ${quantity} × ${name}${'company' in item ? ` (${item.company})` : ` (${item.companyName})`} to the requirements list of event "${event.name}"`,
      run: async () => {
        const actor = this.currentActor();
        const fresh = await firstValueFrom(this.events.get(event.id));
        this.assertActor(actor);
        if (fresh.userId !== actor) throw new Error('Select your own event.');
        const requirement: EventRequirement = {
          id: crypto.randomUUID(),
          name,
          quantity,
          productId: isProduct ? item.id ?? null : null,
          serviceId: isProduct ? null : item.id,
          status: 'linked',
        };
        const list = Array.isArray(fresh.requirements) ? fresh.requirements : [];
        return firstValueFrom(this.events.update(event.id, { requirements: [...list, requirement] }));
      },
    });
  }

  /** The customer's cart lines as rows; null when the named event is not found (reply set). */
  private async cartRows(eventName = ''): Promise<Row[] | null> {
    const actor = this.currentActor();
    this.auth.requireAccount(['customer']);
    const products = await firstValueFrom(this.catalog.getProducts());
    this.assertActor(actor);
    let items = this.cart.items();
    if (eventName) {
      const event = await this.findEvent(eventName);
      this.assertActor(actor);
      if (!event) return null;
      items = items.filter((item) => item.eventId === event.id);
    }
    return items.map((item, index) => {
      const product = products.find((p) => p.id === item.productId);
      return {
        id: `cart-line-${index + 1}`,
        name: product?.name || 'Product unavailable',
        detail: `${item.offerType === 'rent' ? 'rental' : 'purchase'} · quantity ${item.quantity}${item.eventId ? ' · Linked to an event' : ''}`,
        status: 'in cart',
        raw: { item, product },
      };
    });
  }

  private async showCart() {
    const rows = await this.cartRows();
    if (!rows) return;
    if (!rows.length) {
      this.reply.set('Your cart is empty. Tell me what you need and I will find options.');
      return;
    }
    const lines = rows.map((r) => {
      const { item, product } = r.raw as { item: CartItem; product?: Product };
      const sale = item.offerType !== 'rent' && product;
      return {
        name: r.name,
        detail: `${r.detail}${product ? ` · ${product.company}` : ' · no longer available'}`,
        total: sale ? Math.round(product.salePrice * item.quantity * 100) / 100 : null,
      };
    });
    const total = Math.round(lines.reduce((sum, l) => sum + (l.total ?? 0), 0) * 100) / 100;
    this.cartView.set({ lines, total });
    this.reply.set(
      `Your cart has ${lines.length} item(s), ${total} JOD for purchases before delivery fees. Review it, then go to checkout to choose delivery and pay.`,
    );
  }

  // ----- running the change through the feature services -----

  private async statusChange(
    entity: UserEntity,
    row: Row,
    status: string,
    note: string,
    condition?: RentalEquipmentCondition,
  ) {
    const user = this.auth.requireAccount([this.role()]);
    const seller = this.role() !== 'customer';
    switch (entity) {
      case 'event':
        return firstValueFrom(this.events.update(row.id, { status: status as EventStatus }));
      case 'order':
        return this.orders.change(row.id, status as SalesOrder['orderStatus'], seller);
      case 'rental': {
        if (!seller) return firstValueFrom(this.rentals.cancelRental(row.id));
        const companyId = (row.raw as Rental).companyId;
        const notes = note || undefined;
        let change: RentalStatusChange;
        if (status === 'approved') throw new Error('Open Rental Management to review and sign the rental agreement.');
        if (status === 'rejected') change = { status };
        else if (!condition) throw new Error('Record the equipment condition before saving this step.');
        else if (status === 'delivered') change = { status, condition, notes };
        else change = { status: 'returned', actualReturnDate: today(), condition, notes };
        return firstValueFrom(this.rentals.updateRentalStatus(row.id, companyId, change));
      }
      case 'booking': {
        const saved = await this.services.updateBookingStatus(
          row.id,
          { status: status as BookingStatus, ...(note ? { note } : {}) },
          user.id,
        );
        if (!saved) throw new Error('This booking status change is not allowed.');
        return saved;
      }
      case 'rfq':
        return this.rfqs.close(row.id, seller);
      case 'product':
        return firstValueFrom(
          this.sellerProducts.updateProduct(row.id, {
            ...(row.raw as Product),
            status: status as 'active' | 'draft',
          }),
        );
    }
    throw new Error('This change is not supported.');
  }

  private async update(entity: UserEntity, row: Row, changes: Record<string, string | number>) {
    if (entity === 'event') {
      const { city, ...rest } = changes;
      const event = row.raw as EventItem;
      return firstValueFrom(
        this.events.update(row.id, {
          ...(rest as Partial<EventItem>),
          ...(city !== undefined ? { location: { ...event.location, city: String(city) } } : {}),
        }),
      );
    }
    // Products: the same stock rules as the manage-products form.
    const latest = await firstValueFrom(this.sellerProducts.getProduct(row.id));
    const next = { ...latest, ...changes } as Product;
    if (changes['quantity'] !== undefined) {
      const stock = inventoryCounts(latest);
      next.totalQuantity = Number(changes['quantity']) + stock.sold + stock.rented + stock.reserved;
    }
    return firstValueFrom(this.sellerProducts.updateProduct(row.id, next));
  }

  // ----- helpers -----

  /** Finds the target; when several match, prefers those that `fits` (e.g. can take the asked status). */
  private async resolve(
    entity: UserEntity,
    target: string,
    then: (row: Row) => void,
    fits?: (row: Row) => boolean,
  ) {
    const list = await this.load(entity);
    const by = (r: Row) => [r.name, r.detail];
    let found = matchRecords(list, target, by);
    // "chairs" should still find "Chair".
    if (!found.length && /s$/i.test(target)) found = matchRecords(list, target.slice(0, -1), by);
    const fitting = fits && found.length > 1 ? found.filter(fits) : [];
    if (fitting.length) found = fitting;
    this.choose(
      found,
      `None of your ${LABELS[entity]} matches "${target}".`,
      `Several ${LABELS[entity]} match "${target}". Which one?`,
      then,
    );
  }

  /** The event named in a cart or quote request; undefined when it is not found (reply set). */
  private async findEvent(name: string): Promise<Row | null | undefined> {
    const found = matchRecords(await this.load('event'), name, (r) => [r.name, r.detail]);
    if (found.length === 1) return found[0];
    this.reply.set(
      found.length
        ? `Several of your events match "${name}". Ask again with the full event name.`
        : `None of your events matches "${name}".`,
    );
    return undefined;
  }

  private choose(found: Row[], none: string, question: string, then: (row: Row) => void) {
    if (!found.length) this.reply.set(none);
    else if (found.length === 1) then(found[0]);
    else
      this.choices.set({
        question,
        list: found.slice(0, 20),
        pick: (row) => {
          this.choices.set(null);
          then(row);
        },
      });
  }

  /** Loads the signed-in user's own records (the public catalog for customer product/service searches). */
  private async load(entity: UserEntity): Promise<Row[]> {
    const cached = this.cache.get(entity);
    if (cached) return cached;
    await this.auth.ready;
    const role = this.role();
    const user = this.auth.requireAccount([role]);
    const customer = role === 'customer';
    let rows: Row[] = [];
    switch (entity) {
      case 'event':
        rows = (await firstValueFrom(this.events.listByUser(user.id))).map((e) => ({
          id: e.id,
          name: e.name,
          detail: `${e.eventType} · ${e.startDate} · ${e.location?.city ?? ''} · ${e.guestsCount} guests`,
          status: e.status,
          raw: e,
        }));
        break;
      case 'order':
        rows = (await this.orders.mine(!customer)).map((o) => ({
          id: o.id,
          name: recordName(o, 'Order'),
          detail: `${o.items.map((i) => `${i.quantity} × ${i.productName}`).join(', ')} · ${o.totalPrice} JOD · ${o.createdAt.slice(0, 10)}`,
          status: o.orderStatus,
          raw: o,
        }));
        break;
      case 'rental': {
        const filters = customer
          ? { userId: user.id }
          : { companyId: (await this.sellerProducts.ownedCompany()).id };
        rows = (await firstValueFrom(this.rentals.listRentals(filters))).map((r) => ({
          id: r.id,
          name: recordName(r, 'Rental request'),
          detail: `${r.items?.map((i) => i.productName).join(', ') ?? ''} · ${r.startDate} → ${r.endDate} · ${r.totalPrice} JOD`,
          status: r.rentalStatus,
          raw: r,
        }));
        break;
      }
      case 'booking': {
        const list: Booking[] = customer
          ? await this.services.getMyBookings(user.id)
          : await this.services.getSellerBookings(await this.serviceCompanyId());
        rows = list.map((b) => ({
          id: b.id,
          name: b.offeringTitle,
          detail: `${b.bookingDate} ${b.startTime}–${b.endTime} · ${b.guestsCount} guests · ${b.totalPrice} JOD${customer ? ` · ${b.companyName}` : ''}`,
          status: b.status,
          raw: b,
        }));
        break;
      }
      case 'rfq':
        rows = (await this.rfqs.mine(!customer)).map((r: ProductRfq) => ({
          id: r.id,
          name: r.productName,
          detail: `${r.quantity} units${r.quote ? ` · quoted ${r.quote.unitPrice} JOD each until ${r.quote.expiresOn}` : ''} · ${r.createdAt.slice(0, 10)}`,
          status: r.status,
          raw: r,
        }));
        break;
      case 'product': {
        const list = await firstValueFrom(
          customer ? this.catalog.getProducts() : this.sellerProducts.getProducts(),
        );
        rows = list.map((p) => ({
          id: p.id!,
          name: p.name,
          detail: `${p.offerType === 'sale' ? `${p.salePrice} JOD` : `${p.dailyRentalPrice} JOD/day`} · ${p.quantity} available${customer ? ` · ${p.company}` : ''}`,
          status: p.status ?? '',
          raw: p,
        }));
        break;
      }
      case 'service': {
        const list: Offering[] = customer
          ? await this.services.getOfferings()
          : await this.services.getManageableOfferings(await this.serviceCompanyId());
        rows = list.map((s) => ({
          id: s.id,
          name: s.title,
          detail: `${s.category} · ${s.city} · from ${s.priceFrom} JOD/${s.priceUnit}${customer ? ` · ${s.companyName}` : ''}`,
          status: (s as { status?: string }).status ?? 'listed',
          raw: s,
        }));
        break;
      }
    }
    this.cache.set(entity, rows);
    return rows;
  }

  private async serviceCompanyId() {
    const user = this.auth.requireAccount(['serviceProvider']);
    const { serviceCompany } = await this.services.getSignedInUser(user.firebaseUid);
    if (!serviceCompany) throw new Error('An approved service company is required.');
    return serviceCompany.id;
  }

  private async work(task: () => Promise<void>) {
    this.busy.set(true);
    this.error.set('');
    this.reply.set('');
    this.message.set('');
    this.rows.set(null);
    this.expanded.set(null);
    this.pending.set(null);
    this.choices.set(null);
    this.shop.set(null);
    this.cartView.set(null);
    try {
      await task();
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'The request failed. Try again.');
    } finally {
      this.busy.set(false);
      this.logOutcome();
    }
  }

  /** Enter sends in the chat; Shift+Enter adds a line. */
  enter(e: Event) {
    if (!this.compact || (e as KeyboardEvent).shiftKey) return;
    e.preventDefault();
    void this.ask();
  }

  private say(from: 'you' | 'ai', text: string) {
    this.chat.update((list) => [...list, { from, text }].slice(-30));
    // Chat mode: keep the newest message and the input in view.
    if (this.compact)
      setTimeout(() => document.querySelector('.compact .ask')?.scrollIntoView({ block: 'end' }));
  }

  /** Adds the result of the last step to the chat. */
  private logOutcome() {
    const p = this.pending();
    const rows = this.rows();
    const text =
      this.error() ||
      this.message() ||
      this.reply() ||
      (p ? `Please confirm: ${p.title}` : '') ||
      this.choices()?.question ||
      rows?.title ||
      '';
    if (text) this.say('ai', text);
  }
}
