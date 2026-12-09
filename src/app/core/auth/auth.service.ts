import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { initializeApp } from 'firebase/app';
import {
  Auth,
  User,
  createUserWithEmailAndPassword,
  getAuth,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import { environment } from '../../../environments/environment';
import { UsersApiService } from '../api/users-api.service';
import { AppUser, RegisterRole, SUPPLIER_ROLES } from '../models/user.model';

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

  /** Firebase user (null when signed out). */
  readonly firebaseUser = signal<User | null>(null);
  /** Profile from the API (role, status, fullName, ...). */
  readonly profile = signal<AppUser | null>(null);

  readonly isLoggedIn = computed(() => this.firebaseUser() !== null);
  readonly role = computed(() => this.profile()?.role ?? null);
  readonly isSupplier = computed(() => SUPPLIER_ROLES.includes(this.role()!));
  readonly isAdmin = computed(() => this.role() === 'admin');

  /** Resolves once the session (and profile) has been restored on page load. */
  readonly ready: Promise<void>;

  constructor() {
    this.ready = new Promise((resolve) => {
      onAuthStateChanged(this.auth, async (user) => {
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
    const cred = await signInWithEmailAndPassword(this.auth, email, password);
    return this.loadProfile(cred.user.uid);
  }

  async register(data: RegisterData): Promise<AppUser> {
    this.registering = true;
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
          createdAt: new Date().toISOString(),
        }),
      ).catch(async (err) => {
        // Login without a profile is a broken account: remove it so the person can register again.
        await cred.user.delete();
        throw err;
      });
      this.profile.set(created);
      return created;
    } finally {
      this.registering = false;
    }
  }

  /** Saves profile changes to the API (PUT /users/:id) and updates the signal. */
  async updateProfile(changes: Partial<AppUser>): Promise<AppUser> {
    const current = this.profile();
    if (!current) throw new Error('Not logged in');
    const updated = await firstValueFrom(this.usersApi.update(current.id, { ...current, ...changes }));
    this.profile.set(updated);
    return updated;
  }

  resetPassword(email: string): Promise<void> {
    return sendPasswordResetEmail(this.auth, email);
  }

  async logout(): Promise<void> {
    await signOut(this.auth);
    this.profile.set(null);
  }

  /** Token to send to a real API later as `Authorization: Bearer <token>`. */
  async getIdToken(): Promise<string | null> {
    return (await this.firebaseUser()?.getIdToken()) ?? null;
  }

  /** Where to send the user right after login / register. */
  homeUrlFor(user: AppUser | null): string {
    if (!user) return '/';
    if (user.role === 'admin') return '/admin';
    if (SUPPLIER_ROLES.includes(user.role)) {
      return user.status === 'approved' || user.status === 'active' ? '/seller' : '/account/status';
    }
    return '/';
  }

  private async loadProfile(uid: string): Promise<AppUser | null> {
    try {
      const user = await firstValueFrom(this.usersApi.getByFirebaseUid(uid));
      this.profile.set(user);
      return user;
    } catch (err) {
      console.error('Could not load user profile', err);
      this.profile.set(null);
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
    case 'auth/network-request-failed':
      return 'Network error. Check your connection.';
    default:
      return 'Something went wrong. Please try again.';
  }
}
