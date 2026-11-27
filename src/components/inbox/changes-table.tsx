"use client";

import type { KeyboardEvent } from "react";
import { cn } from "@/lib/cn";
import { budgetItemName, tx } from "@/lib/i18n";
import { DEMO_BUDGET_ITEMS } from "@/lib/demo-data";
import { formatPct, formatUsd } from "@/lib/format";
import type { Guardrail, Submission } from "@/lib/types";
import { useI18n } from "@/components/providers/i18n-provider";
import { parseDraftPct } from "@/components/providers/demo-store";
import { Confidence, Delta, Th } from "@/components/ui/primitives";

const itemById = new Map(DEMO_BUDGET_ITEMS.map((b) => [b.id, b]));
const ROW_LEVEL_CODES = new Set(["negative_delta", "out_of_range", "no_explicit_percentage", "missing_evidence"]);

export interface ChangeRowView {
  changeId: string;
  budgetItemId: string;
  previousPct: number;
  /** Value currently shown/applied (draft, proposal or final). */
  valuePct: number;
  proposedPct: number;
  confidence: number;
  rationale: string;
  quote: string;
}

interface ChangesTableProps {
  submission: Submission;
  rows: ChangeRowView[];
  editable: boolean;
  /** Rejected notes show the proposal but nothing flows into the certificate. */
  rejected?: boolean;
  drafts: Record<string, string> | undefined;
  guardrails: Guardrail[];
  onDraft: (changeId: string, value: string) => void;
  onSubmit: () => void;
  onCancelEdits: () => void;
  onHoverQuote: (quote: string | null) => void;
}

export function ChangesTable({
  submission,
  rows,
  editable,
  rejected = false,
  drafts,
  guardrails,
  onDraft,
  onSubmit,
  onCancelEdits,
  onHoverQuote,
}: ChangesTableProps) {
  const { t, locale } = useI18n();

  if (rows.length === 0) {
    return <p className="py-2 text-[13px] text-aux">{t.detail.noChanges}</p>;
  }

  const totalImpact = rows.reduce((sum, r) => {
    const item = itemById.get(r.budgetItemId);
    return sum + (item ? ((r.valuePct - r.previousPct) / 100) * item.budgetUsd : 0);
  }, 0);

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      event.currentTarget.blur();
      onSubmit();
    } else if (event.key === "Escape") {
      event.preventDefault();
      onCancelEdits();
      event.currentTarget.blur();
    }
  };

  return (
    <table className="w-full border-collapse text-[13px]">
      <thead>
        <tr>
          <Th>{t.table.budgetItem}</Th>
          <Th align="right">{t.table.previous}</Th>
          <Th align="right">{editable || rejected ? t.table.proposed : t.table.final}</Th>
          <Th align="right">{t.table.delta}</Th>
          <Th align="right">{t.table.impact}</Th>
          <Th align="right">{t.table.confidence}</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row, index) => {
          const item = itemById.get(row.budgetItemId);
          const name = budgetItemName(item, locale);
          const delta = row.valuePct - row.previousPct;
          const impact = item ? (delta / 100) * item.budgetUsd : 0;
          const rowFlags = guardrails.filter(
            (g) => g.severity === "review" && g.budgetItemId === row.budgetItemId && ROW_LEVEL_CODES.has(g.code),
          );
          const draftRaw = drafts?.[row.changeId];
          const edited = draftRaw !== undefined && parseDraftPct(draftRaw) !== null && parseDraftPct(draftRaw) !== row.proposedPct;
          return (
            <tr
              key={row.changeId}
              className="border-b border-subtle align-top"
              onMouseEnter={() => onHoverQuote(row.quote)}
              onMouseLeave={() => onHoverQuote(null)}
            >
              <td className="py-2.5 pr-3">
                <div className="text-[13px] text-ink">{name}</div>
                <div className="mt-0.5 line-clamp-2 text-[12px] leading-snug text-muted">{row.rationale}</div>
                {rowFlags.length > 0 ? (
                  <div className="mt-1 text-[11px] text-reject">
                    {rowFlags.map((g) => t.guardrailShort[g.code]).join(" · ")} — {t.review.mandatory.toLowerCase()}
                  </div>
                ) : null}
              </td>
              <td className="px-3 py-2.5 text-right tabular-nums text-muted">{formatPct(row.previousPct, locale)}</td>
              <td className="px-3 py-2 text-right">
                {editable ? (
                  <span className="inline-flex items-center gap-1">
                    <label htmlFor={`pct-${row.changeId}`} className="sr-only">
                      {t.table.proposedInputLabel(name)}
                    </label>
                    <input
                      id={`pct-${row.changeId}`}
                      data-pct-input={index === 0 ? submission.id : undefined}
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      value={draftRaw ?? String(row.proposedPct)}
                      onChange={(e) => onDraft(row.changeId, e.target.value)}
                      onFocus={(e) => e.currentTarget.select()}
                      onBlur={(e) => {
                        const parsed = parseDraftPct(e.currentTarget.value);
                        onDraft(row.changeId, parsed === null ? String(row.proposedPct) : String(parsed));
                      }}
                      onKeyDown={onKeyDown}
                      className={cn(
                        "h-7 w-[56px] rounded-md border bg-white px-1.5 text-right text-[13px] tabular-nums text-ink",
                        edited ? "border-ink" : "border-hairline",
                      )}
                    />
                    <span className="text-[12px] text-muted">%</span>
                  </span>
                ) : (
                  <span className="inline-flex flex-col items-end">
                    <span className="tabular-nums text-ink">{formatPct(row.valuePct, locale)}</span>
                    {row.valuePct !== row.proposedPct ? (
                      <span className="whitespace-nowrap text-[11px] tabular-nums text-aux">
                        {t.table.wasProposed(formatPct(row.proposedPct, locale))}
                      </span>
                    ) : null}
                  </span>
                )}
              </td>
              <td className="px-3 py-2.5 text-right">
                <Delta value={delta} locale={locale} decimals={0} />
              </td>
              <td
                className={cn(
                  "whitespace-nowrap px-3 py-2.5 text-right text-[12px] tabular-nums",
                  rejected ? "text-aux line-through" : impact < 0 ? "text-negative" : "text-secondary",
                )}
              >
                {formatUsd(impact, locale, { signed: true })}
              </td>
              <td className="py-2.5 pl-3 text-right">
                <Confidence value={row.confidence} locale={locale} reviewLabel={t.review.mandatory} showLabel />
              </td>
            </tr>
          );
        })}
      </tbody>
      <tfoot>
        <tr>
          <td colSpan={4} className="pt-2.5 text-[12px] text-muted">
            {rejected ? t.review.notFlowing : t.detail.impactTotal}
          </td>
          <td
            className={cn(
              "whitespace-nowrap px-3 pt-2.5 text-right text-[13px] font-medium tabular-nums",
              rejected ? "text-aux" : totalImpact < 0 ? "text-negative" : "text-ink",
            )}
          >
            {formatUsd(rejected ? 0 : totalImpact, locale, { signed: !rejected })}
          </td>
          <td />
        </tr>
      </tfoot>
    </table>
  );
}

export function buildRows(
  submission: Submission,
  previous: Record<string, number>,
  values: Record<string, number>,
  locale: "en" | "es",
): ChangeRowView[] {
  return submission.changes.map((c) => ({
    changeId: c.id,
    budgetItemId: c.budgetItemId,
    previousPct: previous[c.budgetItemId] ?? 0,
    valuePct: values[c.id] ?? c.proposedPct,
    proposedPct: c.proposedPct,
    confidence: c.confidence,
    rationale: tx(c.rationale, locale),
    quote: tx(c.evidenceQuote, locale),
  }));
}
