import { Component, DestroyRef, ElementRef, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, Validators } from '@angular/forms';
import { AdminCategoriesService, AdminCategory } from '../data-access/admin-categories.service';

@Component({
  selector: 'app-manage-categories', standalone: false,
  templateUrl: './manage-categories.html', styleUrl: './manage-categories.scss',
})
export class ManageCategories implements OnInit {
  @ViewChild('categoryDialog') private dialog?: ElementRef<HTMLDialogElement>;
  private readonly api = inject(AdminCategoriesService);
  private readonly destroyRef = inject(DestroyRef);
  readonly categories = signal<AdminCategory[]>([]);
  readonly selected = signal<AdminCategory | null>(null);
  readonly mode = signal<'create' | 'view' | 'edit' | 'delete'>('create');
  readonly loading = signal(false);
  readonly loaded = signal(false);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly actionError = signal('');
  readonly message = signal('');
  readonly query = signal('');
  readonly type = signal('');
  readonly active = signal('');
  readonly page = signal(1);
  readonly pageSize = 10;
  readonly categoryTypes = ['product', 'service', 'venue', 'catering'];
  readonly managed = computed(() => this.categories());
  readonly filtered = computed(() => {
    const query = this.query().trim().toLowerCase();
    return [...this.managed()].filter((category) => (!this.type() || (this.type() === '__unknown__' ? !this.categoryTypes.includes(category.type) : category.type === this.type())) &&
      (!this.active() || category.isActive === (this.active() === 'active')) &&
      (!query || [category.name, category.nameAr, category.slug, category.id].some((value) => String(value ?? '').toLowerCase().includes(query))))
      .sort((a, b) => Number(a.sortOrder ?? 0) - Number(b.sortOrder ?? 0) || String(a.name ?? '').localeCompare(String(b.name ?? '')));
  });
  readonly pageCount = computed(() => Math.max(1, Math.ceil(this.filtered().length / this.pageSize)));
  readonly currentPage = computed(() => Math.min(this.page(), this.pageCount()));
  readonly visible = computed(() => this.filtered().slice((this.currentPage() - 1) * this.pageSize, this.currentPage() * this.pageSize));
  readonly summary = computed(() => [
    { label: 'Total categories', count: this.managed().length },
    { label: 'Product categories', count: this.managed().filter((item) => item.type === 'product').length },
    { label: 'Service categories', count: this.managed().filter((item) => item.type === 'service').length },
    { label: 'Active categories', count: this.managed().filter((item) => item.isActive).length },
  ]);
  readonly form = inject(FormBuilder).nonNullable.group({
    name: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(100)]],
    nameAr: ['', Validators.maxLength(100)],
    slug: ['', [Validators.required, Validators.pattern(/^[a-z0-9]+(?:-[a-z0-9]+)*$/), Validators.maxLength(120)]],
    description: ['', Validators.maxLength(2000)],
    type: ['product', [Validators.required]],
    isActive: [true], sortOrder: [0, [Validators.required, Validators.min(0), Validators.pattern(/^\d+$/)]],
  });

  ngOnInit(): void {
    this.loading.set(true);
    this.api.list().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (categories) => { this.categories.set(categories); this.loaded.set(true); this.loading.set(false); },
      error: () => { this.loading.set(false); this.error.set('Categories could not be loaded. Reload the page to try again.'); },
    });
  }
  search(value: string): void { this.query.set(value); this.page.set(1); }
  filterType(value: string): void { this.type.set(value); this.page.set(1); }
  filterActive(value: string): void { this.active.set(value); this.page.set(1); }

  open(mode: 'create' | 'view' | 'edit' | 'delete', category?: AdminCategory): void {
    if (this.saving() || this.loading() || !this.loaded() || (mode !== 'create' && !category)) return;
    this.mode.set(mode); this.selected.set(category ?? null); this.message.set(''); this.actionError.set('');
    this.form.reset({ name: category?.name ?? '', nameAr: category?.nameAr ?? '', slug: category?.slug ?? '',
      description: category?.description ?? '', type: category?.type ?? 'product', isActive: category?.isActive ?? true, sortOrder: category?.sortOrder ?? 0,
    });
    this.dialog?.nativeElement.showModal?.();
  }
  close(): void {
    if (this.saving()) return;
    this.dialog?.nativeElement.close?.(); this.selected.set(null); this.actionError.set('');
  }
  save(): void {
    if (this.saving() || this.mode() === 'delete' || this.mode() === 'view') return;
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    const category = this.selected();
    if (this.mode() === 'edit' && !category) return;
    const values = this.form.getRawValue();
    if (this.categories().some((item) => item.id !== category?.id && item.slug?.toLowerCase() === values.slug.toLowerCase())) {
      this.actionError.set('This slug is already used by another category. Choose a unique slug.'); return;
    }
    const changes = { ...values, name: values.name.trim(), nameAr: values.nameAr.trim(), description: values.description.trim(),
      type: values.type,
    };
    if (!this.categoryTypes.includes(changes.type) && changes.type !== category?.type) {
      this.actionError.set('Choose Product, Service, Venue, or Catering.'); return;
    }
    this.saving.set(true); this.actionError.set('');
    const request = category ? this.api.update(category.id, changes) : this.api.create(changes);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (saved) => {
        this.categories.update((categories) => category ? categories.map((item) => item.id === category.id ? { ...item, ...saved } : item) : [...categories, saved]);
        this.saving.set(false); this.close(); this.search(''); this.filterType(''); this.filterActive('');
        this.message.set(category ? 'Category updated successfully.' : 'Category created successfully.');
      },
      error: () => { this.saving.set(false); this.actionError.set('Save could not be confirmed. Reload the page before retrying to avoid duplicates.'); },
    });
  }
  confirmDelete(): void {
    const category = this.selected();
    if (!category || this.mode() !== 'delete' || this.saving()) return;
    this.saving.set(true); this.actionError.set('');
    this.api.removeIfUnused(category.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.categories.update((categories) => categories.filter((item) => item.id !== category.id));
        this.saving.set(false); this.close(); this.message.set('Category deleted successfully.');
      },
      error: (error) => { this.saving.set(false); this.actionError.set(error instanceof Error ? error.message :
        'Deletion could not be confirmed. Usage verification or removal failed. Reload the page before retrying.'); },
    });
  }
}
