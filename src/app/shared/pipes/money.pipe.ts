import { Pipe, PipeTransform, inject } from '@angular/core';
import { CurrencyService } from '@core/i18n/currency.service';
import { LanguageService } from '@core/i18n/language.service';

/** {{ product.price | money }} -> price (stored in JOD) shown in the selected currency. */
@Pipe({ name: 'money', standalone: false, pure: false })
export class MoneyPipe implements PipeTransform {
  private readonly currency = inject(CurrencyService);
  private readonly language = inject(LanguageService);

  transform(amountInJod: number | null | undefined): string {
    if (amountInJod == null) return '';
    const locale = this.language.lang() === 'ar' ? 'ar-JO' : 'en-US';
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: this.currency.currency(),
      maximumFractionDigits: 2,
    }).format(this.currency.convert(amountInJod));
  }
}
