import { validateBudgetPlan } from './budget-planner';

describe('validateBudgetPlan', () => {
  it('scales the plan to the budget and keeps only known categories', () => {
    const { plan, tips } = validateBudgetPlan(
      { plan: { venue: 1000, catering: 1000, hacked: 999 }, tips: ['Rent chairs', 5, ''] },
      5000,
    );
    expect(plan['venue']).toBe(2500);
    expect(plan['catering']).toBe(2500);
    expect(plan['hacked']).toBeUndefined();
    expect(Object.values(plan).reduce((a, b) => a + b, 0)).toBe(5000);
    expect(tips).toEqual(['Rent chairs']);
  });

  it('puts the rounding difference in the reserve so the total is exact', () => {
    const { plan } = validateBudgetPlan({ plan: { venue: 1, catering: 1, decor: 1 } }, 1000);
    expect(Object.values(plan).reduce((a, b) => a + b, 0)).toBe(1000);
  });

  it('rejects negative, non-numeric or empty plans', () => {
    expect(() => validateBudgetPlan({ plan: { venue: -5 } }, 1000)).toThrow();
    expect(() => validateBudgetPlan({ plan: { venue: 'lots' } }, 1000)).toThrow();
    expect(() => validateBudgetPlan({ plan: {} }, 1000)).toThrow();
    expect(() => validateBudgetPlan('nonsense', 1000)).toThrow();
  });
});
