import { computed, inject, Injectable } from '@angular/core';
import { LanguageService } from '@core/i18n/language.service';
export type RentalLanguage = 'en' | 'ar';
@Injectable({ providedIn: 'root' })
export class RentalLanguageService {
  private shared = inject(LanguageService);
  readonly language = this.shared.language;
  readonly direction = computed(() => this.language() === 'ar' ? 'rtl' : 'ltr');
  toggle(): void { this.shared.toggle(); }
}
