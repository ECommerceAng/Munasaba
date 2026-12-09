import { Component, inject, signal } from '@angular/core';
import { FormBuilder, Validators } from '@angular/forms';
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
    phone: [this.user?.phone ?? '', [Validators.required, Validators.pattern(/^\+?[0-9 ]{7,15}$/)]],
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
      await this.auth.updateProfile(this.form.getRawValue());
      this.message.set('Profile saved.');
      this.form.markAsPristine();
    } catch {
      this.error.set('Could not save your profile. Please try again.');
    } finally {
      this.saving.set(false);
    }
  }
}
