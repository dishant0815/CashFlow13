// lib/explain.ts
//
// Template explanations for at-risk weeks.
//
// Every vendor name in an explanation is copied from the week's driver
// transactions, never written freely, and every explanation must pass the
// citation guardrail (lib/guardrail.ts) before it is shown.
//
// Used in two places:
//   • scripts/seed-scenarios.ts — writes explanations into the committed
//     scenario bundles (checked in CI by `npm run verify:citations`).
//   • components/Dashboard.tsx — regenerates explanations in the browser
//     from the live forecast, so moving the threshold slider never shows a
//     stale shortfall figure and newly flagged weeks get an explanation too.
//
// Pure TypeScript, no runtime dependencies beyond the guardrail.

import { checkCitations } from "./guardrail";
import type { AtRiskWeek, Category, Explanation, Transaction } from "./types";

export const ACTION_BY_CATEGORY: Record<Category, string> = {
  payroll: "consider asking a top customer to settle a few days earlier so cash lands before payday, or move payroll to the day after the largest retainer hits",
  tax: "carve the federal tax payment into a separate sub-account at the start of each quarter so it isn't competing with operating cash",
  rent_or_mortgage: "ask the landlord to shift the due date to mid-month so it lands after retainers clear, or stagger by paying half on the 1st and half on the 15th",
  utilities: "switch utilities to autopay on the 20th so they don't compete with first-of-month rent and payroll",
  subscriptions: "audit the recurring SaaS bills landing this week — many can be paused, downgraded, or shifted to annual billing",
  loan_payment: "talk to the lender about a one-month deferral, or refinance to a longer term to reduce monthly cash drag",
  vendor_payment: "renegotiate to net-30 with the vendor driving the dip, or split the invoice into two smaller payments",
  customer_payment: "this should be inflow — check why a customer payment landed as outflow",
  income: "this should be inflow — check why income landed as outflow",
  transfer: "this looks like a self-transfer; if you don't want it counted, mark it as transfer in settings",
  other: "review this week's outflows in detail — the biggest items are listed below",
};

function fmtWholeUSD(n: number): string {
  return "$" + Math.abs(Math.round(n)).toLocaleString("en-US");
}

/** Builds the template explanation for one at-risk week. */
export function generateExplanation(week: AtRiskWeek, threshold: number): Explanation {
  const driverList = week.drivers
    .slice(0, 3)
    .map((d) => `${d.description} (~${fmtWholeUSD(d.amount)})`)
    .join(", ");
  const primary = week.drivers[0];
  const action = ACTION_BY_CATEGORY[primary?.category ?? "other"];
  const weekDate = new Date(week.week_start + "T12:00:00Z").toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
  const explanation =
    `By the week of ${weekDate}, your projected balance falls to about ${fmtWholeUSD(week.projected_balance)} — about ${fmtWholeUSD(week.shortfall)} below your ${fmtWholeUSD(threshold)} floor. ` +
    `The biggest hits this week are ${driverList}. ` +
    `One concrete lever: ${action}.`;
  return {
    week_index: week.week_index,
    explanation,
    cited_transaction_ids: week.drivers.map((d) => d.transaction_id),
  };
}

/**
 * Explains every at-risk week at the given threshold. Any explanation that
 * fails the citation guardrail is withheld (left out of the map) rather than
 * shown, so the UI can fall back to the raw driver list.
 */
export function explainAtRiskWeeks(
  weeks: AtRiskWeek[],
  threshold: number,
  transactions: Pick<Transaction, "id" | "description">[]
): Map<number, Explanation> {
  const out = new Map<number, Explanation>();
  for (const week of weeks) {
    const e = generateExplanation(week, threshold);
    if (checkCitations([e], transactions).length === 0) out.set(week.week_index, e);
  }
  return out;
}
