import { Injectable } from '@angular/core';

const MAX_FAILS = 5;
const LOCK_MS = 15 * 60 * 1000; // 15 minutes

interface Attempts {
  fails: number;
  lockedUntil: number;
}

/** Locks login for an email after 5 wrong passwords (in this browser). Firebase also throttles. */
@Injectable({ providedIn: 'root' })
export class LoginAttemptsService {
  private key(email: string): string {
    return `login_attempts_${email.trim().toLowerCase()}`;
  }

  /** Minutes left on the lock, or 0 if not locked. */
  lockedMinutes(email: string): number {
    const a = this.read(email);
    const left = a.lockedUntil - Date.now();
    return left > 0 ? Math.ceil(left / 60000) : 0;
  }

  /** Records a failed login. Returns how many tries are left (0 = now locked). */
  fail(email: string): number {
    const a = this.read(email);
    if (a.lockedUntil && a.lockedUntil < Date.now()) a.fails = 0; // old lock expired
    a.fails++;
    if (a.fails >= MAX_FAILS) {
      a.lockedUntil = Date.now() + LOCK_MS;
      a.fails = 0;
    }
    localStorage.setItem(this.key(email), JSON.stringify(a));
    return a.lockedUntil > Date.now() ? 0 : MAX_FAILS - a.fails;
  }

  reset(email: string): void {
    localStorage.removeItem(this.key(email));
  }

  private read(email: string): Attempts {
    try {
      return JSON.parse(localStorage.getItem(this.key(email)) ?? 'null') ?? { fails: 0, lockedUntil: 0 };
    } catch {
      return { fails: 0, lockedUntil: 0 };
    }
  }
}
