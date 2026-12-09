import { EventItem } from './event.model';

/** Budget categories from the brief: venue, equipment, food, decor, photography, services, plus a reserve. */
export const BUDGET_CATEGORIES = [
  'venue',
  'equipment',
  'catering',
  'decor',
  'photography',
  'services',
  'reserve',
] as const;

export interface BudgetPlanResult {
  plan: Record<string, number>;
  tips: string[];
}

export const BUDGET_PROMPT_VERSION = '1.0';

export const BUDGET_SYSTEM_PROMPT = `You are an event budget planner in Jordan. Prices are in JOD.
Split the customer's total budget across these categories: ${BUDGET_CATEGORIES.join(', ')}.
Use whole numbers. The categories must add up to the total budget exactly.
Put 0 for a category the event does not need. Keep 5-10% as reserve.
Give 2 to 4 short tips: cheaper alternatives, renting instead of buying, or a warning if the budget is too low for the guest count.
JSON shape: {"plan": {"venue": number, ...}, "tips": ["..."]}`;

export function budgetUserPrompt(e: EventItem): string {
  const needs = e.requirements.map((r) => `${r.name} x${r.quantity}`).join(', ') || 'none listed';
  return [
    `Event type: ${e.eventType}`,
    `Guests: ${e.guestsCount}`,
    `City: ${e.location.city}`,
    `Dates: ${e.startDate} to ${e.endDate}`,
    `Total budget: ${e.budget} JOD`,
    `Requirements: ${needs}`,
  ].join('\n');
}

/**
 * AI output is untrusted: keep only known categories with whole, non-negative numbers,
 * and scale the plan so it adds up to the budget exactly (the model is not always precise).
 */
export function validateBudgetPlan(raw: unknown, budget: number): BudgetPlanResult {
  const data = (raw ?? {}) as { plan?: Record<string, unknown>; tips?: unknown };
  const plan: Record<string, number> = {};
  for (const key of BUDGET_CATEGORIES) {
    const value = Number(data.plan?.[key] ?? 0);
    if (!Number.isFinite(value) || value < 0) throw new Error(`Invalid amount for ${key}.`);
    plan[key] = value;
  }
  const total = Object.values(plan).reduce((a, b) => a + b, 0);
  if (total <= 0) throw new Error('The AI returned an empty plan.');

  // Scale to the budget, round, and give the rounding difference to the reserve.
  for (const key of BUDGET_CATEGORIES) plan[key] = Math.round((plan[key] / total) * budget);
  plan['reserve'] += budget - Object.values(plan).reduce((a, b) => a + b, 0);

  const tips = Array.isArray(data.tips)
    ? data.tips.filter((t): t is string => typeof t === 'string' && t.trim() !== '').slice(0, 4)
    : [];
  return { plan, tips };
}
