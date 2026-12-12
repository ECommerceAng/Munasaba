import { Component, Input, inject, signal } from '@angular/core';
import { Observable, firstValueFrom, throwError } from 'rxjs';
import { AiService } from '@core/ai/ai.service';
import { AuthService } from '@core/auth/auth.service';
import {
  AdminCompaniesApiService,
  AdminUsersApiService,
} from '../data-access/admin-accounts.service';
import { AdminProductsService } from '../data-access/admin-products.service';
import { AdminServicesService } from '../data-access/admin-services.service';
import { AdminCategoriesService, CategoryChanges } from '../data-access/admin-categories.service';
import { AdminTransactionsService } from '../data-access/admin-transactions.service';
import { AdminBookingsService } from '../data-access/admin-bookings.service';
import {
  ASSISTANT_PROMPT,
  ASSISTANT_STATUSES,
  AssistantEntity,
  EDITABLE_ENTITIES,
  EditableEntity,
  FieldChanges,
  NewCompany,
  NewUser,
  USER_STATUSES,
  matchRecords,
  parseAssistant,
} from '../data-access/admin-assistant';

/** One record of any kind, as the assistant shows it. */
interface Row {
  id: string;
  name: string;
  detail: string;
  status: string;
  /** False for admin/seller accounts (customers only) and for monitoring-only records. */
  editable: boolean;
  raw: unknown;
}
interface Pending {
  title: string;
  run: () => Observable<unknown>;
  entity: AssistantEntity;
  danger?: boolean;
  snapshot?: Row;
}

const VERBS: Record<string, string> = {
  approved: 'Approve',
  suspended: 'Suspend',
  active: 'Activate',
  inactive: 'Deactivate',
  rejected: 'Reject',
  pending: 'Mark pending',
};
/** Manage page for each kind of record. */
const PAGES: Record<AssistantEntity, string> = {
  user: '/admin/users',
  company: '/admin/companies',
  product: '/admin/products',
  service: '/admin/services',
  category: '/admin/categories',
  order: '/admin/transactions',
  rental: '/admin/transactions',
  booking: '/admin/bookings',
};
const LABELS: Record<AssistantEntity, string> = {
  user: 'users',
  company: 'companies',
  product: 'products',
  service: 'services & venues',
  category: 'categories',
  order: 'orders',
  rental: 'rentals',
  booking: 'bookings',
};
const OWNER_ROLES = ['equipmentOwner', 'serviceProvider'];
const ROLE_NAMES: Record<string, string> = {
  customer: 'customer',
  equipmentOwner: 'equipment owner',
  serviceProvider: 'service provider',
  admin: 'admin',
};
const show = (v: unknown) => (v === undefined || v === null || v === '' ? '—' : String(v));

/** Admin AI assistant: the AI proposes one admin action, the admin confirms, the admin services run it. */
@Component({
  selector: 'app-admin-assistant',
  standalone: false,
  templateUrl: './admin-assistant.html',
  styleUrls: ['./manage-companies.scss', './admin-assistant.scss'],
})
export class AdminAssistant {
  /** Floating chat mode: shows the conversation and puts the input at the bottom. */
  @Input() compact = false;
  readonly chat = signal<{ from: 'you' | 'ai'; text: string }[]>([]);
  private readonly ai = inject(AiService);
  private readonly auth = inject(AuthService);
  private actorId: string | null = null;
  private previousRequests: string[] = [];
  private readonly users = inject(AdminUsersApiService);
  private readonly companies = inject(AdminCompaniesApiService);
  private readonly products = inject(AdminProductsService);
  private readonly services = inject(AdminServicesService);
  private readonly categories = inject(AdminCategoriesService);
  private readonly transactions = inject(AdminTransactionsService);
  private readonly bookings = inject(AdminBookingsService);

  readonly examples = [
    'Show pending companies',
    'Show bookings that are pending',
    'Create customer Mohammad, email abuomar@gmail.com, phone 0791234567',
    'Change the daily rental price of product Chair to 3',
    'Add a product category "Wedding Tents" in Arabic خيام أعراس',
    'Delete the category Wedding Tents',
  ];
  request = '';
  readonly busy = signal(false);
  readonly error = signal('');
  readonly reply = signal('');
  readonly message = signal('');
  readonly rows = signal<{ title: string; list: Row[]; entity: AssistantEntity } | null>(null);
  /** Id of the result row whose details are open. */
  readonly expanded = signal<string | null>(null);
  readonly pages = PAGES;
  readonly labels = LABELS;
  /** The last search, shown again after a confirmed change so the list stays up to date. */
  private lastFind: {
    entity: AssistantEntity;
    status: string;
    search: string;
    role: string;
  } | null = null;
  /** Several records matched: the admin picks one, then the action continues with it. */
  readonly choices = signal<{ question: string; list: Row[]; pick: (row: Row) => void } | null>(
    null,
  );
  readonly pending = signal<Pending | null>(null);
  private cache = new Map<AssistantEntity, Row[]>();

  async ask() {
    const request = this.request.trim();
    if (request && !this.busy()) {
      this.say('you', request);
      if (this.compact) this.request = '';
    }
    if (!request || this.busy()) return;
    this.lastFind = null;
    await this.work(async () => {
      this.cache.clear();
      const res = await this.ai.json(
        ASSISTANT_PROMPT,
        JSON.stringify({ request: request.slice(0, 1000), previousRequests: this.previousRequests.slice(-6) }),
      );
      this.assertSession();
      this.previousRequests = [...this.previousRequests, request.slice(0, 1000)].slice(-6);
      const action = parseAssistant(res.data);
      switch (action.kind) {
        case 'none':
          this.reply.set(action.reply);
          break;
        case 'find':
          this.lastFind = {
            entity: action.entity,
            status: action.status,
            search: action.search,
            role: action.role,
          };
          await this.showFind();
          break;
        case 'set-status':
          await this.resolve(action.entity, action.target, (row) =>
            this.proposeStatus(action.entity, row, action.status),
            action.role,
          );
          break;
        case 'update':
          await this.resolve(action.entity, action.target, (row) =>
            this.proposeUpdate(action.entity, row, action.changes),
            action.role,
          );
          break;
        case 'delete':
          await this.resolve(action.entity, action.target, (row) =>
            this.proposeDelete(action.entity, row),
            action.role,
          );
          break;
        case 'create-user':
          await this.proposeUser(action.user);
          break;
        case 'create-company': {
          const owners = (await this.load('user')).filter((r) =>
            OWNER_ROLES.includes((r.raw as { role?: string }).role ?? ''),
          );
          const found = matchRecords(owners, action.company.owner, (r) => [r.name, r.detail]);
          this.choose(
            found,
            `No equipment owner or service provider account matches "${action.company.owner}".`,
            'Several owner accounts match. Which one owns the company?',
            (owner) => this.proposeCompany(action.company, owner),
          );
          break;
        }
        case 'create-category': {
          const c = action.category;
          if (await this.slugTaken(c.slug)) {
            this.reply.set(
              `The slug "${c.slug}" is already used by another category. Ask again with another name.`,
            );
            break;
          }
          this.pending.set({
            entity: 'category',
            title: `Add ${c.type} category "${c.name}"${c.nameAr ? ` (${c.nameAr})` : ''}, slug ${c.slug}, ${c.isActive ? 'active' : 'inactive'}, sort order ${c.sortOrder}`,
            run: () => this.categories.create(c),
          });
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
        (!f.role || r.detail.endsWith(` · ${f.role}`)) &&
        (!f.search || matchRecords([r], f.search, (x) => [x.name, x.detail]).length),
    );
    const filter = [f.status, f.search && `"${f.search}"`].filter(Boolean).join(' ');
    this.rows.set({
      title: `${list.length} ${f.role ? `${f.role} accounts` : LABELS[f.entity]}${filter ? ` · ${filter}` : ''}`,
      list,
      entity: f.entity,
    });
  }

  /** Quick actions for a result row: every status the admin may set, except the current one. */
  quickActions(entity: AssistantEntity, row: Row): { status: string; label: string }[] {
    if (!row.editable || !this.isEditable(entity)) return [];
    return this.statusesFor(entity, row)
      .filter((s) => s !== row.status)
      .map((status) => ({ status, label: VERBS[status] ?? status }));
  }

  canDelete(entity: AssistantEntity, row: Row) {
    const role = (row.raw as { role?: string }).role;
    return row.editable && this.isEditable(entity) && (entity !== 'user' || role === 'customer');
  }

  /** Plain fields of the record for the details row; secrets and nested data are left out. */
  details(row: Row): [string, string][] {
    return Object.entries((row.raw ?? {}) as Record<string, unknown>)
      .filter(
        ([k, v]) =>
          !/uid|password|token|credential|otp|secret/i.test(k) &&
          ['string', 'number', 'boolean'].includes(typeof v) &&
          String(v).trim() !== '',
      )
      .slice(0, 16)
      .map(([k, v]) => [k, String(v).slice(0, 160)]);
  }

  /** From a row button: shows the confirm card and brings it into view. */
  quick(entity: AssistantEntity, row: Row, status: string | null) {
    if (this.busy()) return;
    try { this.assertSession(); } catch (error) { this.error.set((error as Error).message); return; }
    if (!this.isEditable(entity)) return;
    this.pending.set(null);
    this.choices.set(null);
    this.reply.set('');
    this.message.set('');
    if (status) this.proposeStatus(entity, row, status);
    else this.proposeDelete(entity, row);
    setTimeout(() => document.querySelector('.confirm')?.scrollIntoView({ block: 'center' }));
  }

  // ----- proposals (nothing changes until Confirm) -----

  private statusesFor(entity: EditableEntity, row: Row): string[] {
    return entity === 'user'
      ? (USER_STATUSES[(row.raw as { role?: string }).role ?? ''] ?? [])
      : ASSISTANT_STATUSES[entity];
  }

  private proposeStatus(entity: EditableEntity, row: Row, status: string) {
    if (!this.allowed(entity, row)) return;
    const allowed = this.statusesFor(entity, row);
    if (!allowed.includes(status)) {
      this.reply.set(`${row.name} can be set to: ${allowed.join(', ')}.`);
      return;
    }
    if (row.status === status) {
      this.reply.set(`${row.name} is already ${status}.`);
      return;
    }
    this.pending.set({
      entity,
      title: `Change ${entity} "${row.name}" (#${row.id}) from ${row.status || 'no status'} to ${status}`,
      run: () => this.statusChange(entity, row, status),
      snapshot: row,
    });
  }

  private proposeUpdate(entity: EditableEntity, row: Row, changes: FieldChanges) {
    if (!this.allowed(entity, row)) return;
    const raw = row.raw as Record<string, unknown>;
    const location = (raw['location'] ?? {}) as Record<string, unknown>;
    const current = (k: string) => (k === 'city' || k === 'address' ? location[k] : raw[k]);
    const diff = Object.entries(changes).filter(([k, v]) => String(current(k) ?? '') !== String(v));
    if (!diff.length) {
      this.reply.set(`${row.name} already has these values.`);
      return;
    }
    this.pending.set({
      entity,
      title: `Edit ${entity} "${row.name}" (#${row.id}): ${diff
        .map(([k, v]) => `${k} ${show(current(k))} → ${show(v)}`)
        .join(', ')}`,
      run: () => this.update(entity, row, Object.fromEntries(diff)),
      snapshot: row,
    });
  }

  private proposeDelete(entity: EditableEntity, row: Row) {
    if (!this.allowed(entity, row)) return;
    const inUse = ['product', 'service', 'category'].includes(entity)
      ? ' It is refused if orders, bookings or listings still use it.'
      : '';
    if (entity === 'user' && (row.raw as { role?: string }).role !== 'customer') {
      // A provider account owns a company and listings; deleting it would orphan them.
      this.reply.set(
        `${row.name} is a provider account. Suspend it instead, or delete its company first on the Manage companies page.`,
      );
      return;
    }
    this.pending.set({
      entity,
      danger: true,
      snapshot: row,
      title: `Delete ${entity} "${row.name}" (#${row.id}) permanently. This cannot be undone.${inUse}`,
      run: () => {
        switch (entity) {
          case 'user':
            return this.users.remove(row.id);
          case 'company':
            return this.companies.remove(row.id);
          case 'product':
            return this.products.removeIfUnused(row.id);
          case 'service':
            return this.services.removeIfUnused(row.id);
          case 'category':
            return this.categories.removeIfUnused(row.id);
        }
      },
    });
  }

  /** Uses the same automatic identity provisioning as Manage users. */
  private async proposeUser(u: NewUser) {
    const users = await this.load('user');
    const raw = (r: Row) => r.raw as { email?: string; firebaseUid?: string };
    if (
      users.some(
        (r) => raw(r).email?.toLowerCase() === u.email,
      )
    ) {
      this.reply.set('An account with this email already exists.');
      return;
    }
    this.pending.set({
      entity: 'user',
      title: `Create customer "${u.fullName}", ${u.email}${u.phone ? `, ${u.phone}` : ''}; identity created automatically and password sent by email, status active`,
      run: () =>
        this.users.createCustomer({ fullName: u.fullName, phone: u.phone, email: u.email }),
    });
  }

  /** Same as the Manage companies page: new companies start pending and need an owner account. */
  private proposeCompany(c: NewCompany, owner: Row) {
    this.choices.set(null);
    this.pending.set({
      entity: 'company',
      title: `Create company "${c.name}" (${c.businessType}), ${c.email}${c.phone ? `, ${c.phone}` : ''}, owner ${owner.name} (#${owner.id})${c.city ? `, ${c.city}` : ''}, status pending`,
      run: () =>
        this.companies.create({
          name: c.name,
          ownerId: owner.id,
          businessType: c.businessType,
          email: c.email,
          phone: c.phone,
          description: c.description,
          location: { city: c.city, address: c.address },
          status: 'pending',
          logo: '',
          coverImage: '',
          documents: [],
          gallery: [],
          businessHours: {},
          rejectionReason: '',
          createdAt: new Date().toISOString(),
        } as unknown as Parameters<AdminCompaniesApiService['create']>[0]),
    });
  }

  async confirm() {
    const p = this.pending();
    if (!p || this.busy()) return;
    this.say('you', 'Confirm');
    await this.work(async () => {
      this.cache.clear();
      if (p.snapshot) {
        const latest = (await this.load(p.entity)).find(row => row.id === p.snapshot!.id);
        if (!latest || JSON.stringify(latest.raw) !== JSON.stringify(p.snapshot.raw))
          throw new Error('This record changed since the proposal. Ask again to review its current values before confirming.');
      }
      this.assertSession();
      const result = await firstValueFrom(p.run());
      this.assertSession();
      const deliveryWarning = (result as { deliveryWarning?: string } | null)?.deliveryWarning;
      this.cache.delete(p.entity); // reload next time, so later requests see the change
      this.message.set(deliveryWarning || `Done: ${p.title.replace(/ This cannot be undone\..*$/, '')}`);
      this.request = '';
      if (this.lastFind?.entity === p.entity) await this.showFind();
    });
  }

  cancel() {
    if (this.busy()) return;
    if (this.pending() || this.choices()) this.say('you', 'Cancel');
    this.pending.set(null);
    this.choices.set(null);
  }

  // ----- helpers -----

  /** Finds the target; asks the admin to choose when several records match. */
  private async resolve(entity: EditableEntity, target: string, then: (row: Row) => void, role = '') {
    const eligible = (await this.load(entity)).filter(row => !role || row.detail.endsWith(` · ${role}`));
    const found = matchRecords(eligible, target, (r) => [r.name, r.detail]);
    this.choose(
      found,
      `No ${entity} matches "${target}".`,
      `Several ${LABELS[entity]} match "${target}". Which one?`,
      then,
    );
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

  private isEditable(entity: AssistantEntity): entity is EditableEntity {
    return EDITABLE_ENTITIES.includes(entity as EditableEntity);
  }

  private allowed(entity: EditableEntity, row: Row) {
    this.choices.set(null);
    if (row.editable) return true;
    this.reply.set(
      entity === 'user'
        ? `${row.name} is an admin account. Admin accounts cannot be changed here.`
        : `${row.name} cannot be changed here.`,
    );
    return false;
  }

  private async slugTaken(slug: string, exceptId = '') {
    return (await this.load('category')).some(
      (r) => r.id !== exceptId && (r.raw as { slug?: string }).slug?.toLowerCase() === slug,
    );
  }

  private statusChange(entity: EditableEntity, row: Row, status: string): Observable<unknown> {
    switch (entity) {
      case 'user':
        return this.users.update(row.id, { status: status as never });
      case 'company':
        return this.companies.setStatus(row.id, status as 'approved' | 'suspended');
      case 'category':
        return this.update('category', row, { isActive: status === 'active' ? 1 : 0 });
      default:
        return this.update(entity, row, { status });
    }
  }

  /** Saves changed fields through the same service the manage page uses, keeping the other fields. */
  private update(entity: EditableEntity, row: Row, changes: FieldChanges): Observable<unknown> {
    const raw = row.raw as Record<string, unknown>;
    const merged = { ...raw, ...changes } as Record<string, never>;
    const location = {
      ...((raw['location'] ?? {}) as Record<string, unknown>),
      ...('city' in changes ? { city: changes['city'] } : {}),
      ...('address' in changes ? { address: changes['address'] } : {}),
    };
    switch (entity) {
      case 'user':
        return this.users.update(row.id, changes as { fullName?: string; phone?: string });
      case 'company': {
        const { city: _c, address: _a, ...rest } = changes;
        return this.companies.update(row.id, { ...rest, location } as never);
      }
      case 'product': {
        if (Number(merged['totalQuantity']) < Number(raw['soldQuantity'] ?? 0))
          return throwError(
            () => new Error('Total quantity cannot be lower than the recorded sold quantity.'),
          );
        const {
          name,
          description,
          salePrice,
          dailyRentalPrice,
          weeklyRentalPrice,
          totalQuantity,
          status,
        } = merged;
        return this.products.update(row.id, {
          name,
          description,
          salePrice,
          dailyRentalPrice,
          weeklyRentalPrice,
          totalQuantity,
          status,
        });
      }
      case 'service': {
        const { name, description, price, pricingType, capacity, minimumGuests, status } = merged;
        return this.services.update(row.id, {
          name,
          description,
          price,
          pricingType,
          capacity,
          minimumGuests,
          status,
          location,
        });
      }
      case 'category': {
        const c = merged as unknown as CategoryChanges & { isActive: unknown };
        const run = async () => {
          if ('slug' in changes && (await this.slugTaken(String(changes['slug']), row.id)))
            throw new Error('This slug is already used by another category.');
          return firstValueFrom(
            this.categories.update(row.id, {
              name: c.name,
              nameAr: c.nameAr,
              slug: c.slug,
              description: c.description,
              type: c.type,
              sortOrder: c.sortOrder,
              isActive: 'isActive' in changes ? changes['isActive'] === 1 : !!c.isActive,
            }),
          );
        };
        return new Observable((sub) => {
          run().then(
            (v) => (sub.next(v), sub.complete()),
            (e) => sub.error(e),
          );
        });
      }
    }
  }

  private async load(entity: AssistantEntity): Promise<Row[]> {
    this.assertSession();
    const cached = this.cache.get(entity);
    if (cached) return cached;
    let rows: Row[];
    switch (entity) {
      case 'user':
        rows = (await firstValueFrom(this.users.list())).map((u) => ({
          id: u.id,
          name: u.fullName,
          detail: `${u.email} · ${ROLE_NAMES[u.role] ?? u.role}`,
          status: u.status,
          editable: u.role !== 'admin',
          raw: u,
        }));
        break;
      case 'company':
        rows = (await firstValueFrom(this.companies.list())).map((c) => ({
          id: c.id,
          name: c.name,
          detail: c.email,
          status: c.status,
          editable: true,
          raw: c,
        }));
        break;
      case 'product':
        rows = (await firstValueFrom(this.products.list())).map((p) => ({
          id: p.id,
          name: p.name,
          detail: `${p.offerType} · company #${p.companyId}`,
          status: p.status,
          editable: true,
          raw: p,
        }));
        break;
      case 'service':
        rows = (await firstValueFrom(this.services.list())).map((s) => ({
          id: s.id,
          name: s.name,
          detail: `${s.type} · company #${s.companyId}`,
          status: s.status,
          editable: true,
          raw: s,
        }));
        break;
      case 'category':
        rows = (await firstValueFrom(this.categories.list())).map((c) => ({
          id: c.id,
          name: c.name,
          detail: `${c.type} · ${c.slug}`,
          status: c.isActive ? 'active' : 'inactive',
          editable: true,
          raw: c,
        }));
        break;
      case 'order':
      case 'rental': {
        const data = await firstValueFrom(this.transactions.load());
        this.assertSession();
        if (data[entity === 'order' ? 'orders' : 'rentals'].failed)
          throw new Error(`Could not load ${LABELS[entity]}. Please try again; no empty result has been assumed.`);
        for (const kind of ['order', 'rental'] as const)
          this.cache.set(
            kind,
            data[kind === 'order' ? 'orders' : 'rentals'].data.map((t) => ({
              id: t.id,
              name: t.number,
              detail: `payment ${t.paymentStatus} · ${t.createdAt?.slice(0, 10) ?? ''}`,
              status: t.status,
              editable: false,
              raw: t.record,
            })),
          );
        return this.cache.get(entity)!;
      }
      case 'booking':
        const bookingData = await firstValueFrom(this.bookings.load());
        if (bookingData.bookingsFailed || bookingData.listingsFailed)
          throw new Error('Could not load complete booking details. Please try again.');
        rows = bookingData.bookings.map((b) => ({
          id: b.id,
          name: b.number,
          detail: `${b.type} · ${b.listingName} · payment ${b.paymentStatus}`,
          status: b.status,
          editable: false,
          raw: b.record,
        }));
        break;
    }
    this.assertSession();
    this.cache.set(entity, rows);
    return rows;
  }

  private assertSession(): void {
    const actor = this.auth.requireAccount(['admin']);
    if (this.actorId !== null && this.actorId !== actor.id) {
      this.cache.clear();
      this.previousRequests = [];
      this.chat.set([]);
      this.pending.set(null);
      this.choices.set(null);
      this.rows.set(null);
      throw new Error('The administrator account changed. Reopen the assistant before continuing.');
    }
    this.actorId = actor.id;
  }

  private async work(task: () => Promise<void>) {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.reply.set('');
    this.message.set('');
    this.rows.set(null);
    this.expanded.set(null);
    this.pending.set(null);
    this.choices.set(null);
    try {
      this.assertSession();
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
