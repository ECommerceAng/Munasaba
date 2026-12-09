import { DOCUMENT } from '@angular/common';
import { inject, Injectable, signal } from '@angular/core';
import { arabicTranslations, Lang, TRANSLATIONS } from './translations';

export type Language = Lang;

@Injectable({ providedIn: 'root' })
export class LanguageService {
  private document = inject(DOCUMENT);
  private selectedLanguage = signal<Language>('en');
  readonly language = this.selectedLanguage.asReadonly();
  readonly lang = this.language;
  private dynamicMessages = Object.entries(arabicTranslations).filter(([key]) => key.includes('{')).map(([english, arabic]) => {
    const names: string[] = [];
    const pattern = english.split(/(\{\w+\})/g).map((part) => {
      if (/^\{\w+\}$/.test(part)) { names.push(part.slice(1, -1)); return '(.*?)'; }
      return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }).join('');
    return { pattern: new RegExp('^' + pattern + '$'), names, arabic };
  });

  constructor() {
    let saved: string | null = null;
    try { saved = this.document.defaultView?.localStorage.getItem('eventora-language') ?? this.document.defaultView?.localStorage.getItem('lang') ?? null; } catch { /* Storage may be unavailable. */ }
    this.setLanguage(saved === 'ar' ? 'ar' : 'en');
  }

  setLanguage(language: Language): void {
    this.selectedLanguage.set(language);
    this.document.documentElement.lang = language;
    this.document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
    try {
      this.document.defaultView?.localStorage.setItem('eventora-language', language);
      this.document.defaultView?.localStorage.setItem('lang', language);
    } catch { /* The toggle still works without storage. */ }
  }

  apply(language: Lang): void { this.setLanguage(language); }

  toggle(): void { this.setLanguage(this.language() === 'en' ? 'ar' : 'en'); }

  translate(value: unknown): string {
    if (value == null) return '';
    const text = String(value);
    const keyedTranslation = TRANSLATIONS[this.language()][text] ?? TRANSLATIONS.en[text];
    if (keyedTranslation !== undefined) return keyedTranslation;
    const english = Object.keys(arabicTranslations).find((key) => arabicTranslations[key] === text) || text;
    if (this.language() === 'en') return english;
    if (arabicTranslations[english]) return arabicTranslations[english];
    for (const message of this.dynamicMessages) {
      const match = english.match(message.pattern);
      if (match) return message.arabic.replace(/\{(\w+)\}/g, (_, name: string) => match[message.names.indexOf(name) + 1] || '');
    }
    return text;
  }
}
