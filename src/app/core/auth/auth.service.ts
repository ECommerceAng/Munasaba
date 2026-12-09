import { Injectable, computed, signal } from '@angular/core';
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
import { AccountType } from './account-type';

/**
 * Firebase is used ONLY for authentication (email + password).
 * Profile data, account type, addresses, companies and vendor approval
 * belong to the external API — do not store them in Firebase.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly auth: Auth = getAuth(initializeApp(environment.firebase));

  /** Current Firebase user, or null when signed out. */
  readonly user = signal<User | null>(null);
  readonly isLoggedIn = computed(() => this.user() !== null);

  /** Resolves once Firebase has restored the session on page load. */
  readonly ready: Promise<void>;

  constructor() {
    this.ready = new Promise((resolve) => {
      onAuthStateChanged(this.auth, (user) => {
        this.user.set(user);
        resolve();
      });
    });
  }

  async login(email: string, password: string): Promise<User> {
    const cred = await signInWithEmailAndPassword(this.auth, email, password);
    return cred.user;
  }

  async register(email: string, password: string, accountType: AccountType): Promise<User> {
    const cred = await createUserWithEmailAndPassword(this.auth, email, password);
    // TODO: when the external API is ready, send { uid, email, accountType } to it here.
    void accountType;
    return cred.user;
  }

  resetPassword(email: string): Promise<void> {
    return sendPasswordResetEmail(this.auth, email);
  }

  logout(): Promise<void> {
    return signOut(this.auth);
  }

  /** Token to send to the external API as `Authorization: Bearer <token>`. */
  async getIdToken(): Promise<string | null> {
    return (await this.user()?.getIdToken()) ?? null;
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
