import { AbstractControl, ValidationErrors } from '@angular/forms';

/**
 * Jordanian mobile numbers (Zain 079, Orange 077, Umniah 078).
 * Accepts: 0791234567, 791234567, +962791234567, 00962791234567, 962 79 123 4567
 * Returns the number as +9627XXXXXXXX, or null if it's not valid.
 */
export function normalizeJoMobile(value: string | null | undefined): string | null {
  if (!value) return null;
  let digits = value.replace(/[\s\-()]/g, '');
  if (digits.startsWith('+')) digits = digits.slice(1);
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('962')) digits = digits.slice(3);
  if (digits.startsWith('0')) digits = digits.slice(1);
  return /^7[789]\d{7}$/.test(digits) ? `+962${digits}` : null;
}

/** Form validator: { joMobile: true } when the number is not a valid Jordanian mobile. */
export function joMobileValidator(control: AbstractControl): ValidationErrors | null {
  if (!control.value) return null; // use Validators.required for required fields
  return normalizeJoMobile(control.value) ? null : { joMobile: true };
}
