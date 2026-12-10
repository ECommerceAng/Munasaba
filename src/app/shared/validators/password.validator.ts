import { AbstractControl, ValidationErrors } from '@angular/forms';

export interface PasswordRule {
  key: 'length' | 'upper' | 'lower' | 'number' | 'symbol';
  label: string;
  test: (v: string) => boolean;
}

export const PASSWORD_RULES: PasswordRule[] = [
  { key: 'length', label: 'At least 8 characters', test: (v) => v.length >= 8 },
  { key: 'upper', label: 'An uppercase letter (A-Z)', test: (v) => /[A-Z]/.test(v) },
  { key: 'lower', label: 'A lowercase letter (a-z)', test: (v) => /[a-z]/.test(v) },
  { key: 'number', label: 'A number (0-9)', test: (v) => /\d/.test(v) },
  { key: 'symbol', label: 'A symbol (!@#$…)', test: (v) => /[^A-Za-z0-9]/.test(v) },
];

/** 0 (empty) … 5 (all rules passed) */
export function passwordScore(value: string): number {
  return value ? PASSWORD_RULES.filter((r) => r.test(value)).length : 0;
}

/** { weakPassword: true } until every rule passes. */
export function strongPasswordValidator(control: AbstractControl): ValidationErrors | null {
  const value = control.value ?? '';
  if (!value) return null; // use Validators.required
  return passwordScore(value) === PASSWORD_RULES.length ? null : { weakPassword: true };
}
