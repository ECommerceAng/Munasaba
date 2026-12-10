import { Injectable, NgZone, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from './auth.service';

const IDLE_MS = 30 * 60 * 1000; // 30 minutes
const EVENTS = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart'];

/** Logs the user out after 30 minutes without any activity. Started once in AppModule. */
@Injectable({ providedIn: 'root' })
export class IdleLogoutService {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly zone = inject(NgZone);
  private lastActivity = Date.now();

  start(): void {
    // Run outside Angular so mouse moves don't trigger change detection
    this.zone.runOutsideAngular(() => {
      const touch = () => (this.lastActivity = Date.now());
      EVENTS.forEach((e) => window.addEventListener(e, touch, { passive: true }));
      setInterval(() => this.check(), 30_000);
    });
  }

  private check(): void {
    if (!this.auth.isLoggedIn() || Date.now() - this.lastActivity < IDLE_MS) return;
    this.lastActivity = Date.now();
    this.zone.run(async () => {
      await this.auth.logout();
      await this.router.navigate(['/account/login'], { queryParams: { reason: 'idle' } });
    });
  }
}
