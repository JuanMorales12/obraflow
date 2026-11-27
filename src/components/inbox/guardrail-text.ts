import { budgetItemName, type Dictionary } from "@/lib/i18n";
import { formatConfidence, formatDelta, formatPct } from "@/lib/format";
import { DEMO_BUDGET_ITEMS } from "@/lib/demo-data";
import type { Guardrail, Locale } from "@/lib/types";

const itemById = new Map(DEMO_BUDGET_ITEMS.map((b) => [b.id, b]));

/** Render a guardrail in the active UI language from its structured fields. */
export function guardrailText(g: Guardrail, t: Dictionary, locale: Locale): string {
  const item = g.budgetItemId ? budgetItemName(itemById.get(g.budgetItemId), locale) : undefined;
  switch (g.code) {
    case "low_confidence":
      return t.guardrail.low_confidence({ item, value: g.value !== undefined ? formatConfidence(g.value, locale) : "" });
    case "negative_delta":
      return t.guardrail.negative_delta({ item, value: g.value !== undefined ? formatDelta(g.value, locale) : "" });
    case "out_of_range":
      return t.guardrail.out_of_range({ item, value: g.value !== undefined ? formatPct(g.value, locale) : "" });
    case "unknown_budget_item":
      // The dropped ID only exists in the server message.
      return g.message;
    case "no_explicit_percentage":
      return t.guardrail.no_explicit_percentage({ item });
    case "missing_evidence":
      return t.guardrail.missing_evidence({ item });
    case "material_shortage":
      return t.guardrail.material_shortage({ item });
    case "unmapped_scope":
      return t.guardrail.unmapped_scope();
    case "no_progress_detected":
      return t.guardrail.no_progress_detected();
    case "simulated_transcript":
      return t.guardrail.simulated_transcript();
    case "provider_fallback":
      return t.guardrail.provider_fallback();
  }
}

/** One-line summary for the action bar, or null when nothing needs review. */
export function reviewSummary(guardrails: Guardrail[], t: Dictionary, locale: Locale): string | null {
  const review = guardrails.filter((g) => g.severity === "review");
  if (review.length === 0) return null;
  const overall = review.find((g) => g.code === "low_confidence" && !g.budgetItemId);
  if (overall?.value !== undefined) return t.review.confidenceBelow(formatConfidence(overall.value, locale));
  const negative = review.find((g) => g.code === "negative_delta");
  if (negative?.budgetItemId && negative.value !== undefined) {
    return t.review.negative(budgetItemName(itemById.get(negative.budgetItemId), locale), formatDelta(negative.value, locale));
  }
  return `${t.guardrailShort[review[0].code]} — ${t.review.mandatory.toLowerCase()}`;
}
