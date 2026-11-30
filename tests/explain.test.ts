import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { explainAtRiskWeeks, generateExplanation } from "../lib/explain";
import { buildForecast } from "../lib/forecast";
import type { AtRiskWeek, CategorizedTransaction, Explanation } from "../lib/types";

interface Bundle {
  meta: { starting_balance: number; threshold_dollars: number; today: string; business_name: string };
  transactions: CategorizedTransaction[];
  forecast: { at_risk_weeks: AtRiskWeek[] };
  explanations: Explanation[];
}

const SCENARIOS = ["agency", "retail", "tax-crisis"] as const;
function load(id: string): Bundle {
  return JSON.parse(
    readFileSync(path.resolve(__dirname, "../data/scenarios", `${id}.json`), "utf8")
  ) as Bundle;
}

describe("explainAtRiskWeeks", () => {
  it.each(SCENARIOS)(
    "%s: reproduces the committed explanations at the default threshold",
    (id) => {
      const b = load(id);
      const live = explainAtRiskWeeks(b.forecast.at_risk_weeks, b.meta.threshold_dollars, b.transactions);
      expect([...live.values()]).toEqual(b.explanations);
    }
  );

  it.each(SCENARIOS)(
    "%s: explains every flagged week after the threshold moves, with the new figures",
    (id) => {
      const b = load(id);
      const threshold = b.meta.threshold_dollars + 10_000;
      const forecast = buildForecast({
        transactions: b.transactions,
        starting_balance: b.meta.starting_balance,
        threshold_dollars: threshold,
        today: b.meta.today,
        business_name: b.meta.business_name,
      });
      expect(forecast.at_risk_weeks.length).toBeGreaterThan(0);
      const live = explainAtRiskWeeks(forecast.at_risk_weeks, threshold, b.transactions);
      expect(live.size).toBe(forecast.at_risk_weeks.length);
      for (const w of forecast.at_risk_weeks) {
        const text = live.get(w.week_index)!.explanation;
        expect(text).toContain(`below your $${threshold.toLocaleString("en-US")} floor`);
        expect(text).toContain(`$${Math.round(w.shortfall).toLocaleString("en-US")} below`);
      }
    }
  );

  it("withholds an explanation that names a vendor not in the data", () => {
    const week: AtRiskWeek = {
      week_index: 4,
      week_start: "2026-05-18",
      week_end: "2026-05-24",
      projected_balance: 1_000,
      shortfall: 4_000,
      drivers: [
        { transaction_id: "t1", description: "ACME LOGISTICS FREIGHT", amount: -3_000, category: "vendor_payment" },
      ],
    };
    const transactions = [{ id: "t1", description: "WESTLAKE PROPERTIES RENT" }];
    expect(generateExplanation(week, 5_000).explanation).toContain("ACME LOGISTICS FREIGHT");
    expect(explainAtRiskWeeks([week], 5_000, transactions).has(4)).toBe(false);
  });
});
