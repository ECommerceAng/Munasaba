import { Injectable, InjectionToken, Injector, inject } from '@angular/core';
import { AuthService } from '@core/auth/auth.service';
import { UsersApiService } from '@core/api/users-api.service';
import { AppUser } from '@core/models/user.model';
import { FirebaseApp, deleteApp, initializeApp } from 'firebase/app';
import { Auth, createUserWithEmailAndPassword, deleteUser, initializeAuth, inMemoryPersistence, signOut } from 'firebase/auth';
import emailjs from '@emailjs/browser';
import { firstValueFrom, timeout } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { AdminUsersApiService } from './admin-accounts.service';

// Dedicated customer welcome template; keep the shared verification-code template unchanged.
export const CUSTOMER_WELCOME_TEMPLATE_ID = new InjectionToken<string>('Customer welcome email template', {
  providedIn: 'root', factory: () => 'template_dhi1oq2',
});

// This template belongs to the admin's EmailJS account, separate from the OTP sender.
const CUSTOMER_WELCOME_EMAIL = {
  serviceId: 'service_tcm82hw',
  publicKey: 'SeoeZW8ELn8RaNe74',
} as const;

export interface NewCustomer { fullName: string; email: string; phone: string; }
export interface CustomerCreationResult { user: AppUser; emailSent: boolean; emailError?: string; }

export function customerEmailError(error: unknown, password = ''): string {
  const response = error && typeof error === 'object' ? error as { status?: unknown; text?: unknown; message?: unknown } : {};
  const status = typeof response.status === 'number' ? ` (${response.status})` : '';
  let detail = typeof response.text === 'string' ? response.text : typeof response.message === 'string' ? response.message : 'No provider response was available. Check the browser Network panel and email service configuration.';
  if (password) detail = detail.split(password).join('[redacted]');
  detail = detail.replace(/[\r\n\t]/g, ' ').slice(0, 350);
  const hint = /template|public.?key|service.?id/i.test(detail)
    ? ' Verify that the template, service ID, and public key belong to the same EmailJS account.'
    : /recipient|to_email|address.*empty/i.test(detail) ? ' Set the template To Email field to {{to_email}}.' : '';
  return `Email delivery failed${status}: ${detail}${hint}`;
}

export function generateCustomerPassword(): string {
  const groups = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghijkmnopqrstuvwxyz', '23456789', '!@#$%*-_'];
  function randomIndex(length: number): number {
    const limit = Math.floor(0x100000000 / length) * length;
    let number: number;
    do { number = crypto.getRandomValues(new Uint32Array(1))[0]; } while (number >= limit);
    return number % length;
  }
  const alphabet = groups.join('');
  const password = groups.map((group) => group[randomIndex(group.length)]);
  while (password.length < 20) password.push(alphabet[randomIndex(alphabet.length)]);
  for (let index = password.length - 1; index > 0; index--) {
    const other = randomIndex(index + 1);
    [password[index], password[other]] = [password[other], password[index]];
  }
  return password.join('');
}

@Injectable({ providedIn: 'root' })
export class AdminCustomerRegistrationService {
  private readonly users = inject(UsersApiService);
  private readonly accounts = inject(AdminUsersApiService);
  private readonly injector = inject(Injector);
  private readonly templateId = inject(CUSTOMER_WELCOME_TEMPLATE_ID);
  private busy = false;
  // Only retained in memory for an explicit delivery retry; never persisted or logged.
  private pending: { user: AppUser; password: string; adminUid: string } | null = null;
  private deliveryError = '';
  get pendingEmailAddress(): string { return this.pending?.user.email ?? ''; }
  get lastEmailError(): string { return this.deliveryError; }
  get configured(): boolean { return !!this.templateId.trim() && !!CUSTOMER_WELCOME_EMAIL.serviceId && !!CUSTOMER_WELCOME_EMAIL.publicKey; }

  async create(input: NewCustomer): Promise<CustomerCreationResult> {
    if (!this.configured) throw new Error('Connect the customer welcome email template before creating accounts.');
    if (this.busy || this.pending) throw new Error('Finish the pending customer email before creating another account.');
    this.busy = true;
    let app: FirebaseApp | undefined;
    let secondary: Auth | undefined;
    try {
      const adminUid = await this.requireAdminUid();
      app = initializeApp(environment.firebase, `admin-customer-${crypto.randomUUID()}`);
      secondary = initializeAuth(app, { persistence: inMemoryPersistence });
      const email = input.email.trim();
      // Refresh identity checks rather than relying only on the page's loaded list.
      const profiles = await firstValueFrom(this.accounts.list().pipe(timeout(20000)));
      if (!Array.isArray(profiles) || profiles.some((profile) => profile.email?.toLowerCase() === email.toLowerCase())) {
        throw new Error('The email is already registered, or the existing accounts could not be verified.');
      }
      const password = generateCustomerPassword();
      const credential = await createUserWithEmailAndPassword(secondary, email, password);
      let user: AppUser;
      try {
        user = await firstValueFrom(this.users.create({ firebaseUid: credential.user.uid, fullName: input.fullName.trim(), email,
          phone: input.phone.trim(), avatar: '', role: 'customer', status: 'active', addresses: [], wishlist: [], cart: [],
          preferences: { language: 'en', currency: 'JOD' }, createdAt: new Date().toISOString(),
        }).pipe(timeout(20000)));
      } catch {
        let existing: AppUser | null;
        try { existing = await firstValueFrom(this.users.getByFirebaseUid(credential.user.uid).pipe(timeout(20000))); }
        catch { throw new Error('Firebase account creation succeeded, but the customer profile could not be confirmed. Check the accounts before retrying.'); }
        if (existing) user = existing;
        else {
          try { await deleteUser(credential.user); }
          catch { throw new Error('The profile could not be saved and the Firebase account could not be removed. Check the accounts before retrying.'); }
          throw new Error('The customer profile could not be saved. The newly created login account was removed; please try again.');
        }
      }
      this.pending = { user, password, adminUid };
      try { await this.deliver(); return { user, emailSent: true }; }
      catch (error) {
        this.deliveryError = customerEmailError(error, password);
        return { user, emailSent: false, emailError: this.deliveryError };
      }
    } finally {
      if (secondary) await signOut(secondary).catch(() => undefined);
      if (app) await deleteApp(app).catch(() => undefined);
      this.busy = false;
    }
  }

  async retryEmail(): Promise<void> {
    if (this.busy) return;
    if (!this.pending) throw new Error('The generated password is no longer available in this browser session. Use Forgot password for the existing customer account; do not create it again.');
    this.busy = true;
    try { await this.deliver(); }
    catch (error) { this.deliveryError = customerEmailError(error, this.pending?.password); throw new Error(this.deliveryError); }
    finally { this.busy = false; }
  }
  private async deliver(): Promise<void> {
    const pending = this.pending;
    if (!pending) return;
    if (await this.requireAdminUid() !== pending.adminUid) throw new Error('Sign in as the administrator who created this account.');
    await emailjs.send(CUSTOMER_WELCOME_EMAIL.serviceId, this.templateId, {
      to_email: pending.user.email, to_name: pending.user.fullName, password: pending.password,
      login_url: `${window.location.origin}/account/login`,
    }, { publicKey: CUSTOMER_WELCOME_EMAIL.publicKey });
    pending.password = '';
    this.pending = null;
    this.deliveryError = '';
  }
  private async requireAdminUid(): Promise<string> {
    const auth = this.injector.get(AuthService);
    await auth.ready;
    const firebaseUser = auth.firebaseUser();
    const profile = auth.profile();
    if (!firebaseUser || !profile || profile.firebaseUid !== firebaseUser.uid || profile.role !== 'admin' ||
        !['active', 'approved'].includes(profile.status)) {
      throw new Error('Sign in with an active administrator account.');
    }
    return firebaseUser.uid;
  }
}
