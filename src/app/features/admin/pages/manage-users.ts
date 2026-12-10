import { Component, DestroyRef, ElementRef, Injector, OnInit, ViewChild, afterNextRender, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, Validators } from '@angular/forms';
import { AdminUsersApiService as UsersApiService } from '../data-access/admin-accounts.service';
import { AppUser, UserStatus } from '@core/models/user.model';
import { timeout } from 'rxjs';
import { ActivatedRoute } from '@angular/router';

@Component({
  selector: 'app-manage-users',
  standalone: false,
  templateUrl: './manage-users.html',
  styleUrl: './manage-users.scss',
})
export class ManageUsers implements OnInit {
  readonly providerMode = inject(ActivatedRoute, { optional: true })?.snapshot.data['accountRole'] === 'serviceProvider';
  readonly accountRole = this.providerMode ? 'serviceProvider' : 'customer';
  readonly accountLabel = this.providerMode ? 'Service provider' : 'Customer';
  @ViewChild('createDialog') private createDialog?: ElementRef<HTMLDialogElement>;
  @ViewChild('customerDetails') private customerDetails?: ElementRef<HTMLDialogElement>;
  private readonly injector = inject(Injector);
  private readonly api = inject(UsersApiService);
  private readonly destroyRef = inject(DestroyRef);
  readonly users = signal<AppUser[]>([]);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly loaded = signal(false);
  readonly error = signal('');
  readonly saveError = signal('');
  readonly message = signal('');
  readonly query = signal('');
  readonly status = signal('');
  readonly page = signal(1);
  readonly pageSize = 10;
  readonly selected = signal<AppUser | null>(null);
  readonly creating = signal(false);
  readonly mode = signal<'view' | 'edit' | 'delete'>('edit');
  readonly deleting = signal(false);
  readonly identityForm = inject(FormBuilder).nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    firebaseUid: ['', [Validators.required, Validators.pattern(/\S/)]],
  });
  private allUsers: AppUser[] = [];
  readonly statuses: UserStatus[] = ['active', 'approved', 'pending', 'rejected', 'suspended'];
  readonly form = inject(FormBuilder).nonNullable.group({
    fullName: ['', [Validators.required, Validators.maxLength(100), Validators.pattern(/\S/)]],
    phone: ['', [Validators.maxLength(30), Validators.pattern(/^[+\d\s().-]*$/)]],
  });
  readonly filtered = computed(() => {
    const query = this.query().trim().toLowerCase();
    return this.users().filter((user) => (!this.status() || user.status === this.status()) &&
      (!query || [user.fullName, user.email, user.phone, user.id]
        .some((value) => String(value ?? '').toLowerCase().includes(query))));
  });
  readonly pageCount = computed(() => Math.max(1, Math.ceil(this.filtered().length / this.pageSize)));
  readonly currentPage = computed(() => Math.min(this.page(), this.pageCount()));
  readonly visibleUsers = computed(() => this.filtered().slice(
    (this.currentPage() - 1) * this.pageSize, this.currentPage() * this.pageSize));
  readonly activeCount = computed(() => this.users().filter((user) => ['active', 'approved'].includes(user.status)).length);
  readonly suspendedCount = computed(() => this.users().filter((user) => user.status === 'suspended').length);

  ngOnInit(): void { this.load(); }

  load(): void {
    if (this.loading() || this.saving()) return;
    this.loading.set(true);
    this.error.set('');
    this.message.set('');
    this.api.list().pipe(timeout(20000), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (users) => {
        this.allUsers = users;
        this.users.set(users.filter((user) => user.role === this.accountRole));
        const selected = this.selected();
        if (selected) this.selected.set(users.find((item) => item.id === selected.id && item.role === this.accountRole) ?? null);
        this.loaded.set(true);
        this.loading.set(false);
      },
      error: () => {
        this.error.set(`${this.accountLabel} accounts could not be loaded. Please try again.`);
        this.loading.set(false);
      },
    });
  }

  search(value: string): void { this.query.set(value); this.page.set(1); }
  filterStatus(value: string): void { this.status.set(value); this.page.set(1); }

  open(user: AppUser, mode: 'view' | 'edit' | 'delete' = 'edit'): void {
    if (this.saving() || user.role !== this.accountRole || (this.providerMode && mode === 'delete')) return;
    this.selected.set(user);
    this.mode.set(mode);
    this.createDialog?.nativeElement.close?.();
    this.creating.set(false);
    this.deleting.set(mode === 'delete');
    this.form.reset({ fullName: user.fullName ?? '', phone: user.phone ?? '' });
    this.saveError.set('');
    this.message.set('');
    afterNextRender(() => {
      if (this.selected() && !this.customerDetails?.nativeElement.open) this.customerDetails?.nativeElement.showModal?.();
    }, { injector: this.injector });
  }

  close(): void {
    if (!this.saving()) {
      this.createDialog?.nativeElement.close?.();
      this.customerDetails?.nativeElement.close?.();
      this.selected.set(null); this.creating.set(false); this.deleting.set(false); this.saveError.set('');
    }
  }

  startCreate(): void {
    if (this.providerMode || this.saving() || this.loading() || !this.loaded()) return;
    this.close();
    this.creating.set(true);
    this.form.reset({ fullName: '', phone: '' });
    this.identityForm.reset({ email: '', firebaseUid: '' });
    this.message.set('');
    this.createDialog?.nativeElement.showModal?.();
  }

  create(): void {
    if (this.providerMode || !this.creating() || this.saving()) return;
    if (this.form.invalid || this.identityForm.invalid) {
      this.form.markAllAsTouched(); this.identityForm.markAllAsTouched(); return;
    }
    const { fullName, phone } = this.form.getRawValue();
    const email = this.identityForm.controls.email.value.trim();
    const firebaseUid = this.identityForm.controls.firebaseUid.value.trim();
    if (this.allUsers.some((user) => user.firebaseUid === firebaseUid || user.email?.toLowerCase() === email.toLowerCase())) {
      this.saveError.set('An account with this email or Firebase UID already exists.'); return;
    }
    this.saving.set(true); this.saveError.set('');
    this.api.create({ fullName: fullName.trim(), phone: phone.trim(), email, firebaseUid,
      role: 'customer', status: 'active', avatar: '', addresses: [], wishlist: [], cart: [],
      preferences: { language: 'en', currency: 'JOD' }, createdAt: new Date().toISOString(),
    }).pipe(timeout(20000), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (user) => {
        this.allUsers.push(user);
        this.users.update((users) => [user, ...users]);
        this.saving.set(false); this.creating.set(false); this.open(user);
        this.search(''); this.filterStatus(''); this.message.set('Customer profile created successfully.');
      },
      error: () => { this.saving.set(false); this.saveError.set('Creation could not be confirmed. Refresh accounts before retrying to avoid a duplicate.'); },
    });
  }

  confirmDelete(): void {
    const user = this.selected();
    if (!user || user.role !== 'customer' || !this.deleting() || this.saving()) return;
    this.saving.set(true); this.saveError.set('');
    this.api.remove(user.id).pipe(timeout(20000), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.users.update((users) => users.filter((item) => item.id !== user.id));
        this.allUsers = this.allUsers.filter((item) => item.id !== user.id);
        this.saving.set(false); this.close(); this.message.set('Customer profile deleted.');
      },
      error: () => { this.saving.set(false); this.saveError.set('Deletion could not be confirmed. Refresh accounts to check its current state.'); },
    });
  }

  saveDetails(): void {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    const values = this.form.getRawValue();
    this.update({ fullName: values.fullName.trim(), phone: values.phone.trim() });
  }

  setStatus(status: 'active' | 'approved' | 'suspended'): void { this.update({ status }); }
  toggleProviderStatus(user: AppUser): void {
    if (!this.providerMode || user.role !== 'serviceProvider' || this.saving() || this.loading()) return;
    this.saving.set(true); this.error.set(''); this.message.set('');
    this.api.update(user.id, { status: user.status === 'suspended' ? 'approved' : 'suspended' }).pipe(timeout(20000), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: saved => {
        const updated = { ...user, ...saved, status: (user.status === 'suspended' ? 'approved' : 'suspended') as UserStatus };
        this.users.update(rows => rows.map(row => row.id === user.id ? updated : row));
        if (this.selected()?.id === user.id) this.selected.set(updated);
        this.saving.set(false); this.message.set(user.status === 'suspended' ? 'Service provider activated successfully.' : 'Service provider suspended successfully.');
      },
      error: () => { this.saving.set(false); this.error.set('Status change could not be confirmed. Reload accounts to check the current status.'); },
    });
  }

  private update(changes: Partial<Pick<AppUser, 'fullName' | 'phone' | 'status'>>): void {
    const user = this.selected();
    if (!user || user.role !== this.accountRole || this.saving() || this.loading()) return;
    this.saving.set(true);
    this.saveError.set('');
    this.message.set('');
    this.api.update(user.id, changes).pipe(timeout(20000), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (saved) => {
        const updated = { ...user, ...saved, ...changes };
        this.users.update((users) => users.map((item) => item.id === user.id ? updated : item));
        this.selected.set(updated);
        this.saving.set(false);
        this.message.set(`${this.accountLabel} account updated successfully.`);
      },
      error: () => {
        this.saving.set(false);
        this.saveError.set('The account could not be updated. Please retry or refresh to check its current state.');
      },
    });
  }

  joined(value: string): string {
    const date = new Date(value);
    return Number.isFinite(date.getTime()) ? date.toLocaleDateString('en-GB') : 'Unavailable';
  }
}
