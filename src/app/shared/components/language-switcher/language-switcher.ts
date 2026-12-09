import { Component, inject } from '@angular/core';
import { LanguageService } from '../../../core/i18n/language.service';

@Component({
  selector: 'app-language-switcher', standalone: false,
  template: `<span class="language-label">{{ 'Language' | translate }}</span>
    <button class="button button-light" type="button" (click)="language.toggle()"
      [attr.lang]="language.language() === 'en' ? 'ar' : 'en'"
      [attr.aria-label]="language.language() === 'en' ? 'التبديل إلى العربية' : 'Switch to English'">
      {{ language.language() === 'en' ? 'العربية' : 'English' }}
    </button>`,
  styles: [':host { display: flex; align-items: center; gap: 10px; } .language-label { color: #70758b; font-size: .85rem; } button { min-width: 95px; }'],
})
export class LanguageSwitcher { readonly language = inject(LanguageService); }
