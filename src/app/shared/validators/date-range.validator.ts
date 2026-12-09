import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

/** Today as yyyy-mm-dd in local time (the format <input type="date"> uses). */
export function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Form-group validator for two yyyy-mm-dd controls.
 * Errors: `endBeforeStart` when end < start, `startInPast` when start < today (only if allowPast is false).
 */
export function dateRangeValidator(
  startKey: string,
  endKey: string,
  allowPast = false,
): ValidatorFn {
  return (group: AbstractControl): ValidationErrors | null => {
    const start: string = group.get(startKey)?.value;
    const end: string = group.get(endKey)?.value;
    const errors: ValidationErrors = {};
    if (start && !allowPast && start < today()) errors['startInPast'] = true;
    if (start && end && end < start) errors['endBeforeStart'] = true;
    return Object.keys(errors).length ? errors : null;
  };
}
