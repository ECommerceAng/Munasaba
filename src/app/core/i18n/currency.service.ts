import { Injectable, signal } from '@angular/core';

export type Currency = 'JOD' | 'USD' | 'EUR';

/** All prices in the API are stored in JOD. These rates convert from JOD. */
export const RATES_FROM_JOD: Record<Currency, number> = {
  JOD: 1,
  USD: 1.41,
  EUR: 1.3,
};

@Injectable({ providedIn: 'root' })
export class CurrencyService {
  readonly currencies = Object.keys(RATES_FROM_JOD) as Currency[];
  readonly currency = signal<Currency>('JOD');

  constructor() {
    const saved = localStorage.getItem('currency') as Currency | null;
    if (saved && saved in RATES_FROM_JOD) this.currency.set(saved);
  }

  apply(currency: Currency): void {
    if (!(currency in RATES_FROM_JOD)) return;
    this.currency.set(currency);
    localStorage.setItem('currency', currency);
  }

  /** Converts an amount in JOD to the selected currency. */
  convert(amountInJod: number): number {
    return amountInJod * RATES_FROM_JOD[this.currency()];
  }
  /** Price filters are entered in the displayed currency and compared in stored JOD. */
  toJod(amount: number): number {
    return amount / RATES_FROM_JOD[this.currency()];
  }
  format(amountInJod: number, locale = 'en-US'): string {
    return new Intl.NumberFormat(locale, {
      style: 'currency', currency: this.currency(), maximumFractionDigits: 2,
    }).format(this.convert(amountInJod));
  }
}
