import { DOCUMENT } from '@angular/common';
import { Injectable, inject, signal } from '@angular/core';
import { Lang, TRANSLATIONS } from './translations';

@Injectable({ providedIn: 'root' })
export class LanguageService {
  private readonly document = inject(DOCUMENT);
  readonly lang = signal<Lang>('en');

  constructor() {
    const saved = localStorage.getItem('lang') as Lang | null;
    this.apply(saved === 'ar' ? 'ar' : 'en');
  }

  /** Changes language, flips page direction (RTL for Arabic) and remembers it. */
  apply(lang: Lang): void {
    this.lang.set(lang);
    localStorage.setItem('lang', lang);
    const html = this.document.documentElement;
    html.lang = lang;
    html.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }

  translate(key: string): string {
    return TRANSLATIONS[this.lang()][key] ?? TRANSLATIONS.en[key] ?? key;
  }
}
