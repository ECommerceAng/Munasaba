import { Injectable } from '@angular/core';
import emailjs from '@emailjs/browser';
import { environment } from '../../../environments/environment';

const CODE_LIFETIME_MS = 5 * 60 * 1000; // 5 minutes
const MAX_ATTEMPTS = 5;
export const RESEND_COOLDOWN_S = 60;

interface StoredOtp {
  hash: string; // SHA-256 of uid + code (we never store the plain code)
  expiresAt: number;
  attempts: number;
  sentAt: number;
}

export type OtpCheck = 'ok' | 'wrong' | 'expired' | 'too-many' | 'missing';

/**
 * 6-digit email code sent with EmailJS.
 * Student-project version: the code is checked in the browser (a real app would do this on a server).
 */
@Injectable({ providedIn: 'root' })
export class EmailOtpService {
  get accountEmailConfigured(): boolean {
    const c = environment.emailjs;
    return [c.accountServiceId, c.accountTemplateId, c.accountPublicKey]
      .every(value => !!value?.trim() && !value.startsWith('YOUR_'));
  }

  async sendCustomerPassword(email: string, name: string, password: string): Promise<void> {
    if (!this.accountEmailConfigured) throw new Error('Configure the EmailJS customer account template before creating customers.');
    await emailjs.send(environment.emailjs.accountServiceId, environment.emailjs.accountTemplateId,
      { to_email: email, to_name: name, password, login_url: new URL('/account/login', location.origin).href },
      { publicKey: environment.emailjs.accountPublicKey });
  }

  private key(uid: string): string {
    return `otp_${uid}`;
  }

  get isConfigured(): boolean {
    const c = environment.emailjs;
    return !!c.serviceId && !c.serviceId.startsWith('YOUR_') && !c.publicKey.startsWith('YOUR_');
  }

  /** True if a code was sent and is still valid and usable. */
  hasActiveCode(uid: string): boolean {
    const otp = this.read(uid);
    return !!otp && Date.now() < otp.expiresAt && otp.attempts < MAX_ATTEMPTS;
  }

  /** Seconds until the user may ask for a new code (0 = now). */
  cooldownLeft(uid: string): number {
    const otp = this.read(uid);
    if (!otp) return 0;
    return Math.max(0, Math.ceil((otp.sentAt + RESEND_COOLDOWN_S * 1000 - Date.now()) / 1000));
  }

  /** TEMP (dev only): fake test accounts like admin@munasaba.com get the fixed code 123456. */
  isTestEmail(email: string): boolean {
    const domain = environment.testEmailDomain;
    return !!domain && email.toLowerCase().endsWith(domain.toLowerCase());
  }

  /** Creates a new code, saves its hash and emails it. */
  async send(uid: string, email: string, name: string): Promise<void> {
    const testAccount = this.isTestEmail(email);
    const code = testAccount ? '123456' : this.generateCode();
    const now = Date.now();
    this.write(uid, { hash: await this.hash(uid, code), expiresAt: now + CODE_LIFETIME_MS, attempts: 0, sentAt: now });

    if (testAccount) return; // no real inbox: don't call EmailJS

    if (!this.isConfigured) {
      // EmailJS keys not set yet: show the code in the console so you can still test.
      console.warn(`[EmailJS not configured] OTP for ${email}: ${code}`);
      return;
    }
    await emailjs.send(
      environment.emailjs.serviceId,
      environment.emailjs.templateId,
      { otp_code: code, to_email: email, to_name: name || email, valid_minutes: 5 },
      { publicKey: environment.emailjs.publicKey },
    );
  }

  async verify(uid: string, code: string): Promise<OtpCheck> {
    const otp = this.read(uid);
    if (!otp) return 'missing';
    if (Date.now() > otp.expiresAt) return 'expired';
    if (otp.attempts >= MAX_ATTEMPTS) return 'too-many';

    if ((await this.hash(uid, code.trim())) === otp.hash) {
      localStorage.removeItem(this.key(uid));
      return 'ok';
    }
    otp.attempts++;
    this.write(uid, otp);
    return otp.attempts >= MAX_ATTEMPTS ? 'too-many' : 'wrong';
  }

  attemptsLeft(uid: string): number {
    return MAX_ATTEMPTS - (this.read(uid)?.attempts ?? 0);
  }

  private generateCode(): string {
    const n = crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000;
    return n.toString().padStart(6, '0');
  }

  private async hash(uid: string, code: string): Promise<string> {
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${uid}:${code}`));
    return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
  }

  private read(uid: string): StoredOtp | null {
    try {
      return JSON.parse(localStorage.getItem(this.key(uid)) ?? 'null');
    } catch {
      return null;
    }
  }

  private write(uid: string, otp: StoredOtp): void {
    localStorage.setItem(this.key(uid), JSON.stringify(otp));
  }
}
