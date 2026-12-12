import { TestBed } from '@angular/core/testing';
import { LanguageService } from '@core/i18n/language.service';

import { RentalLanguageService } from './rental-language.service';
import { RentalTranslatePipe } from './rental-translate.pipe';

describe('Rental pages follow the shared language', () => {
  const storageKey = 'eventora-language';

  beforeEach(() => {
    localStorage.removeItem(storageKey);
    localStorage.removeItem('lang');
    TestBed.configureTestingModule({ providers: [RentalLanguageService] });
  });

  afterEach(() => {localStorage.removeItem(storageKey); localStorage.removeItem('lang');});

  it('updates the rental layout direction when the shared language changes', () => {
    const language = TestBed.inject(RentalLanguageService);
    const shared = TestBed.inject(LanguageService);
    expect(language.language()).toBe('en');
    expect(language.direction()).toBe('ltr');

    shared.setLanguage('ar');
    expect(language.language()).toBe('ar');
    expect(language.direction()).toBe('rtl');
    expect(localStorage.getItem(storageKey)).toBe('ar');

    shared.setLanguage('en');
    expect(language.language()).toBe('en');
    expect(language.direction()).toBe('ltr');
  });

  it('restores the saved language after navigation or reload', () => {
    localStorage.setItem(storageKey, 'ar');
    expect(TestBed.inject(RentalLanguageService).language()).toBe('ar');
  });

  it('translates text and fills dynamic values in Arabic mode', () => {
    const pipe = TestBed.runInInjectionContext(() => new RentalTranslatePipe());
    TestBed.inject(LanguageService).setLanguage('ar');

    expect(pipe.transform('Total item stock: {stock}', { stock: 12 })).toBe('إجمالي مخزون القطع: 12');
  });
});
