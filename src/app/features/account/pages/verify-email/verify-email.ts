import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { FormControl, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { EmailOtpService } from '@core/auth/email-otp.service';

/** User enters the 6-digit code we emailed them. */
@Component({
  selector: 'app-verify-email',
  standalone: false,
  templateUrl: './verify-email.html',
  styleUrl: '../auth-page.scss',
})
export class VerifyEmail implements OnInit, OnDestroy {
  protected readonly auth = inject(AuthService);
  private readonly otp = inject(EmailOtpService);
  private readonly router = inject(Router);

  protected readonly code = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.pattern(/^\d{6}$/)],
  });
  protected readonly busy = signal(false);
  protected readonly sending = signal(false);
  protected readonly message = signal('');
  protected readonly error = signal('');
  protected readonly cooldown = signal(0);
  protected readonly configured = this.otp.isConfigured;
  private timer?: ReturnType<typeof setInterval>;

  private get uid(): string {
    return this.auth.firebaseUser()!.uid;
  }

  ngOnInit(): void {
    this.cooldown.set(this.otp.cooldownLeft(this.uid));
    this.timer = setInterval(() => this.cooldown.set(this.otp.cooldownLeft(this.uid)), 1000);
    // First visit (or old code expired): send a code automatically
    if (!this.otp.hasActiveCode(this.uid)) this.send();
  }

  ngOnDestroy(): void {
    clearInterval(this.timer);
  }

  async send(): Promise<void> {
    this.sending.set(true);
    this.error.set('');
    this.message.set('');
    try {
      const user = this.auth.firebaseUser()!;
      await this.otp.send(this.uid, user.email!, this.auth.profile()?.fullName ?? '');
      this.code.reset();
      this.cooldown.set(this.otp.cooldownLeft(this.uid));
      this.message.set(
        this.otp.isTestEmail(user.email!)
          ? 'Test account: enter the code 123456.'
          : this.configured
          ? 'We sent a 6-digit code to your email. Check your inbox and spam folder.'
          : 'EmailJS is not set up yet: the code is printed in the browser console (F12).',
      );
    } catch (err) {
      console.error('EmailJS error', err);
      const detail = (err as { text?: string })?.text ?? (err as Error)?.message ?? '';
      this.error.set(`We couldn't send the email. ${detail}`.trim());
    } finally {
      this.sending.set(false);
    }
  }

  async verify(): Promise<void> {
    if (this.code.invalid) {
      this.code.markAsTouched();
      return;
    }
    this.busy.set(true);
    this.error.set('');
    this.message.set('');
    try {
      const result = await this.otp.verify(this.uid, this.code.value);
      switch (result) {
        case 'ok':
          await this.auth.markEmailVerified();
          // Optional next step: offer face / fingerprint login
          await this.router.navigate(['/account/biometrics'], { queryParams: { setup: 1 } });
          return;
        case 'wrong':
          this.error.set(`Wrong code. ${this.otp.attemptsLeft(this.uid)} attempt(s) left.`);
          break;
        case 'expired':
          this.error.set('This code expired. Press "Send a new code".');
          break;
        case 'too-many':
          this.error.set('Too many wrong attempts. Press "Send a new code".');
          break;
        case 'missing':
          this.error.set('No code found. Press "Send a new code".');
          break;
      }
    } catch {
      this.error.set('Something went wrong. Please try again.');
    } finally {
      this.busy.set(false);
    }
  }

  async logout(): Promise<void> {
    await this.auth.signOutCompletely();
    await this.router.navigate(['/account/login']);
  }
}
