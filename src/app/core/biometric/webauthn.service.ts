import { Injectable } from '@angular/core';

/** Saved in users.biometricCredentials (MockAPI). Only the credential id, never a fingerprint. */
export interface BiometricCredential {
  id: string; // base64url credential id
  device: string;
  createdAt: string;
}

const toB64url = (buf: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));

/**
 * Fingerprint / face / PIN of the device (Windows Hello, Touch ID, Android) through WebAuthn.
 * The fingerprint never leaves the device: the device just confirms "it's the owner".
 * DEMO NOTE: a real app sends the challenge from a server and verifies the signature there.
 * Here there is no server, so we only check that the device answered with a known credential.
 */
@Injectable({ providedIn: 'root' })
export class WebAuthnService {
  async isAvailable(): Promise<boolean> {
    return (
      !!window.PublicKeyCredential &&
      (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().catch(() => false))
    );
  }

  /** Asks the device to create a credential (shows fingerprint / Windows Hello prompt). */
  async register(uid: string, email: string, name: string): Promise<BiometricCredential> {
    const cred = (await navigator.credentials.create({
      publicKey: {
        challenge: random(32),
        rp: { name: 'Munasaba', id: location.hostname },
        user: { id: new TextEncoder().encode(uid), name: email, displayName: name || email },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' },
        timeout: 60000,
      },
    })) as PublicKeyCredential | null;
    if (!cred) throw new Error('No credential created');

    const credential = { id: toB64url(cred.rawId), device: this.deviceName(), createdAt: new Date().toISOString() };
    localStorage.setItem(this.localKey(uid), credential.id); // remember it exists on THIS device
    return credential;
  }

  /** Shows the fingerprint / Windows Hello prompt. Resolves true if the owner confirmed. */
  async verify(uid: string, credentials: BiometricCredential[]): Promise<boolean> {
    if (!credentials.length) return false;
    const assertion = (await navigator.credentials.get({
      publicKey: {
        challenge: random(32),
        rpId: location.hostname,
        allowCredentials: credentials.map((c) => ({ type: 'public-key' as const, id: fromB64url(c.id) })),
        userVerification: 'required',
        timeout: 60000,
      },
    })) as PublicKeyCredential | null;
    return !!assertion && credentials.some((c) => c.id === toB64url(assertion.rawId)) && !!uid;
  }

  /** Credential id created on this browser for this user (if any). */
  localCredentialId(uid: string): string | null {
    return localStorage.getItem(this.localKey(uid));
  }

  forgetLocal(uid: string): void {
    localStorage.removeItem(this.localKey(uid));
  }

  private localKey(uid: string): string {
    return `webauthn_${uid}`;
  }

  private deviceName(): string {
    const ua = navigator.userAgent;
    if (/Windows/.test(ua)) return 'Windows';
    if (/iPhone|iPad/.test(ua)) return 'iPhone/iPad';
    if (/Mac/.test(ua)) return 'Mac';
    if (/Android/.test(ua)) return 'Android';
    return 'This device';
  }
}
