import { Component, inject, signal } from '@angular/core';
import { FormBuilder, Validators } from '@angular/forms';
import { joMobileValidator, normalizeJoMobile } from '@shared/validators/phone.validator';
import { AuthService } from '@core/auth/auth.service';

@Component({
  selector: 'app-profile',
  standalone: false,
  templateUrl: './profile.html',
  styleUrl: '../account-page.scss',
})
export class Profile {
  protected readonly auth = inject(AuthService);
  protected readonly saving = signal(false);
  protected readonly message = signal('');
  protected readonly error = signal('');

  private readonly user = this.auth.profile();

  protected readonly form = inject(FormBuilder).nonNullable.group({
    fullName: [this.user?.fullName ?? '', Validators.required],
    phone: [this.user?.phone ?? '', [Validators.required, joMobileValidator]],
    avatar: [this.user?.avatar ?? ''],
  });

  async save(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.message.set('');
    this.error.set('');
    try {
      const v = this.form.getRawValue();
      await this.auth.updateProfile({ ...v, phone: normalizeJoMobile(v.phone)! });
      this.message.set('Profile saved.');
      this.form.markAsPristine();
    } catch {
      this.error.set('Could not save your profile. Please try again.');
    } finally {
      this.saving.set(false);
    }
  }
}
