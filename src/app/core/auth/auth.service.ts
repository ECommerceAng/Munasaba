import { EmailOtpService } from './email-otp.service';
import { FormControl, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { deleteApp, initializeApp } from 'firebase/app';
import {
  Auth,
  GoogleAuthProvider,
  User,
  createUserWithEmailAndPassword,
  getAuth,
  initializeAuth,
  inMemoryPersistence,
  deleteUser,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import { environment } from '../../../environments/environment';
import { UsersApiService } from '../api/users-api.service';
import { AppUser, RegisterRole, SUPPLIER_ROLES, UserRole } from '../models/user.model';

const LOCK_KEY = 'locked_session_uid';

export interface RegisterData {
  fullName: string;
  email: string;
  phone: string;
  password: string;
  role: RegisterRole;
}

/**
 * Firebase = login / register only (email + password).
 * The user's profile (role, status, ...) lives in the external API (MockAPI /users).
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly auth: Auth = getAuth(initializeApp(environment.firebase));
  private readonly usersApi = inject(UsersApiService);
  private registering = false;
  private readonly emailOtp = inject(EmailOtpService);

  /** Provision an identity without replacing the administrator session. */
  async createCustomer(data: { fullName: string; email: string; phone: string }): Promise<AppUser & { deliveryWarning?: string }> {
    const admin = this.requireAccount(['admin']);
    data = { ...data, email: data.email.trim() };
    if (!data.email || Validators.email(new FormControl(data.email)))
      throw new Error('Enter a valid customer email address. No account was created.');
    if (!this.emailOtp.accountEmailConfigured)
      throw new Error('Configure the EmailJS customer account template before creating customers.');
    const password = 'M!' + Array.from(crypto.getRandomValues(new Uint8Array(12)), n => n.toString(16).padStart(2, '0')).join('');
    // Do not provision either identity or profile until EmailJS accepts the message.
    try {
      await this.emailOtp.sendCustomerPassword(data.email, data.fullName, password);
    } catch (error) {
      const response = error as { status?: number; text?: string; message?: string } | null;
      const status = typeof response?.status === 'number' ? ' (' + response.status + ')' : '';
      const detail = String(response?.text || response?.message || 'No response from email service.')
        .replaceAll(password, '[redacted]').replaceAll(environment.emailjs.publicKey, '[redacted]').replaceAll(environment.emailjs.accountPublicKey, '[redacted]').slice(0, 500);
      throw new Error('No account was created. EmailJS could not send the password' + status + ': ' + detail);
    }
    if (this.requireAccount(['admin']).id !== admin.id)
      throw new Error('The administrator account changed. No customer account was created.');
    const app = initializeApp(environment.firebase, 'customer-' + crypto.randomUUID());
    try {
      const isolatedAuth = initializeAuth(app, { persistence: inMemoryPersistence });
      const credential = await createUserWithEmailAndPassword(isolatedAuth, data.email, password);
      try { this.requireAccount(['admin']); }
      catch (error) { await deleteUser(credential.user); throw error; }
      let customer: AppUser;
      try {
        customer = await firstValueFrom(this.usersApi.create({
          ...data, firebaseUid: credential.user.uid, role: 'customer', status: 'active', emailVerified: false,
          avatar: '', addresses: [], wishlist: [], cart: [],
          preferences: { language: 'en', currency: 'JOD' }, createdAt: new Date().toISOString(),
        }));
      } catch (error) {
        // Undo definite rejections only: a lost response may follow a successful profile write.
        if (error instanceof HttpErrorResponse && error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429)
          await deleteUser(credential.user);
        throw new Error('Customer creation could not be confirmed. Refresh accounts before retrying.');
      }
      return customer;
    } catch (error) {
      if ((error as { code?: string })?.code) throw new Error(authErrorMessage(error));
      throw error;
    } finally {
      await deleteApp(app);
    }
  }

  /** Firebase user (null when signed out). */
  readonly firebaseUser = signal<User | null>(null);
  /** Profile from the API (role, status, fullName, ...). */
  readonly profile = signal<AppUser | null>(null);

  readonly isLoggedIn = computed(() => this.firebaseUser() !== null);

  /**
   * "Locked" session = the user logged out but turned on face/fingerprint login.
   * Firebase stays signed in on this device; the app treats the user as logged out
   * until they unlock with their face or fingerprint (no password needed).
   * DEMO NOTE: without a server this is a convenience lock on this device, not server-side security.
   */
  readonly lockedProfile = signal<AppUser | null>(null);
  /**
   * Email is confirmed when the user entered the 6-digit code (saved as users.emailVerified),
   * or when Firebase already marked it verified (older accounts that used the email link).
   */  
  readonly emailVerified = computed(
    () => this.firebaseUser()?.emailVerified === true || this.profile()?.emailVerified === true,
  );
  readonly role = computed(() => this.profile()?.role ?? null);
  readonly isSupplier = computed(() => SUPPLIER_ROLES.includes(this.role()!));
  readonly isAdmin = computed(() => this.role() === 'admin');
  readonly accountActive = computed(
    () =>
      this.isLoggedIn() &&
      this.emailVerified() &&
      !!this.profile() &&
      ['active', 'approved'].includes(this.profile()!.status) &&
      this.profile()!.firebaseUid === this.firebaseUser()?.uid,
  );
  readonly canUseCustomerFeatures = computed(
    () => this.accountActive() && this.role() === 'customer',
  );
  readonly canManageEquipment = computed(
    () => this.accountActive() && this.role() === 'equipmentOwner',
  );
  readonly canManageServices = computed(
    () => this.accountActive() && this.role() === 'serviceProvider',
  );

  /** Shared account policy for private customer/supplier services. */
  requireAccount(roles: readonly UserRole[], allowPending = false): AppUser {
    const user = this.profile();
    if (
      !user ||
      !this.isLoggedIn() ||
      !this.emailVerified() ||
      user.firebaseUid !== this.firebaseUser()?.uid
    )
      throw new Error('Sign in with your own verified account.');
    if (
      !['active', 'approved'].includes(user.status) &&
      !(allowPending && ['pending', 'rejected'].includes(user.status))
    )
      throw new Error('Your account is not active.');
    if (!roles.includes(user.role)) throw new Error('Your role cannot access this section.');
    return user;
  }

  /** Resolves once the session (and profile) has been restored on page load. */
  readonly ready: Promise<void>;

  constructor() {
    this.ready = new Promise((resolve) => {
      onAuthStateChanged(this.auth, async (user) => {
        if (user && localStorage.getItem(LOCK_KEY) === user.uid) {
          // Session is locked: keep it, but don't log the user in yet
          this.firebaseUser.set(null);
          this.profile.set(null);
          const locked = await this.fetchProfile(user.uid);
          if (
            this.auth.currentUser?.uid === user.uid &&
            localStorage.getItem(LOCK_KEY) === user.uid
          )
            this.lockedProfile.set(locked);
          resolve();
          return;
        }
        if (this.profile()?.firebaseUid !== user?.uid) this.profile.set(null);
        this.firebaseUser.set(user);
        if (!user) {
          this.profile.set(null);
        } else if (!this.registering) {
          await this.loadProfile(user.uid);
        }
        resolve();
      });
    });
  }

  async login(email: string, password: string): Promise<AppUser | null> {
    this.clearLock();
    const cred = await signInWithEmailAndPassword(this.auth, email, password);
    this.profile.set(null);
    this.firebaseUser.set(cred.user);
    return this.loadProfile(cred.user.uid);
  }

  async register(data: RegisterData): Promise<AppUser> {
    this.registering = true;
    this.clearLock();
    try {
      const cred = await createUserWithEmailAndPassword(this.auth, data.email, data.password);
      const isSupplier = SUPPLIER_ROLES.includes(data.role);
      const created = await firstValueFrom(
        this.usersApi.create({
          firebaseUid: cred.user.uid,
          fullName: data.fullName,
          email: data.email,
          phone: data.phone,
          avatar: '',
          role: data.role,
          status: isSupplier ? 'pending' : 'active',
          addresses: [],
          wishlist: [],
          cart: [],
          preferences: { language: 'en', currency: 'JOD' },
          emailVerified: false,
          createdAt: new Date().toISOString(),
        }),
      ).catch(async (err) => {
        // Login without a profile is a broken account: remove it so the person can register again.
        await cred.user.delete();
        throw err;
      });
      if (
        this.auth.currentUser?.uid !== cred.user.uid ||
        this.firebaseUser()?.uid !== cred.user.uid
      )
        throw new Error('The account changed. Please try again.');
      this.profile.set(created);
      return created;
    } finally {
      this.registering = false;
    }
  }

  /**
   * Login / register with Google (popup). A new Google user gets a profile with `role`
   * (customer by default). Google already verified the email, so no code is needed.
   */
  async loginWithGoogle(role: RegisterRole = 'customer'): Promise<AppUser | null> {
    this.registering = true;
    this.clearLock();
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const cred = await signInWithPopup(this.auth, provider);
      this.profile.set(null);
      this.firebaseUser.set(cred.user);
      const existing = await this.fetchProfile(cred.user.uid);
      if (this.auth.currentUser?.uid !== cred.user.uid)
        throw new Error('The account changed. Please try again.');
      if (existing) {
        this.profile.set(existing);
        return existing;
      }
      const isSupplier = SUPPLIER_ROLES.includes(role);
      const created = await firstValueFrom(
        this.usersApi.create({
          firebaseUid: cred.user.uid,
          fullName: cred.user.displayName ?? cred.user.email ?? '',
          email: cred.user.email ?? '',
          phone: cred.user.phoneNumber ?? '',
          avatar: cred.user.photoURL ?? '',
          role,
          status: isSupplier ? 'pending' : 'active',
          addresses: [],
          wishlist: [],
          cart: [],
          preferences: { language: 'en', currency: 'JOD' },
          emailVerified: true,
          createdAt: new Date().toISOString(),
        }),
      );
      if (this.auth.currentUser?.uid !== cred.user.uid)
        throw new Error('The account changed. Please try again.');
      this.profile.set(created);
      return created;
    } finally {
      this.registering = false;
    }
  }

  /** Saves profile changes to the API (PUT /users/:id) and updates the signal. */
  async updateProfile(changes: Partial<AppUser>): Promise<AppUser> {
    const current = this.profile();
    if (!current || this.firebaseUser()?.uid !== current.firebaseUid)
      throw new Error('Not logged in');
    const allowed: (keyof AppUser)[] = [
      'fullName',
      'phone',
      'avatar',
      'addresses',
      'wishlist',
      'cart',
      'preferences',
      'emailVerified',
      'faceDescriptor',
      'biometricCredentials',
    ];
    const editable = Object.fromEntries(
      Object.entries(changes).filter(([key]) => allowed.includes(key as keyof AppUser)),
    ) as Partial<AppUser>;
    const updated = await firstValueFrom(this.usersApi.update(current.id, editable));
    if (
      this.profile()?.id !== current.id ||
      this.firebaseUser()?.uid !== current.firebaseUid ||
      updated.id !== current.id ||
      updated.firebaseUid !== current.firebaseUid
    )
      throw new Error('The account changed. Please try again.');
    this.profile.set(updated);
    return updated;
  }

  /** Called after the user enters the correct email code. */
  async markEmailVerified(): Promise<void> {
    await this.updateProfile({ emailVerified: true });
  }

  resetPassword(email: string): Promise<void> {
    return sendPasswordResetEmail(this.auth, email);
  }

  /** Has the user turned on face or fingerprint login? */
  hasBiometrics(user: AppUser | null = this.profile()): boolean {
    return !!user && (!!user.faceDescriptor?.length || !!user.biometricCredentials?.length);
  }

  /**
   * Logout. If face/fingerprint login is on, the session is only locked on this device
   * so it can be unlocked later without a password. Otherwise it's a normal sign-out.
   */
  async logout(): Promise<void> {
    const user = this.profile();
    const firebaseUser = this.firebaseUser();
    if (user && firebaseUser && this.hasBiometrics(user)) {
      localStorage.setItem(LOCK_KEY, firebaseUser.uid);
      this.lockedProfile.set(user);
      this.firebaseUser.set(null);
      this.profile.set(null);
      return;
    }
    await this.signOutCompletely();
  }

  /** Real Firebase sign-out (also forgets a locked session). */
  async signOutCompletely(): Promise<void> {
    this.clearLock();
    this.firebaseUser.set(null);
    this.profile.set(null);
    await signOut(this.auth);
  }

  /** Called after a successful face / fingerprint check on the login page. */
  unlock(): AppUser | null {
    const user = this.auth.currentUser;
    const profile = this.lockedProfile();
    if (!user || !profile || profile.firebaseUid !== user.uid) return null;
    this.clearLock();
    this.firebaseUser.set(user);
    this.profile.set(profile);
    return profile;
  }

  private clearLock(): void {
    localStorage.removeItem(LOCK_KEY);
    this.lockedProfile.set(null);
  }

  /** Token to send to a real API later as `Authorization: Bearer <token>`. */
  async getIdToken(): Promise<string | null> {
    return (await this.firebaseUser()?.getIdToken()) ?? null;
  }

  /** Where to send the user right after login / register. */
  homeUrlFor(user: AppUser | null): string {
    if (this.isLoggedIn() && !this.emailVerified()) return '/account/verify-email';
    if (!user) return '/';
    if (user.role === 'admin') return '/admin';
    if (SUPPLIER_ROLES.includes(user.role)) {
      return user.status === 'approved' || user.status === 'active' ? '/seller' : '/account/status';
    }
    return '/';
  }

  private async loadProfile(uid: string): Promise<AppUser | null> {
    const user = await this.fetchProfile(uid);
    if (this.firebaseUser()?.uid !== uid || this.auth.currentUser?.uid !== uid) return null;
    this.profile.set(user);
    return user;
  }

  private async fetchProfile(uid: string): Promise<AppUser | null> {
    try {
      return await firstValueFrom(this.usersApi.getByFirebaseUid(uid));
    } catch (err) {
      console.error('Could not load user profile', err);
      return null;
    }
  }
}

/** Turns Firebase error codes into short messages for the UI. */
export function authErrorMessage(err: unknown): string {
  const code = (err as { code?: string })?.code ?? '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Wrong email or password.';
    case 'auth/email-already-in-use':
      return 'This email is already registered.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters.';
    case 'auth/invalid-email':
      return 'Please enter a valid email.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Try again later.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Google sign-in was cancelled.';
    case 'auth/popup-blocked':
      return 'The browser blocked the Google popup. Allow popups and try again.';
    case 'auth/operation-not-allowed':
      return 'Google sign-in is not enabled for this app yet.';
    case 'auth/unauthorized-domain':
      return 'This website is not allowed for Google sign-in yet.';
    case 'auth/network-request-failed':
      return 'Network error. Check your connection.';
    default:
      return 'Something went wrong. Please try again.';
  }
}
