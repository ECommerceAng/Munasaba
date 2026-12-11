import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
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

/** The wizard asks one thing per screen, in this order. */
type Step = 'role' | 'fullName' | 'phone' | 'email' | 'password' | 'confirmPassword' | 'captcha';
const STEPS: Step[] = ['role', 'fullName', 'phone', 'email', 'password', 'confirmPassword', 'captcha'];

/** Text on the striped card next to the form, changes with each step. */
const ART: Record<Step, { small: string; big: string }> = {
  role: { small: 'hello', big: 'let’s begin' },
  fullName: { small: 'nice to', big: 'meet you' },
  phone: { small: 'stay', big: 'in touch' },
  email: { small: 'almost', big: 'there' },
  password: { small: 'keep it', big: 'safe' },
  confirmPassword: { small: 'one more', big: 'time' },
  captcha: { small: 'party', big: 'season' },
};

@Component({
  selector: 'app-register',
  standalone: false,
  templateUrl: './register.html',
  styleUrl: '../auth-split.scss',
})
export class Register {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly host = inject(ElementRef<HTMLElement>);

  protected readonly roles: { value: RegisterRole; label: string; desc: string; icon: string }[] = [
    { value: 'customer', label: 'Customer', desc: 'I’m planning an occasion', icon: '🎉' },
    { value: 'equipmentOwner', label: 'Equipment owner', desc: 'I rent out or sell equipment', icon: '🪑' },
    { value: 'serviceProvider', label: 'Service provider', desc: 'I offer services like catering or photography', icon: '📸' },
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

  /* ---------- Wizard ---------- */
  protected readonly steps = STEPS;
  protected readonly index = signal(0);
  protected readonly step = computed(() => STEPS[this.index()]);
  protected readonly isLast = computed(() => this.index() === STEPS.length - 1);
  protected readonly art = computed(() => ART[this.step()]);

  /** Is the answer on the current screen OK to move on? Marks it touched so errors show. */
  private stepValid(): boolean {
    const s = this.step();
    if (s === 'role' || s === 'captcha') return true;
    const ctrl = this.form.controls[s];
    ctrl.markAsTouched();
    if (s === 'confirmPassword') return ctrl.valid && !this.form.hasError('mismatch');
    return ctrl.valid;
  }

  next(): void {
    if (!this.stepValid()) return;
    this.error.set('');
    this.index.update((i) => Math.min(i + 1, STEPS.length - 1));
    this.focusInput();
  }

  back(): void {
    this.error.set('');
    this.index.update((i) => Math.max(i - 1, 0));
    this.focusInput();
  }

  /** Enter key: go to next screen, or register on the last one. */
  onEnter(): void {
    this.isLast() ? this.submit() : this.next();
  }

  private focusInput(): void {
    setTimeout(() =>
      (this.host.nativeElement as HTMLElement).querySelector<HTMLInputElement>('.step input:not([type=radio])')?.focus(),
    );
  }

  /** Uses the account type picked on the first screen; Google fills in name and email. */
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
      // Jump back to the first screen that still has a problem
      const bad = STEPS.findIndex(
        (s) =>
          (s !== 'role' && s !== 'captcha' && this.form.controls[s].invalid) ||
          (s === 'confirmPassword' && this.form.hasError('mismatch')),
      );
      if (bad !== -1) this.index.set(bad);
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
