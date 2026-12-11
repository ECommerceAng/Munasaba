import { formatAdminDetail } from '../components/admin-detail-format';
import { Component, DestroyRef, ElementRef, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, Validators } from '@angular/forms';
import { AdminServiceListing, AdminServicesService } from '../data-access/admin-services.service';

@Component({
  selector: 'app-manage-services', standalone: false,
  templateUrl: './manage-services.html', styleUrl: './manage-services.scss',
})
export class ManageServices implements OnInit {
  @ViewChild('listingDialog') private dialog?: ElementRef<HTMLDialogElement>;
  private readonly api = inject(AdminServicesService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(FormBuilder);
  readonly listings = signal<AdminServiceListing[]>([]);
  readonly selected = signal<AdminServiceListing | null>(null);
  readonly mode = signal<'view' | 'edit' | 'delete'>('view');
  readonly loading = signal(false);
  readonly loaded = signal(false);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly actionError = signal('');
  readonly message = signal('');
  readonly query = signal('');
  readonly type = signal('');
  readonly status = signal('');
  readonly page = signal(1);
  readonly pageSize = 10;
  readonly statuses = computed(() => [...new Set(['active', 'inactive', 'pending', 'rejected', ...this.listings().map((item) => item.status).filter(Boolean)])]);
  readonly pricingTypes = computed(() => [...new Set(['fixed', 'perPerson', ...this.listings().map((item) => item.pricingType).filter(Boolean)])]);
  readonly filtered = computed(() => {
    const query = this.query().trim().toLowerCase();
    return this.listings().filter((listing) => (!this.type() || listing.type === this.type()) &&
      (!this.status() || listing.status === this.status()) && (!query ||
        [listing.name, listing.id, listing.companyId, listing.categoryId, listing.location?.['city']]
          .some((value) => String(value ?? '').toLowerCase().includes(query))));
  });
  readonly pageCount = computed(() => Math.max(1, Math.ceil(this.filtered().length / this.pageSize)));
  readonly currentPage = computed(() => Math.min(this.page(), this.pageCount()));
  readonly visible = computed(() => this.filtered().slice((this.currentPage() - 1) * this.pageSize, this.currentPage() * this.pageSize));
  readonly summary = computed(() => [
    { label: 'Total listings', count: this.listings().length },
    { label: 'Services', count: this.listings().filter((item) => item.type === 'service').length },
    { label: 'Venues', count: this.listings().filter((item) => item.type === 'venue').length },
    { label: 'Active listings', count: this.listings().filter((item) => item.status === 'active').length },
  ]);
  readonly form = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(150)]],
    description: ['', Validators.maxLength(4000)],
    price: [0, [Validators.required, Validators.min(0)]],
    pricingType: ['fixed', Validators.required],
    status: ['pending', Validators.required],
    city: ['', Validators.maxLength(100)], address: ['', Validators.maxLength(300)],
    capacity: this.fb.control<number | null>(null, [Validators.min(1), Validators.pattern(/^\d+$/)]),
    minimumGuests: this.fb.control<number | null>(null, [Validators.min(1), Validators.pattern(/^\d+$/)]),
  });

  ngOnInit(): void {
    this.loading.set(true);
    this.api.list().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (listings) => { this.listings.set(listings); this.loading.set(false); this.loaded.set(true); },
      error: () => { this.loading.set(false); this.error.set('Listings could not be loaded. Reload the page to try again.'); },
    });
  }

  search(value: string): void { this.query.set(value); this.page.set(1); }
  filterType(value: string): void { this.type.set(value); this.page.set(1); }
  filterStatus(value: string): void { this.status.set(value); this.page.set(1); }

  open(listing: AdminServiceListing, mode: 'view' | 'edit' | 'delete'): void {
    if (this.saving() || !['service', 'venue'].includes(listing.type)) return;
    this.selected.set(listing); this.mode.set(mode); this.actionError.set(''); this.message.set('');
    this.form.reset({ name: listing.name ?? '', description: listing.description ?? '', price: listing.price ?? 0,
      pricingType: listing.pricingType ?? 'fixed', status: listing.status ?? 'pending',
      city: String(listing.location?.['city'] ?? ''), address: String(listing.location?.['address'] ?? ''),
      capacity: listing.capacity ?? null, minimumGuests: listing.minimumGuests ?? null,
    });
    this.dialog?.nativeElement.showModal?.();
  }

  close(): void {
    if (this.saving()) return;
    this.dialog?.nativeElement.close?.(); this.selected.set(null); this.actionError.set('');
  }

  save(): void {
    const listing = this.selected();
    if (!listing || this.mode() !== 'edit' || this.saving()) return;
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    const values = this.form.getRawValue();
    if (values.capacity !== null && values.minimumGuests !== null && values.minimumGuests > values.capacity) {
      this.actionError.set('Minimum guests cannot exceed capacity.'); return;
    }
    const { city, address, ...fields } = values;
    this.saving.set(true); this.actionError.set('');
    this.api.update(listing.id, { ...fields, name: fields.name.trim(), description: fields.description.trim(),
      location: { ...(listing.location ?? {}), city: city.trim(), address: address.trim() },
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (saved) => {
        this.listings.update((listings) => listings.map((item) => item.id === listing.id ? { ...item, ...saved } : item));
        this.saving.set(false); this.close(); this.message.set('Listing updated successfully.');
      },
      error: () => { this.saving.set(false); this.actionError.set('The update could not be confirmed. Reload the page to check the latest details.'); },
    });
  }

  confirmDelete(): void {
    const listing = this.selected();
    if (!listing || this.mode() !== 'delete' || this.saving()) return;
    this.saving.set(true); this.actionError.set('');
    this.api.removeIfUnused(listing.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.listings.update((listings) => listings.filter((item) => item.id !== listing.id));
        this.saving.set(false); this.close(); this.message.set('Listing deleted successfully.');
      },
      error: (error) => {
        this.saving.set(false); this.actionError.set(error instanceof Error ? error.message :
          'Deletion could not be confirmed. Booking verification or removal failed. Reload the page before retrying.');
      },
    });
  }
  toggleListingStatus(listing: AdminServiceListing): void {
    if (!['service', 'venue'].includes(listing.type) || this.saving() || this.loading()) return;
    this.saving.set(true); this.error.set(''); this.message.set('');
    this.api.update(listing.id, { status: listing.status === 'suspended' ? 'active' : 'suspended' }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: saved => {
        const updated = { ...listing, ...saved, status: listing.status === 'suspended' ? 'active' : 'suspended' };
        this.listings.update(rows => rows.map(row => row.id === listing.id ? updated : row));
        if (this.selected()?.id === listing.id) this.selected.set(updated);
        this.saving.set(false); this.message.set(listing.status === 'suspended' ? 'Listing activated successfully.' : 'Listing suspended successfully.');
      },
      error: () => { this.saving.set(false); this.error.set('Status change could not be confirmed. Reload listings to check the current status.'); },
    });
  }

  details(value: unknown): string { return formatAdminDetail(value); }
  pricingLabel(value: string): string { return ({ fixed: 'Fixed price', perPerson: 'Per person' } as Record<string, string>)[value] ?? value; }
}
