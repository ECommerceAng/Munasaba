import { DOCUMENT } from '@angular/common';
import { inject, Injectable, signal } from '@angular/core';
import { arabicTranslations } from './translations';

export type Language = 'en' | 'ar';

@Injectable({ providedIn: 'root' })
export class LanguageService {
  private document = inject(DOCUMENT);
  private selectedLanguage = signal<Language>('en');
  readonly language = this.selectedLanguage.asReadonly();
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
    try { saved = this.document.defaultView?.localStorage.getItem('eventora-language') ?? null; } catch { /* Storage may be unavailable. */ }
    this.setLanguage(saved === 'ar' ? 'ar' : 'en');
  }

  setLanguage(language: Language): void {
    this.selectedLanguage.set(language);
    this.document.documentElement.lang = language;
    this.document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
    try { this.document.defaultView?.localStorage.setItem('eventora-language', language); } catch { /* The toggle still works without storage. */ }
  }

  toggle(): void { this.setLanguage(this.language() === 'en' ? 'ar' : 'en'); }

  translate(value: unknown): string {
    if (value == null) return '';
    const text = String(value);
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
