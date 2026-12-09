import { Component, inject, signal } from '@angular/core';
import { FormBuilder, Validators } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { EventsService } from '../../data-access/events.service';
import {
  EventItem,
  EventRequirement,
  ProductSummary,
  RequirementStatus,
} from '../../data-access/event.model';

/** Event Requirements checklist. Every change is saved to the API right away. */
@Component({
  selector: 'app-event-requirements',
  standalone: false,
  styleUrl: '../events-page.scss',
  templateUrl: './event-requirements.html',
})
export class EventRequirements {
  private readonly api = inject(EventsService);

  protected readonly suggestions = [
    'Chairs',
    'Tables',
    'Screen',
    'Sound system',
    'Stage',
    'Lighting',
    'Catering',
    'Photographer',
  ];
  protected readonly statuses: RequirementStatus[] = ['planned', 'linked', 'done'];
  protected readonly event = signal<EventItem | null>(null);
  protected readonly items = signal<EventRequirement[]>([]);
  protected readonly saving = signal(false);
  protected readonly error = signal('');

  /** Names of linked products, by products.id. */
  protected readonly productNames = signal<Record<string, string>>({});
  /** Requirement whose product search panel is open. */
  protected readonly linking = signal<EventRequirement | null>(null);
  protected readonly results = signal<ProductSummary[] | null>(null);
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
      },
      error: () => this.error.set('Event not found.'),
    });
  }

  protected suggest(name: string): void {
    this.form.controls.name.setValue(name);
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
      { id: crypto.randomUUID(), name: trimmed, quantity, productId: null, status: 'planned' },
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
    // Name search is a substring match, so 'Chairs' must become 'Chair' to find 'Event Chair'.
    const q = text.trim().replace(/(?<=\w{3})s$/i, '');
    if (!q) return;
    this.searching.set(true);
    this.api.searchProducts(q).subscribe({
      next: (list) => {
        this.results.set(list);
        this.searching.set(false);
      },
      error: () => {
        this.error.set('Could not search products.');
        this.searching.set(false);
      },
    });
  }

  protected link(item: EventRequirement, product: ProductSummary): void {
    this.productNames.update((m) => ({ ...m, [product.id]: product.name }));
    this.save(
      this.items().map((r) =>
        r.id === item.id ? { ...r, productId: product.id, status: 'linked' as const } : r,
      ),
    );
    this.linking.set(null);
  }

  protected unlink(item: EventRequirement): void {
    this.save(
      this.items().map((r) =>
        r.id === item.id ? { ...r, productId: null, status: 'planned' as const } : r,
      ),
    );
  }

  protected remove(item: EventRequirement): void {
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
