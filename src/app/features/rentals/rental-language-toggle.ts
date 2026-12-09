import { Component, inject } from '@angular/core';

import { RentalLanguageService } from './rental-language.service';

@Component({
  selector: 'app-rental-language-toggle',
  standalone: true,
  template: `<button class="language-toggle" type="button" (click)="language.toggle()" [attr.aria-label]="language.language() === 'en' ? 'Switch to Arabic' : 'التبديل إلى الإنجليزية'">{{ language.language() === 'en' ? 'العربية' : 'English' }}</button>`,
  styles: [`
    .language-toggle {
      min-height: 40px;
      padding: 6px 12px;
      border: 1px solid #829588;
      border-radius: 7px;
      background: transparent;
      color: inherit;
      font: inherit;
      cursor: pointer;
    }
  `],
})
export class RentalLanguageToggle {
  protected readonly language = inject(RentalLanguageService);
}
