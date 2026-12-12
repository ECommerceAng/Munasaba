import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { WebAuthnService } from '@core/biometric/webauthn.service';

/**
 * Turn face / fingerprint login on or off.
 * Shown once after email verification (?setup=1, with a Skip button) and from the profile.
 * Saved in MockAPI users: faceDescriptor (128 numbers) and biometricCredentials (ids only).
 */
@Component({
  selector: 'app-biometrics',
  standalone: false,
  templateUrl: './biometrics.html',
  styleUrls: ['../account-page.scss', './biometrics.scss'],
})
export class Biometrics implements OnInit {
  protected readonly auth = inject(AuthService);
  private readonly webauthn = inject(WebAuthnService);
  private readonly router = inject(Router);
  protected readonly setup = inject(ActivatedRoute).snapshot.queryParamMap.has('setup');

  protected readonly faceOn = computed(() => !!this.auth.profile()?.faceDescriptor?.length);
  protected readonly fingerprintOnHere = computed(() => {
    const user = this.auth.profile();
    const localId = user ? this.webauthn.localCredentialId(user.firebaseUid) : null;
    return !!localId && !!user?.biometricCredentials?.some((c) => c.id === localId);
  });
  protected readonly fingerprintSupported = signal(false);
  protected readonly scanning = signal(false);
  protected readonly busy = signal(false);
  protected readonly message = signal('');
  protected readonly error = signal('');

  async ngOnInit(): Promise<void> {
    this.fingerprintSupported.set(await this.webauthn.isAvailable());
  }

  async saveFace(descriptor: number[]): Promise<void> {
    this.scanning.set(false);
    await this.save({ faceDescriptor: descriptor }, 'Face login is on.');
  }

  async removeFace(): Promise<void> {
    await this.save({ faceDescriptor: [] }, 'Face login is off.');
  }

  async enableFingerprint(): Promise<void> {
    const user = this.auth.profile()!;
    this.error.set('');
    try {
      const cred = await this.webauthn.register(user.firebaseUid, user.email, user.fullName);
      await this.save(
        { biometricCredentials: [...(user.biometricCredentials ?? []), cred] },
        'Fingerprint login is on for this device.',
      );
    } catch (err) {
      console.error(err);
      this.error.set('Fingerprint setup was cancelled or is not supported here.');
    }
  }

  async removeFingerprint(): Promise<void> {
    const user = this.auth.profile()!;
    const localId = this.webauthn.localCredentialId(user.firebaseUid);
    this.webauthn.forgetLocal(user.firebaseUid);
    await this.save(
      { biometricCredentials: (user.biometricCredentials ?? []).filter((c) => c.id !== localId) },
      'Fingerprint login is off for this device.',
    );
  }

  finish(): void {
    this.router.navigateByUrl(this.auth.homeUrlFor(this.auth.profile()));
  }

  private async save(changes: Parameters<AuthService['updateProfile']>[0], ok: string): Promise<void> {
    this.busy.set(true);
    this.message.set('');
    this.error.set('');
    try {
      await this.auth.updateProfile(changes);
      this.message.set(ok);
    } catch {
      this.error.set('Could not save. Please try again.');
    } finally {
      this.busy.set(false);
    }
  }
}
