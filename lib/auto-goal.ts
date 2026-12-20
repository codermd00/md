import type { CampaignType } from "./results";

/**
 * Budget and target of a campaign for the client's period.
 *  - budget: typed value wins; otherwise the automatic one saved by the sync (campaign budget in Meta minus what was spent before this period).
 *  - target: typed value wins; otherwise budget ÷ the client's cost limit for this result type (reach: cost per 1,000).
 * The target is worked out on every read, so a change of budget or cost limit moves it at once.
 */
export function resolveGoal(
  goal: { budget?: number | string | null; target?: number | string | null } | null | undefined,
  autoBudget: number | string | null | undefined,
  type: CampaignType | string,
  costLimit: number | string | null | undefined,
): { budget: number | null; target: number | null; autoBudget: boolean; autoTarget: boolean } {
  const num = (v: any): number | null => (v === null || v === undefined || v === "" || !isFinite(Number(v)) ? null : Number(v));
  const mb = num(goal?.budget), mt = num(goal?.target), ab = num(autoBudget);
  const budget = mb !== null ? mb : ab;
  const limit = num(costLimit);
  let target = mt;
  let autoTarget = false;
  if (target === null && budget !== null && budget > 0 && limit !== null && limit > 0 && type !== "other") {
    target = Math.round(type === "reach" ? (budget / limit) * 1000 : budget / limit);
    autoTarget = true;
  }
  return { budget, target, autoBudget: mb === null && ab !== null, autoTarget };
}

/**
 * Automatic budget for the current period.
 *  - lifetime budget: budget now − what was spent before the period (lifetime spend − spend inside the period)
 *  - daily budget: daily budget × days from the campaign's first day in the period to the period end
 */
export function autoBudgetOf(i: {
  lifetimeBudget: number | null; dailyBudget: number | null;
  lifetimeSpend: number | null; periodSpend: number; days: number;
}): number | null {
  if (i.lifetimeBudget && i.lifetimeBudget > 0 && i.lifetimeSpend !== null)
    return Math.max(0, Math.round((i.lifetimeBudget - Math.max(0, i.lifetimeSpend - i.periodSpend)) * 100) / 100);
  if (i.dailyBudget && i.dailyBudget > 0 && i.days > 0) return Math.round(i.dailyBudget * i.days * 100) / 100;
  return null;
}
