import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService, authErrorMessage } from '@core/auth/auth.service';
import { LoginAttemptsService } from '@core/auth/login-attempts.service';
import { WebAuthnService } from '@core/biometric/webauthn.service';

@Component({
  selector: 'app-login',
  standalone: false,
  templateUrl: './login.html',
  styleUrl: '../auth-split.scss',
})
export class Login implements OnInit {
  protected readonly auth = inject(AuthService);
  private readonly webauthn = inject(WebAuthnService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  protected readonly form = inject(FormBuilder).nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly showPassword = signal(false);
  private readonly attempts = inject(LoginAttemptsService);
  /** Shown when we logged the user out after 30 minutes without activity */
  protected readonly idleMessage = this.route.snapshot.queryParamMap.get('reason') === 'idle';

  /** Face / fingerprint unlock of a locked session on this device */
  protected readonly scanningFace = signal(false);
  protected readonly fingerprintReady = signal(false);
  protected readonly unlocking = signal(false);
  protected readonly bioError = signal('');

  async ngOnInit(): Promise<void> {
    await this.auth.ready;
    const locked = this.auth.lockedProfile();
    if (locked?.biometricCredentials?.length && this.webauthn.localCredentialId(locked.firebaseUid)) {
      this.fingerprintReady.set(await this.webauthn.isAvailable());
    }
  }

  /** Face button: opens the scanner only if a face is enrolled for the session saved on this device. */
  loginWithFace(): void {
    this.bioError.set('');
    if (!this.auth.lockedProfile()?.faceDescriptor?.length) {
      this.bioError.set('You have not registered face login on this device. Log in with your password, then turn it on from your account.');
      return;
    }
    this.scanningFace.set(true);
  }

  /** Fingerprint button: works only if a fingerprint is enrolled on this device for the saved session. */
  async loginWithFingerprint(): Promise<void> {
    this.bioError.set('');
    const locked = this.auth.lockedProfile();
    if (!locked || !this.fingerprintReady()) {
      this.bioError.set('You have not registered fingerprint login on this device. Log in with your password, then turn it on from your account.');
      return;
    }
    this.unlocking.set(true);
    try {
      const ok = await this.webauthn.verify(locked.firebaseUid, locked.biometricCredentials ?? []);
      ok ? await this.finishUnlock() : this.bioError.set('Fingerprint was not confirmed.');
    } catch {
      this.bioError.set('Fingerprint login was cancelled or failed.');
    } finally {
      this.unlocking.set(false);
    }
  }

  async onFaceMatched(): Promise<void> {
    this.scanningFace.set(false);
    await this.finishUnlock();
  }

  async useAnotherAccount(): Promise<void> {
    await this.auth.signOutCompletely();
  }

  private async finishUnlock(): Promise<void> {
    const user = this.auth.unlock();
    if (!user) {
      this.error.set('Session expired. Please log in with your password.');
      await this.auth.signOutCompletely();
      return;
    }
    const returnUrl = this.route.snapshot.queryParamMap.get('returnUrl') || this.auth.homeUrlFor(user);
    await this.router.navigateByUrl(returnUrl);
  }

  async loginWithGoogle(): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    try {
      const user = await this.auth.loginWithGoogle();
      const returnUrl = this.route.snapshot.queryParamMap.get('returnUrl') || this.auth.homeUrlFor(user);
      await this.router.navigateByUrl(returnUrl);
    } catch (err) {
      this.error.set(authErrorMessage(err));
    } finally {
      this.loading.set(false);
    }
  }

  async submit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { email, password } = this.form.getRawValue();
    const locked = this.attempts.lockedMinutes(email);
    if (locked) {
      this.error.set(`Too many wrong attempts. Try again in ${locked} minute(s).`);
      return;
    }
    this.loading.set(true);
    this.error.set('');
    try {
      const user = await this.auth.login(email, password);
      this.attempts.reset(email);
      const returnUrl = !this.auth.emailVerified()
        ? '/account/verify-email'
        : this.route.snapshot.queryParamMap.get('returnUrl') || this.auth.homeUrlFor(user);
      await this.router.navigateByUrl(returnUrl);
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
        const left = this.attempts.fail(email);
        this.error.set(
          left === 0
            ? 'Too many wrong attempts. Login is locked for 15 minutes.'
            : `Wrong email or password. ${left} attempt(s) left.`,
        );
      } else {
        this.error.set(authErrorMessage(err));
      }
    } finally {
      this.loading.set(false);
    }
  }
}
