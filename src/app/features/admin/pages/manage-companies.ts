import { Component, DestroyRef, ElementRef, Injector, OnInit, ViewChild, afterNextRender, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AdminCompaniesApiService as CompaniesApiService } from '../data-access/admin-accounts.service';
import { Company } from '@core/models/user.model';
import { switchMap, throwError, timeout } from 'rxjs';
import { AdminUsersApiService as UsersApiService } from '../data-access/admin-accounts.service';
import { FormBuilder, Validators } from '@angular/forms';

@Component({
  selector: 'app-manage-companies', standalone: false,
  templateUrl: './manage-companies.html', styleUrl: './manage-companies.scss',
})
export class ManageCompanies implements OnInit {
  @ViewChild('companyDialog') private companyDialog?: ElementRef<HTMLDialogElement>;
  @ViewChild('companyDetails') private companyDetails?: ElementRef<HTMLDialogElement>;
  private readonly injector = inject(Injector);
  private readonly api = inject(CompaniesApiService);
  private readonly usersApi = inject(UsersApiService);
  private readonly destroyRef = inject(DestroyRef);
  readonly companies = signal<Company[]>([]);
  readonly selected = signal<Company | null>(null);
  readonly editing = signal(false);
  readonly creating = signal(false);
  readonly deleting = signal(false);
  readonly form = inject(FormBuilder).nonNullable.group({
    name: ['', [Validators.required, Validators.maxLength(120), Validators.pattern(/\S/)]],
    ownerId: ['', [Validators.required, Validators.pattern(/\S/)]],
    businessType: ['', [Validators.required, Validators.maxLength(100), Validators.pattern(/\S/)]],
    email: ['', [Validators.required, Validators.email]],
    phone: ['', [Validators.maxLength(30), Validators.pattern(/^[+\d\s().-]*$/)]],
    description: ['', Validators.maxLength(2000)],
    city: ['', Validators.maxLength(100)], address: ['', Validators.maxLength(300)],
  });
  readonly loading = signal(false);
  readonly loaded = signal(false);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly actionError = signal('');
  readonly message = signal('');
  readonly query = signal('');
  readonly status = signal('');
  readonly page = signal(1);
  readonly pageSize = 10;
  readonly filtered = computed(() => {
    const query = this.query().trim().toLowerCase();
    return this.companies().filter((company) => (!this.status() || company.status === this.status()) &&
      (!query || [company.name, company.email, company.phone, company.businessType, company.id, company.ownerId]
        .some((value) => String(value ?? '').toLowerCase().includes(query))));
  });
  readonly pageCount = computed(() => Math.max(1, Math.ceil(this.filtered().length / this.pageSize)));
  readonly currentPage = computed(() => Math.min(this.page(), this.pageCount()));
  readonly visible = computed(() => this.filtered().slice((this.currentPage() - 1) * this.pageSize, this.currentPage() * this.pageSize));
  readonly summary = computed(() => [
    { label: 'Total companies', count: this.companies().length },
    { label: 'Pending review', count: this.companies().filter((item) => item.status === 'pending').length },
    { label: 'Approved', count: this.companies().filter((item) => item.status === 'approved').length },
    { label: 'Suspended', count: this.companies().filter((item) => item.status === 'suspended').length },
  ]);

  ngOnInit(): void { this.load(); }

  load(): void {
    if (this.loading() || this.saving()) return;
    this.loading.set(true);
    this.error.set('');
    this.message.set('');
    this.api.list().pipe(timeout(20000), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (companies) => {
        this.companies.set(companies);
        const selected = this.selected();
        if (selected) this.selected.set(companies.find((item) => item.id === selected.id) ?? null);
        this.loaded.set(true);
        this.loading.set(false);
      },
      error: () => {
        this.error.set('Company accounts could not be loaded. Please refresh to try again.');
        this.loading.set(false);
      },
    });
  }

  search(value: string): void { this.query.set(value); this.page.set(1); }
  filterStatus(value: string): void { this.status.set(value); this.page.set(1); }

  review(company: Company, mode: 'view' | 'edit' | 'delete' = 'view'): void {
    if (this.saving()) return;
    this.selected.set(company);
    this.creating.set(false); this.editing.set(false); this.deleting.set(false);
    this.actionError.set('');
    this.message.set('');
    this.companyDialog?.nativeElement.close?.();
    if (mode === 'edit') this.edit();
    if (mode === 'delete') this.deleting.set(true);
    if (mode !== 'edit') this.showReviewDialog();
  }

  close(): void {
    if (!this.saving()) {
      this.companyDialog?.nativeElement.close?.();
      this.companyDetails?.nativeElement.close?.();
      this.selected.set(null); this.creating.set(false); this.editing.set(false);
      this.deleting.set(false); this.actionError.set('');
    }
  }

  startCreate(): void {
    if (this.loading() || this.saving() || !this.loaded()) return;
    this.close(); this.form.reset(); this.creating.set(true); this.editing.set(true); this.message.set('');
    this.companyDialog?.nativeElement.showModal?.();
  }

  cancelEditor(): void {
    if (this.saving()) return;
    if (this.creating()) this.close();
    else { this.companyDialog?.nativeElement.close?.(); this.editing.set(false); this.actionError.set(''); this.showReviewDialog(); }
  }

  edit(): void {
    const company = this.selected();
    if (!company || this.saving()) return;
    this.companyDetails?.nativeElement.close?.();
    this.form.reset({ name: company.name ?? '', ownerId: company.ownerId ?? '',
      businessType: company.businessType ?? '', email: company.email ?? '', phone: company.phone ?? '',
      description: company.description ?? '', city: String(company.location?.['city'] ?? ''), address: String(company.location?.['address'] ?? ''),
    });
    this.editing.set(true); this.deleting.set(false); this.actionError.set('');
    this.companyDialog?.nativeElement.showModal?.();
  }

  save(): void {
    if (this.saving() || !this.editing()) return;
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    const values = this.form.getRawValue();
    const company = this.selected();
    const changes = { name: values.name.trim(), ownerId: values.ownerId.trim(), businessType: values.businessType.trim(),
      email: values.email.trim(), phone: values.phone.trim(), description: values.description.trim(),
      location: { ...(company?.location ?? {}), city: values.city.trim(), address: values.address.trim() },
    };
    if (!this.creating() && !company) return;
    this.saving.set(true); this.actionError.set(''); this.message.set('');
    const request = this.usersApi.get(changes.ownerId).pipe(switchMap((owner) => {
      if (owner.id !== changes.ownerId || !['equipmentOwner', 'serviceProvider'].includes(owner.role)) {
        return throwError(() => new Error('invalid-owner'));
      }
      return this.creating() ? this.api.create({ ...changes, status: 'pending', logo: '', coverImage: '',
      documents: [], gallery: [], businessHours: {}, rejectionReason: '', createdAt: new Date().toISOString(),
      }) : this.api.update(company!.id, changes);
    }));
    request.pipe(timeout(20000), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (saved) => {
        const updated = { ...company, ...saved, ...changes } as Company;
        this.companies.update((companies) => this.creating() ? [updated, ...companies] : companies.map((item) => item.id === updated.id ? updated : item));
        this.saving.set(false); this.creating.set(false); this.editing.set(false); this.selected.set(updated);
        this.companyDialog?.nativeElement.close?.();
        this.showReviewDialog();
        this.search(''); this.filterStatus(''); this.message.set('Company saved successfully.');
      },
      error: (error) => { this.saving.set(false); this.actionError.set(error.message === 'invalid-owner' || error.status === 404
        ? 'Owner ID must belong to an existing equipment owner or service provider.'
        : 'Save could not be confirmed. Check the owner ID and refresh companies before retrying.'); },
    });
  }

  confirmDelete(): void {
    const company = this.selected();
    if (!company || !this.deleting() || this.saving()) return;
    this.saving.set(true); this.actionError.set('');
    this.api.remove(company.id).pipe(timeout(20000), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.companies.update((companies) => companies.filter((item) => item.id !== company.id));
        this.saving.set(false); this.close(); this.message.set('Company deleted successfully.');
      },
      error: () => { this.saving.set(false); this.actionError.set('Deletion could not be confirmed. Refresh companies to check its current state.'); },
    });
  }

  setStatus(status: 'approved' | 'suspended'): void {
    const company = this.selected();
    if (!company || this.loading() || this.saving() || company.status === status) return;
    this.saving.set(true);
    this.actionError.set('');
    this.message.set('');
    this.api.setStatus(company.id, status).pipe(timeout(20000), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (saved) => {
        const updated: Company = { ...company, ...saved, status };
        this.companies.update((companies) => companies.map((item) => item.id === company.id ? updated : item));
        this.selected.set(updated);
        this.saving.set(false);
        this.message.set(`Company ${status === 'approved' ? 'approved' : 'suspended'} successfully.`);
      },
      error: () => {
        this.saving.set(false);
        this.actionError.set('The company could not be updated. Retry or refresh to check its current status.');
      },
    });
  }
  toggleCompanyStatus(company: Company): void {
    if (this.saving() || this.loading()) return;
    const status = company.status === 'suspended' ? 'approved' : 'suspended';
    this.saving.set(true); this.error.set(''); this.message.set('');
    this.api.setStatus(company.id, status).pipe(timeout(20000), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: saved => {
        const updated: Company = { ...company, ...saved, status };
        this.companies.update(rows => rows.map(row => row.id === company.id ? updated : row));
        if (this.selected()?.id === company.id) this.selected.set(updated);
        this.saving.set(false); this.message.set(status === 'approved' ? 'Company activated successfully.' : 'Company suspended successfully.');
      },
      error: () => { this.saving.set(false); this.error.set('Status change could not be confirmed. Reload companies to check the current status.'); },
    });
  }

  joined(value: string): string {
    const date = new Date(value);
    return Number.isFinite(date.getTime()) ? date.toLocaleDateString('en-GB') : 'Unavailable';
  }
  private showReviewDialog(): void {
    afterNextRender(() => {
      if (this.selected() && !this.editing() && !this.companyDetails?.nativeElement.open) this.companyDetails?.nativeElement.showModal?.();
    }, { injector: this.injector });
  }

  entries(value: unknown): { label: string; value: string }[] {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return [];
    return Object.entries(value).map(([label, entry]) => ({ label, value: this.describe(entry) }));
  }

  describe(value: unknown): string {
    if (value === null || value === undefined || value === '') return 'Not provided';
    return typeof value === 'object' ? JSON.stringify(value) : String(value);
  }

  documents(value: unknown): unknown[] { return Array.isArray(value) ? value : []; }

  documentUrl(value: unknown): string | null {
    const raw = typeof value === 'string' ? value : value && typeof value === 'object'
      ? (value as Record<string, unknown>)['url'] : null;
    if (typeof raw !== 'string') return null;
    try { const url = new URL(raw); return ['https:', 'http:'].includes(url.protocol) ? url.href : null; }
    catch { return null; }
  }
}
