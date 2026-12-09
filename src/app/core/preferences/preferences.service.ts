import { Injectable, effect, inject } from '@angular/core';
import { AuthService } from '../auth/auth.service';
import { Currency, CurrencyService } from '../i18n/currency.service';
import { LanguageService } from '../i18n/language.service';
import { Lang } from '../i18n/translations';

/**
 * Language + currency for everyone.
 * Guests: saved in localStorage. Logged-in users: also saved in users.preferences (API).
 */
@Injectable({ providedIn: 'root' })
export class PreferencesService {
  private readonly auth = inject(AuthService);
  readonly language = inject(LanguageService);
  readonly currency = inject(CurrencyService);

  constructor() {
    // When a user logs in, use the preferences saved on their profile.
    effect(() => {
      const prefs = this.auth.profile()?.preferences;
      if (!prefs) return;
      if (prefs.language === 'ar' || prefs.language === 'en') this.language.apply(prefs.language);
      if (prefs.currency) this.currency.apply(prefs.currency as Currency);
    });
  }

  setLanguage(lang: Lang): void {
    this.language.apply(lang);
    this.saveToProfile();
  }

  setCurrency(currency: Currency): void {
    this.currency.apply(currency);
    this.saveToProfile();
  }

  private saveToProfile(): void {
    if (!this.auth.profile()) return;
    this.auth
      .updateProfile({
        preferences: { language: this.language.lang(), currency: this.currency.currency() },
      })
      .catch((err) => console.error('Could not save preferences', err));
  }
}
