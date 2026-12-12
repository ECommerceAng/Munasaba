import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { Router } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';
import { FormBuilder, Validators } from '@angular/forms';
import { joMobileValidator, normalizeJoMobile } from '@shared/validators/phone.validator';
import { AuthService } from '@core/auth/auth.service';
import { CompaniesApiService } from '@core/api/companies-api.service';
import { Company, UserStatus } from '@core/models/user.model';
import { PreferencesService } from '@core/preferences/preferences.service';
import { Currency } from '@core/i18n/currency.service';
import { Lang } from '@core/i18n/translations';

/** Largest photo a person can pick; it is shrunk to a small square before saving. */
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const AVATAR_SIZE = 256;

/** One short line per account status, shown in the supplier's "Company & account" card. */
const STATUS_NOTE: Record<UserStatus, string> = {
  active: 'Your account is active.',
  approved: 'Your account is active.',
  pending: 'Your account is pending review.',
  rejected: 'Your account was rejected. Check your company details or contact support.',
  suspended: 'Your account is suspended. Please contact support.',
};

const STATUS_TONE: Record<UserStatus, 'ok' | 'wait' | 'bad'> = {
  active: 'ok',
  approved: 'ok',
  pending: 'wait',
  rejected: 'bad',
  suspended: 'bad',
};

/** Shows a stored +9627XXXXXXXX number as the local part typed after the +962 prefix. */
function localPhone(phone: string | undefined): string {
  const normalized = normalizeJoMobile(phone);
  return normalized ? normalized.slice(4) : (phone ?? '');
}

@Component({
  selector: 'app-profile',
  standalone: false,
  templateUrl: './profile.html',
  styleUrls: ['../account-page.scss', './profile.scss'],
})
/** Shared "My profile" page for every role except admin (admins use AdminProfile in the admin panel). */
export class Profile implements OnInit {
  protected readonly auth = inject(AuthService);
  protected readonly prefs = inject(PreferencesService);
  protected readonly saving = signal(false);
  protected readonly saved = signal(false);
  /** Kept for the admin profile page, which extends this component. */
  protected readonly message = signal('');
  protected readonly error = signal('');
  protected readonly photoError = signal('');
  protected readonly resetState = signal<'idle' | 'sending' | 'sent' | 'failed'>('idle');

  protected readonly languages: { value: Lang; label: string }[] = [
    { value: 'en', label: 'English' },
    { value: 'ar', label: 'العربية' },
  ];

  /** Circles that give the title plaque its scalloped edge (SVG units, viewBox 400 x 130). */
  protected readonly scallops = (() => {
    const dots: { x: number; y: number }[] = [];
    for (let x = 34; x <= 366; x += 22) dots.push({ x, y: 24 }, { x, y: 106 });
    for (let y = 46; y <= 84; y += 19) dots.push({ x: 24, y }, { x: 376, y });
    return dots;
  })();

  protected readonly form = inject(FormBuilder).nonNullable.group({
    fullName: ['', Validators.required],
    phone: ['', [Validators.required, joMobileValidator]],
    avatar: [''],
  });

  private readonly initial = signal(this.form.getRawValue());
  private readonly value = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });

  /** True only when a field really differs from what is saved (typing and undoing is not a change). */
  protected readonly changed = computed(() => {
    const now = { ...this.initial(), ...this.value() };
    const was = this.initial();
    return now.fullName.trim() !== was.fullName.trim() || now.phone.trim() !== was.phone.trim() || now.avatar !== was.avatar;
  });

  protected readonly avatar = computed(() => this.value().avatar ?? '');

  protected readonly initials = computed(() => {
    const name = (this.value().fullName || this.auth.profile()?.fullName || '').trim();
    const parts = name.split(/\s+/).filter(Boolean);
    return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || '?';
  });

  protected readonly defaultAddress = computed(() => {
    const list = this.auth.profile()?.addresses ?? [];
    return list.find((a) => a.isDefault) ?? list[0] ?? null;
  });

  /** Suppliers see their company and account status here (replaces the separate dropdown links). */
  private readonly companiesApi = inject(CompaniesApiService);
  protected readonly company = signal<Company | null>(null);
  protected readonly companyLoading = signal(false);

  private savedTimer?: ReturnType<typeof setTimeout>;
  private readonly router = inject(Router);

  constructor() {
    this.reset();
  }

  ngOnInit(): void {
    // An admin who opens /account/profile is sent to the admin panel's profile page.
    // (AdminProfile extends this class, so only redirect from the shared page itself.)
    if (this.auth.isAdmin() && Object.getPrototypeOf(this) === Profile.prototype) {
      void this.router.navigate(['/admin/profile'], { replaceUrl: true });
      return;
    }
    void this.loadCompany();
  }

  private async loadCompany(): Promise<void> {
    await this.auth.ready;
    const user = this.auth.profile();
    if (!user || !this.auth.isSupplier()) return;
    this.companyLoading.set(true);
    try {
      const company = await firstValueFrom(this.companiesApi.getByOwner(user.id));
      if (this.auth.profile()?.id === user.id) this.company.set(company);
    } catch {
      this.company.set(null);
    } finally {
      this.companyLoading.set(false);
    }
  }

  protected statusNote(status: UserStatus): string {
    return STATUS_NOTE[status] ?? '';
  }

  protected companyTone(status: Company['status']): string {
    return status === 'approved' ? 'ok' : status === 'pending' ? 'wait' : 'bad';
  }

  protected statusTone(status: UserStatus): string {
    return STATUS_TONE[status] ?? 'wait';
  }

  protected statusLabel(status: string): string {
    return status ? status[0].toUpperCase() + status.slice(1) : '';
  }

  /** Puts the saved profile back into the form. */
  protected reset(): void {
    const user = this.auth.profile();
    const values = {
      fullName: user?.fullName ?? '',
      phone: localPhone(user?.phone),
      avatar: user?.avatar ?? '',
    };
    this.initial.set(values);
    this.form.reset(values);
    this.photoError.set('');
    this.error.set('');
  }

  protected async onPhotoPicked(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = ''; // picking the same file again should still work
    this.photoError.set('');
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      this.photoError.set('Choose an image file.');
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      this.photoError.set('This image is too large (max 5 MB).');
      return;
    }
    try {
      this.setAvatar(await this.squarePhoto(file));
    } catch {
      this.photoError.set('Could not read this image.');
    }
  }

  protected removePhoto(): void {
    this.photoError.set('');
    this.setAvatar('');
  }

  private setAvatar(value: string): void {
    this.form.controls.avatar.setValue(value);
    this.form.controls.avatar.markAsDirty();
    this.saved.set(false);
  }

  /** Crops the photo to a centred square and shrinks it so it fits in the profile record. */
  private async squarePhoto(file: File): Promise<string> {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const side = Math.min(img.naturalWidth, img.naturalHeight);
      if (!side) throw new Error('Empty image');
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = AVATAR_SIZE;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('No canvas');
      ctx.drawImage(
        img,
        (img.naturalWidth - side) / 2,
        (img.naturalHeight - side) / 2,
        side,
        side,
        0,
        0,
        AVATAR_SIZE,
        AVATAR_SIZE,
      );
      const webp = canvas.toDataURL('image/webp', 0.85);
      return webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', 0.85);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async save(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    if (!this.changed() || this.saving()) return;
    this.saving.set(true);
    this.saved.set(false);
    this.error.set('');
    this.message.set('');
    try {
      const v = this.form.getRawValue();
      await this.auth.updateProfile({
        fullName: v.fullName.trim(),
        phone: normalizeJoMobile(v.phone)!,
        avatar: v.avatar,
      });
      this.reset();
      this.saved.set(true);
      this.message.set('Profile saved.');
      clearTimeout(this.savedTimer);
      this.savedTimer = setTimeout(() => this.saved.set(false), 3000);
    } catch {
      this.error.set('Could not save your profile. Please try again.');
    } finally {
      this.saving.set(false);
    }
  }

  async sendPasswordReset(email: string): Promise<void> {
    if (this.resetState() === 'sending') return;
    this.resetState.set('sending');
    try {
      await this.auth.resetPassword(email);
      this.resetState.set('sent');
    } catch {
      this.resetState.set('failed');
    }
  }

  protected setLanguage(lang: Lang): void {
    this.prefs.setLanguage(lang);
  }

  protected setCurrency(currency: Currency): void {
    this.prefs.setCurrency(currency);
  }
}
