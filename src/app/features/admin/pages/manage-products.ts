import { formatAdminDetail } from '../components/admin-detail-format';
import { Component, DestroyRef, ElementRef, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, Validators } from '@angular/forms';
import { RENTAL_DEPOSIT_RATE } from '../../rentals/data-access/rental-quote';
import { AdminProduct, AdminProductsService } from '../data-access/admin-products.service';

@Component({
  selector: 'app-manage-products', standalone: false,
  templateUrl: './manage-products.html', styleUrl: './manage-products.scss',
})
export class ManageProducts implements OnInit {
  protected readonly rentalDepositRate = RENTAL_DEPOSIT_RATE;
  @ViewChild('productDialog') private dialog?: ElementRef<HTMLDialogElement>;
  private readonly api = inject(AdminProductsService);
  private readonly destroyRef = inject(DestroyRef);
  readonly products = signal<AdminProduct[]>([]);
  readonly selected = signal<AdminProduct | null>(null);
  readonly mode = signal<'view' | 'edit' | 'delete'>('view');
  readonly loading = signal(false);
  readonly loaded = signal(false);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly actionError = signal('');
  readonly message = signal('');
  readonly query = signal('');
  readonly offerType = signal('');
  readonly status = signal('');
  readonly page = signal(1);
  readonly pageSize = 10;
  readonly statuses = computed(() => [...new Set(['active', 'inactive', 'pending', 'rejected', ...this.products().map((item) => item.status).filter(Boolean)])]);
  readonly filtered = computed(() => {
    const query = this.query().trim().toLowerCase();
    return this.products().filter((product) => (!this.status() || product.status === this.status()) &&
      (!this.offerType() || product.offerType === this.offerType() || product.offerType === 'both') &&
      (!query || [product.name, product.id, product.companyId, product.categoryId].some((value) => String(value ?? '').toLowerCase().includes(query))));
  });
  readonly pageCount = computed(() => Math.max(1, Math.ceil(this.filtered().length / this.pageSize)));
  readonly currentPage = computed(() => Math.min(this.page(), this.pageCount()));
  readonly visible = computed(() => this.filtered().slice((this.currentPage() - 1) * this.pageSize, this.currentPage() * this.pageSize));
  readonly summary = computed(() => [
    { label: 'Total products', count: this.products().length },
    { label: 'For sale', count: this.products().filter((item) => ['sale', 'both'].includes(item.offerType)).length },
    { label: 'For rent', count: this.products().filter((item) => ['rent', 'both'].includes(item.offerType)).length },
    { label: 'Active listings', count: this.products().filter((item) => item.status === 'active').length },
  ]);
  readonly form = inject(FormBuilder).nonNullable.group({
    name: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(150)]],
    description: ['', Validators.maxLength(4000)],
    salePrice: [0, [Validators.required, Validators.min(0)]],
    dailyRentalPrice: [0, [Validators.required, Validators.min(0)]],
    weeklyRentalPrice: [0, [Validators.required, Validators.min(0)]],
    totalQuantity: [0, [Validators.required, Validators.min(0), Validators.pattern(/^\d+$/)]],
    status: ['active', Validators.required],
  });

  thumbnailFor(product: AdminProduct): string | undefined {
    const gallery = Array.isArray(product.images) ? product.images : [product.images];
    const image = [product.imageUrl, ...gallery].find(
      (value): value is string => typeof value === 'string' && value.trim().length > 0,
    );
    return image?.trim();
  }

  hideUnavailableThumbnail(event: Event): void {
    (event.target as HTMLImageElement).style.display = 'none';
  }

  ngOnInit(): void {
    this.loading.set(true);
    this.api.list().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (products) => { this.products.set(products); this.loading.set(false); this.loaded.set(true); },
      error: () => { this.loading.set(false); this.error.set('Products could not be loaded. Reload the page to try again.'); },
    });
  }

  search(value: string): void { this.query.set(value); this.page.set(1); }
  filterOffer(value: string): void { this.offerType.set(value); this.page.set(1); }
  filterStatus(value: string): void { this.status.set(value); this.page.set(1); }

  open(product: AdminProduct, mode: 'view' | 'edit' | 'delete'): void {
    if (this.saving()) return;
    this.selected.set(product); this.mode.set(mode); this.actionError.set(''); this.message.set('');
    this.form.reset({ name: product.name ?? '', description: product.description ?? '',
      salePrice: product.salePrice ?? 0, dailyRentalPrice: product.dailyRentalPrice ?? 0,
      weeklyRentalPrice: product.weeklyRentalPrice ?? 0, totalQuantity: product.totalQuantity ?? 0, status: product.status ?? 'pending',
    });
    this.dialog?.nativeElement.showModal?.();
  }

  close(): void {
    if (this.saving()) return;
    this.dialog?.nativeElement.close?.(); this.selected.set(null); this.actionError.set('');
  }

  save(): void {
    const product = this.selected();
    if (!product || this.mode() !== 'edit' || this.saving()) return;
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    const values = this.form.getRawValue();
    if (!Number.isFinite(Number(product.soldQuantity)) || values.totalQuantity < Number(product.soldQuantity)) {
      this.actionError.set('Total quantity cannot be lower than the recorded sold quantity.'); return;
    }
    this.saving.set(true); this.actionError.set('');
    this.api.update(product.id, { ...values, name: values.name.trim(), description: values.description.trim() })
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (saved) => {
          this.products.update((products) => products.map((item) => item.id === product.id ? { ...item, ...saved } : item));
          this.saving.set(false); this.close(); this.message.set('Product updated successfully.');
        },
        error: () => { this.saving.set(false); this.actionError.set('The update could not be confirmed. Reload the page to check the latest product details.'); },
      });
  }

  confirmDelete(): void {
    const product = this.selected();
    if (!product || this.mode() !== 'delete' || this.saving()) return;
    this.saving.set(true); this.actionError.set('');
    this.api.removeIfUnused(product.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.products.update((products) => products.filter((item) => item.id !== product.id));
        this.saving.set(false); this.close(); this.message.set('Product deleted successfully.');
      },
      error: (error) => {
        this.saving.set(false);
        this.actionError.set(error instanceof Error ? error.message : 'Order and rental history could not be verified. Deletion is blocked. Reload the page before retrying.');
      },
    });
  }

  offerLabel(value: string): string { return ({ sale: 'Sale', rent: 'Rent', both: 'Sale & rent' } as Record<string, string>)[value] ?? 'Unknown'; }
  details(value: unknown): string { return formatAdminDetail(value); }
}
