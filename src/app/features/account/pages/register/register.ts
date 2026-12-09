import { Component, inject, signal } from '@angular/core';
import { AbstractControl, FormBuilder, ValidationErrors, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { AccountType } from '@core/auth/account-type';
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

  protected readonly accountTypes: { value: AccountType; label: string }[] = [
    { value: 'customer', label: 'Customer' },
    { value: 'vendor', label: 'Vendor / Supplier' },
  ];

  protected readonly form = inject(FormBuilder).nonNullable.group(
    {
      accountType: ['customer' as AccountType, Validators.required],
      email: ['', [Validators.required, Validators.email]],
      password: ['', [Validators.required, Validators.minLength(6)]],
      confirmPassword: ['', Validators.required],
    },
    { validators: passwordsMatch },
  );
  protected readonly loading = signal(false);
  protected readonly error = signal('');

  async submit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.loading.set(true);
    this.error.set('');
    try {
      const { email, password, accountType } = this.form.getRawValue();
      await this.auth.register(email, password, accountType);
      await this.router.navigateByUrl(accountType === 'vendor' ? '/seller' : '/');
    } catch (err) {
      this.error.set(authErrorMessage(err));
    } finally {
      this.loading.set(false);
    }
  }
}
