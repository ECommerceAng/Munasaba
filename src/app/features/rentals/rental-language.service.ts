import { computed, Injectable, signal } from '@angular/core';

export type RentalLanguage = 'en' | 'ar';

@Injectable({ providedIn: 'root' })
export class RentalLanguageService {
  private readonly currentLanguage = signal<RentalLanguage>(this.readSavedLanguage());
  readonly language = this.currentLanguage.asReadonly();
  readonly direction = computed(() => this.currentLanguage() === 'ar' ? 'rtl' : 'ltr');

  toggle(): void {
    const nextLanguage = this.currentLanguage() === 'en' ? 'ar' : 'en';
    this.currentLanguage.set(nextLanguage);
    try {
      globalThis.localStorage?.setItem('munasaba-rental-language', nextLanguage);
    } catch {
      // Keep the in-memory choice if storage is unavailable.
    }
  }

  private readSavedLanguage(): RentalLanguage {
    try {
      return globalThis.localStorage?.getItem('munasaba-rental-language') === 'ar' ? 'ar' : 'en';
    } catch {
      return 'en';
    }
  }
}
