import { dictionaries, budgetItemName } from "../i18n";
import { formatConfidence, formatDelta, formatPct } from "../format";
import type { AlertType, Guardrail, GuardrailCode, Locale, PipelineBudgetItem } from "../types";
import { CONFIDENCE_THRESHOLD } from "./schema";

/**
 * Deterministic guardrails applied after every extraction (live or local) and
 * recomputed in the browser against the latest approved percentages.
 */

export interface GuardrailChangeInput {
  budgetItemId: string;
  previousPct: number;
  proposedPct: number;
  reportedPct: number | null;
  confidence: number;
  /** Human-edited values are explicit by definition and skip model-confidence checks. */
  humanEdited?: boolean;
}

export interface GuardrailInput {
  changes: GuardrailChangeInput[];
  alerts: { type: AlertType; budgetItemId: string | null }[];
  confidence: number;
  locale: Locale;
  budgetItems: Pick<PipelineBudgetItem, "id" | "nameEn" | "nameEs">[];
}

export function guardrailMessage(
  code: GuardrailCode,
  locale: Locale,
  params: { item?: string; value?: string },
): string {
  return dictionaries[locale].guardrail[code](params);
}

export function evaluateGuardrails(input: GuardrailInput): Guardrail[] {
  const { locale } = input;
  const byId = new Map(input.budgetItems.map((b) => [b.id, b]));
  const name = (id: string) => budgetItemName(byId.get(id), locale);
  const out: Guardrail[] = [];

  if (input.changes.length === 0 && input.alerts.length === 0) {
    out.push({
      code: "no_progress_detected",
      severity: "review",
      message: guardrailMessage("no_progress_detected", locale, {}),
    });
  }

  if (input.confidence < CONFIDENCE_THRESHOLD) {
    const value = formatConfidence(input.confidence, locale);
    out.push({
      code: "low_confidence",
      severity: "review",
      message: guardrailMessage("low_confidence", locale, { value }),
      value: input.confidence,
    });
  }

  for (const change of input.changes) {
    const item = name(change.budgetItemId);

    if (change.reportedPct !== null && (change.reportedPct < 0 || change.reportedPct > 100)) {
      out.push({
        code: "out_of_range",
        severity: "review",
        message: guardrailMessage("out_of_range", locale, {
          item,
          value: formatPct(change.reportedPct, locale),
        }),
        budgetItemId: change.budgetItemId,
        value: change.reportedPct,
      });
    }

    if (change.reportedPct === null && !change.humanEdited) {
      out.push({
        code: "no_explicit_percentage",
        severity: "review",
        message: guardrailMessage("no_explicit_percentage", locale, { item }),
        budgetItemId: change.budgetItemId,
      });
    }

    const overallAlreadyFlagged = input.changes.length === 1 && input.confidence < CONFIDENCE_THRESHOLD;
    if (!change.humanEdited && !overallAlreadyFlagged && change.confidence < CONFIDENCE_THRESHOLD) {
      out.push({
        code: "low_confidence",
        severity: "review",
        message: guardrailMessage("low_confidence", locale, {
          item,
          value: formatConfidence(change.confidence, locale),
        }),
        budgetItemId: change.budgetItemId,
        value: change.confidence,
      });
    }

    const delta = change.proposedPct - change.previousPct;
    if (delta < 0) {
      out.push({
        code: "negative_delta",
        severity: "review",
        message: guardrailMessage("negative_delta", locale, {
          item,
          value: formatDelta(delta, locale),
        }),
        budgetItemId: change.budgetItemId,
        value: delta,
      });
    }
  }

  const shortageKeys = new Set<string>();
  for (const alert of input.alerts) {
    if (alert.type !== "material_shortage") continue;
    const key = alert.budgetItemId ?? "";
    if (shortageKeys.has(key)) continue;
    shortageKeys.add(key);
    out.push({
      code: "material_shortage",
      severity: "info",
      message: guardrailMessage("material_shortage", locale, {
        item: alert.budgetItemId ? name(alert.budgetItemId) : undefined,
      }),
      ...(alert.budgetItemId ? { budgetItemId: alert.budgetItemId } : {}),
    });
  }

  return out;
}

export function requiresMandatoryReview(guardrails: Guardrail[]): boolean {
  return guardrails.some((g) => g.severity === "review");
}

/** Whitespace/quote/case-insensitive containment check for evidence quotes. */
export function quoteAppearsIn(quote: string, transcript: string): boolean {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/[“”«»"]/g, '"')
      .replace(/[‘’]/g, "'")
      .replace(/\s+/g, " ")
      .replace(/[.,;:!?…]+$/g, "")
      .trim();
  const q = norm(quote);
  if (q.length === 0) return false;
  return norm(transcript).includes(q);
}
