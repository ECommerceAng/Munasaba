import { Component, OnInit, OnDestroy, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { AdminIntelligenceService } from '../../features/admin/data-access/admin-intelligence.service';

@Component({
  selector: 'app-admin-layout',
  standalone: false,
  styleUrl: './admin-layout.scss',
  templateUrl: './admin-layout.html',
})
export class AdminLayout implements OnInit, OnDestroy {
  private readonly auth = inject(AuthService);
  readonly profile = this.auth.profile;
  readonly failedAvatar = signal('');
  private readonly router = inject(Router);
  readonly navigationOpen = signal(false);
  readonly loggingOut = signal(false);
  readonly logoutError = signal('');

  async logout(): Promise<void> {
    if (this.loggingOut()) return;
    this.loggingOut.set(true);
    this.logoutError.set('');
    try {
      await this.auth.logout();
      await this.router.navigate(['/account/login'], { replaceUrl: true });
    } catch {
      this.logoutError.set('Could not complete logout. Please try again.');
    } finally {
      this.loggingOut.set(false);
    }
  }
  readonly monitoring = inject(AdminIntelligenceService);
  readonly latestAlerts = computed(() => [...this.monitoring.alerts()]
    .sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0)).slice(0, 5));
  ngOnInit(): void { this.monitoring.start(); }
  ngOnDestroy(): void { this.monitoring.stop(); }
}
