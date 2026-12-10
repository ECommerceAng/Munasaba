import { Component, inject, signal, viewChild } from '@angular/core';
import { AbstractControl, FormBuilder, ValidationErrors, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { strongPasswordValidator } from '@shared/validators/password.validator';
import { Recaptcha } from '../../components/recaptcha/recaptcha';
import { realEmailValidator } from '@shared/validators/email.validator';
import { joMobileValidator, normalizeJoMobile } from '@shared/validators/phone.validator';
import { RegisterRole } from '@core/models/user.model';
import { AuthService, authErrorMessage } from '@core/auth/auth.service';

function passwordsMatch(group: AbstractControl): ValidationErrors | null {
  return group.get('password')?.value === group.get('confirmPassword')?.value
    ? null
    : { mismatch: true };
}

@Component({
  selector: 'app-register',
  standalone: false,
  templateUrl: './register.html',
  styleUrl: '../auth-page.scss',
})
export class Register {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly roles: { value: RegisterRole; label: string }[] = [
    { value: 'customer', label: 'Customer' },
    { value: 'equipmentOwner', label: 'Equipment owner' },
    { value: 'serviceProvider', label: 'Service provider' },
  ];

  protected readonly form = inject(FormBuilder).nonNullable.group(
    {
      role: ['customer' as RegisterRole, Validators.required],
      fullName: ['', Validators.required],
      phone: ['', [Validators.required, joMobileValidator]],
      email: ['', [Validators.required, realEmailValidator]],
      password: ['', [Validators.required, strongPasswordValidator]],
      confirmPassword: ['', Validators.required],
    },
    { validators: passwordsMatch },
  );
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly captchaToken = signal('');
  protected readonly submitted = signal(false);
  private readonly captcha = viewChild.required<Recaptcha>('captcha');

  /** Uses the account type picked above; Google fills in name and email. */
  async registerWithGoogle(): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    try {
      const user = await this.auth.loginWithGoogle(this.form.controls.role.value);
      await this.router.navigateByUrl(this.auth.homeUrlFor(user));
    } catch (err) {
      this.error.set(authErrorMessage(err));
    } finally {
      this.loading.set(false);
    }
  }

  async submit(): Promise<void> {
    this.submitted.set(true);
    if (this.form.invalid || !this.captchaToken()) {
      this.form.markAllAsTouched();
      return;
    }
    this.loading.set(true);
    this.error.set('');
    try {
      const { role, fullName, phone, email, password } = this.form.getRawValue();
      const user = await this.auth.register({
        role,
        fullName: fullName.trim(),
        phone: normalizeJoMobile(phone)!,
        email: email.trim(),
        password,
      });
      await this.router.navigateByUrl(this.auth.homeUrlFor(user));
    } catch (err) {
      this.error.set(authErrorMessage(err));
      this.captcha().reset(); // a reCAPTCHA token can only be used once
    } finally {
      this.loading.set(false);
    }
  }
}
