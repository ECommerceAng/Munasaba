import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { Currency } from '@core/i18n/currency.service';
import { PreferencesService } from '@core/preferences/preferences.service';

@Component({
  selector: 'app-navbar',
  standalone: false,
  templateUrl: './navbar.html',
  styleUrl: './navbar.scss',
})
export class Navbar {
  protected readonly auth = inject(AuthService);
  protected readonly prefs = inject(PreferencesService);
  private readonly router = inject(Router);
  protected menuOpen = false;

  /** Add / remove links here — the whole team shares this list. `key` is in translations.ts */
  protected readonly links = [
    { key: 'nav.venues', path: '/venues' },
    { key: 'nav.services', path: '/services' },
    { key: 'nav.catering', path: '/catering' },
    { key: 'nav.rentals', path: '/rentals' },
    { key: 'nav.shop', path: '/shop' },
    { key: 'nav.marketplace', path: '/marketplace' },
    { key: 'nav.events', path: '/events' },
    { key: 'nav.companies', path: '/companies' },
  ];

  protected get dashboardUrl(): string {
    const status = this.auth.profile()?.status;
    return status === 'approved' || status === 'active' ? '/seller' : '/account/status';
  }

  toggleLanguage(): void {
    this.prefs.setLanguage(this.prefs.language.lang() === 'ar' ? 'en' : 'ar');
  }

  changeCurrency(value: string): void {
    this.prefs.setCurrency(value as Currency);
  }

  async logout(): Promise<void> {
    await this.auth.logout();
    this.router.navigate(['/']);
  }
}
