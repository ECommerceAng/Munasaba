import { inject, Pipe, PipeTransform } from '@angular/core';
import { LanguageService } from '../../core/i18n/language.service';

@Pipe({ name: 'translate', standalone: false, pure: false })
export class TranslatePipe implements PipeTransform {
  private language = inject(LanguageService);
  transform(value: unknown): string { return this.language.translate(value); }
}

// Alias used by the team's keyed translations; both pipes share one language service.
@Pipe({ name: 't', standalone: false, pure: false })
export class KeyTranslatePipe implements PipeTransform {
  private language = inject(LanguageService);
  transform(value: unknown): string { return this.language.translate(value); }
}
