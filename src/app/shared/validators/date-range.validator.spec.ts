import { FormControl, FormGroup } from '@angular/forms';
import { dateRangeValidator, today } from './date-range.validator';

describe('dateRangeValidator', () => {
  const check = (start: string, end: string, allowPast = false) =>
    new FormGroup(
      { start: new FormControl(start), end: new FormControl(end) },
      { validators: dateRangeValidator('start', 'end', allowPast) },
    ).errors;

  it('accepts a valid range starting today', () => {
    expect(check(today(), today())).toBeNull();
  });

  it('rejects end before start', () => {
    expect(check('2999-01-02', '2999-01-01')).toEqual({ endBeforeStart: true });
  });

  it('rejects a past start unless allowed', () => {
    expect(check('2000-01-01', '2000-01-01')).toEqual({ startInPast: true });
    expect(check('2000-01-01', '2000-01-01', true)).toBeNull();
  });

  it('ignores empty values (required is checked elsewhere)', () => {
    expect(check('', '')).toBeNull();
  });
});
