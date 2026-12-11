import { Component, inject, signal } from '@angular/core';
import { FormBuilder, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { EventsService } from '../../data-access/events.service';
import { ConfirmationService } from '@shared/components/confirmation-dialog/confirmation.service';
import {
  EventItem,
  EventRequirement,
  ProductSummary,
  RequirementStatus,
  ServiceSummary,
} from '../../data-access/event.model';

/** Event Requirements checklist. Every change is saved to the API right away. */
@Component({
  selector: 'app-event-requirements',
  standalone: false,
  styleUrls: ['../events-page.scss', './event-requirements.scss'],
  templateUrl: './event-requirements.html',
})
export class EventRequirements {
  private readonly api = inject(EventsService);
  private readonly router = inject(Router);
  private readonly confirmation = inject(ConfirmationService);

  protected readonly suggestions = [
    'Venue',
    'Event service',
    'Catering',
    'Chairs',
    'Tables',
    'Screen',
    'Sound system',
    'Stage',
    'Lighting',
  ];
  protected readonly statuses: RequirementStatus[] = ['planned', 'linked', 'done'];
  protected readonly event = signal<EventItem | null>(null);
  protected readonly items = signal<EventRequirement[]>([]);
  protected readonly saving = signal(false);
  protected readonly error = signal('');

  /** Names of linked products and services, by products.id / services.id. */
  protected readonly productNames = signal<Record<string, string>>({});
  protected readonly serviceNames = signal<Record<string, string>>({});
  /** Company names by companies.id, to show who offers each result. */
  protected readonly companies = signal<Record<string, string>>({});
  /** Requirement whose search panel is open. */
  protected readonly linking = signal<EventRequirement | null>(null);
  protected readonly results = signal<{
    products: ProductSummary[];
    services: ServiceSummary[];
  } | null>(null);
  protected readonly searching = signal(false);

  protected readonly form = inject(FormBuilder).nonNullable.group({
    name: ['', [Validators.required, Validators.maxLength(60)]],
    quantity: [
      1,
      [Validators.required, Validators.min(1), Validators.max(100000), Validators.pattern(/^\d+$/)],
    ],
  });

  constructor() {
    const id = inject(ActivatedRoute).snapshot.paramMap.get('id')!;
    this.api.get(id).subscribe({
      next: (e) => {
        this.event.set(e);
        this.items.set(e.requirements);
        this.form.controls.quantity.setValue(e.guestsCount);
        const ids = new Set(e.requirements.map((r) => r.productId).filter((p) => p !== null));
        ids.forEach((pid) =>
          this.api.getProduct(pid).subscribe({
            next: (p) => this.productNames.update((m) => ({ ...m, [p.id]: p.name })),
            error: () => {}, // product deleted: the row keeps showing its id
          }),
        );
        e.requirements
          .filter((r) => r.serviceId)
          .forEach((r) =>
            this.api.getService(r.serviceId!).subscribe({
              next: (s) => this.serviceNames.update((m) => ({ ...m, [s.id]: s.name })),
              error: () => {}, // service deleted: the row keeps showing its id
            }),
          );
      },
      error: () => this.error.set('Event not found.'),
    });
    this.api.listCompanies().subscribe({
      next: (list) => this.companies.set(Object.fromEntries(list.map((c) => [c.id, c.name]))),
      error: () => {}, // results just show no company name
    });
  }

  protected suggest(name: string): void {
    this.form.controls.name.setValue(name);
    if (name === 'Venue' || name === 'Event service') {
      this.form.controls.quantity.setValue(1);
    } else if (name === 'Catering' && this.event()) {
      this.form.controls.quantity.setValue(this.event()!.guestsCount);
    }
  }

  protected add(): void {
    const { name, quantity } = this.form.getRawValue();
    const trimmed = name.trim();
    if (this.form.invalid || !trimmed) {
      this.form.markAllAsTouched();
      return;
    }
    if (this.items().some((r) => r.name.toLowerCase() === trimmed.toLowerCase())) {
      this.error.set(`"${trimmed}" is already in the list.`);
      return;
    }
    this.save([
      ...this.items(),
      {
        id: crypto.randomUUID(),
        name: trimmed,
        quantity,
        productId: null,
        serviceId: null,
        status: 'planned',
      },
    ]);
    this.form.reset({ name: '', quantity: this.event()?.guestsCount ?? 1 });
  }

  protected setQuantity(item: EventRequirement, input: HTMLInputElement): void {
    const quantity = Number(input.value);
    if (!Number.isInteger(quantity) || quantity < 1) {
      input.value = String(item.quantity);
      this.error.set('Quantity must be a whole number of 1 or more.');
      return;
    }
    this.save(this.items().map((r) => (r.id === item.id ? { ...r, quantity } : r)));
  }

  protected setStatus(item: EventRequirement, status: string): void {
    this.save(
      this.items().map((r) =>
        r.id === item.id ? { ...r, status: status as RequirementStatus } : r,
      ),
    );
  }

  protected openLink(item: EventRequirement): void {
    this.linking.set(item);
    this.results.set(null);
    this.search(item.name);
  }

  protected search(text: string): void {
    // Generic service requirements show active listings, while named requirements search by name.
    const rawQuery = text.trim();
    const allServices = /^(event\s+)?services?$/i.test(rawQuery);
    // Name search is a substring match, so 'Chairs' must become 'Chair' to find 'Event Chair'.
    const q = rawQuery.replace(/(?<=\w{3})s$/i, '');
    if (!q && !allServices) return;
    this.searching.set(true);
    forkJoin({
      products: allServices ? of([]) : this.api.searchProducts(q),
      services: this.api.searchServices(allServices ? '' : q),
    }).subscribe({
      next: (found) => {
        this.results.set(found);
        this.searching.set(false);
      },
      error: () => {
        this.error.set('Could not search products and services.');
        this.searching.set(false);
      },
    });
  }

  /**
   * Links the product to the requirement, then opens its page to buy or rent it.
   * The product details page (marketplace, member 02) gets the event and quantity.
   */
  protected buyOrRent(item: EventRequirement, p: ProductSummary, mode: 'buy' | 'rent'): void {
    this.productNames.update((m) => ({ ...m, [p.id]: p.name }));
    this.link(item, { productId: p.id, serviceId: null });
    this.router.navigate(['/marketplace/products', p.id], {
      queryParams: { eventId: this.event()!.id, quantity: item.quantity, mode },
    });
  }

  /** Adds the service to the event plan, then opens its page where the customer can book it. */
  protected book(item: EventRequirement, s: ServiceSummary): void {
    this.serviceNames.update((m) => ({ ...m, [s.id]: s.name }));
    this.link(item, { productId: null, serviceId: s.id });
    const section =
      s.type === 'venue' ? '/venues' : s.type === 'catering' ? '/catering' : '/services';
    this.router.navigate([section, s.id], {
      queryParams: { eventId: this.event()!.id, guests: this.event()!.guestsCount },
    });
  }

  private link(
    item: EventRequirement,
    ids: Pick<EventRequirement, 'productId' | 'serviceId'>,
  ): void {
    this.save(
      this.items().map((r) => (r.id === item.id ? { ...r, ...ids, status: 'linked' as const } : r)),
    );
    this.linking.set(null);
  }

  protected unlink(item: EventRequirement): void {
    this.save(
      this.items().map((r) =>
        r.id === item.id
          ? { ...r, productId: null, serviceId: null, status: 'planned' as const }
          : r,
      ),
    );
  }

  protected async remove(item: EventRequirement): Promise<void> {
    if (!(await this.confirmation.confirm({ title: `Remove “${item.name}”?`, message: 'This item will be removed from the event requirements.', confirmLabel: 'Remove', tone: 'danger' }))) return;
    this.save(this.items().filter((r) => r.id !== item.id));
  }

  private save(requirements: EventRequirement[]): void {
    const previous = this.items();
    this.items.set(requirements);
    this.saving.set(true);
    this.error.set('');
    this.api.update(this.event()!.id, { requirements }).subscribe({
      next: () => this.saving.set(false),
      error: () => {
        this.items.set(previous); // roll back so the screen matches the API
        this.error.set('Could not save. Your last change was undone.');
        this.saving.set(false);
      },
    });
  }
}
