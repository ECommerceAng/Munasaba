import { AbstractControl, ValidationErrors } from '@angular/forms';

/** Temporary / throw-away email services that we don't accept. Add more if you find them. */
const DISPOSABLE_DOMAINS = [
  'mailinator.com', 'yopmail.com', 'tempmail.com', 'temp-mail.org', 'guerrillamail.com',
  'guerrillamail.net', 'sharklasers.com', '10minutemail.com', '10minutemail.net', 'trashmail.com',
  'getnada.com', 'dispostable.com', 'maildrop.cc', 'mintemail.com', 'throwawaymail.com',
  'fakeinbox.com', 'mohmal.com', 'emailondeck.com', 'tempail.com', 'mailnesia.com',
  'moakt.com', 'spamgourmet.com', 'tempr.email', 'burnermail.io', 'example.com', 'test.com',
];

/** name@domain.tld with a real-looking domain (letters/numbers/dots/hyphens, TLD of 2+ letters). */
const EMAIL_PATTERN = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)*\.[a-zA-Z]{2,}$/;

/**
 * Stricter than Validators.email:
 *  { emailFormat: true }  -> not a proper address (e.g. "ali@gmail")
 *  { disposableEmail: true } -> temporary email service
 * The real proof is the Firebase confirmation link sent after registering.
 */
export function realEmailValidator(control: AbstractControl): ValidationErrors | null {
  const value = (control.value ?? '').trim().toLowerCase();
  if (!value) return null; // use Validators.required for required fields
  if (!EMAIL_PATTERN.test(value)) return { emailFormat: true };
  const domain = value.split('@')[1];
  if (DISPOSABLE_DOMAINS.some((d) => domain === d || domain.endsWith('.' + d))) {
    return { disposableEmail: true };
  }
  return null;
}
