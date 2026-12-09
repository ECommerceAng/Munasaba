import { Component, inject, signal } from '@angular/core';
import { AbstractControl, FormBuilder, ValidationErrors, Validators } from '@angular/forms';
import { Router } from '@angular/router';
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
      phone: ['', [Validators.required, Validators.pattern(/^\+?[0-9 ]{7,15}$/)]],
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
      const { role, fullName, phone, email, password } = this.form.getRawValue();
      const user = await this.auth.register({ role, fullName, phone, email, password });
      await this.router.navigateByUrl(this.auth.homeUrlFor(user));
    } catch (err) {
      this.error.set(authErrorMessage(err));
    } finally {
      this.loading.set(false);
    }
  }
}
