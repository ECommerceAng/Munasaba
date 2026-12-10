import { TestBed } from '@angular/core/testing';

import { RentalLanguageService } from './rental-language.service';
import { RentalTranslatePipe } from './rental-translate.pipe';

describe('Rental language toggle', () => {
  const storageKey = 'eventora-language';

  beforeEach(() => {
    localStorage.removeItem(storageKey);
    localStorage.removeItem('lang');
    TestBed.configureTestingModule({ providers: [RentalLanguageService] });
  });

  afterEach(() => {localStorage.removeItem(storageKey); localStorage.removeItem('lang');});

  it('starts in English and switches layout direction to Arabic', () => {
    const language = TestBed.inject(RentalLanguageService);
    expect(language.language()).toBe('en');
    expect(language.direction()).toBe('ltr');

    language.toggle();
    expect(language.language()).toBe('ar');
    expect(language.direction()).toBe('rtl');
    expect(localStorage.getItem(storageKey)).toBe('ar');
  });

  it('restores the saved language after navigation or reload', () => {
    localStorage.setItem(storageKey, 'ar');
    expect(TestBed.inject(RentalLanguageService).language()).toBe('ar');
  });

  it('translates text and fills dynamic values in Arabic mode', () => {
    const language = TestBed.inject(RentalLanguageService);
    const pipe = TestBed.runInInjectionContext(() => new RentalTranslatePipe());
    language.toggle();

    expect(pipe.transform('Total item stock: {stock}', { stock: 12 })).toBe('إجمالي مخزون القطع: 12');
  });
});
