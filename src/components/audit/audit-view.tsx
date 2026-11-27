"use client";

import { Fragment } from "react";
import { cn } from "@/lib/cn";
import { DEMO_BUDGET_ITEMS } from "@/lib/demo-data";
import { budgetItemName, tx, type Dictionary } from "@/lib/i18n";
import { formatCost, formatDateTime, formatMs, formatNumber, formatPct, formatSeconds } from "@/lib/format";
import type { AuditEntry, Locale } from "@/lib/types";
import { useI18n } from "@/components/providers/i18n-provider";
import { useDemo } from "@/components/providers/demo-store";
import { Delta, Dot, PageHeader, Th } from "@/components/ui/primitives";

const itemById = new Map(DEMO_BUDGET_ITEMS.map((b) => [b.id, b]));

interface BenchmarkRow {
  key: "deepseek" | "gemini" | "qwen" | "claude";
  model: string;
  priceIn: number;
  priceOut: number;
  audioHour: boolean;
  p95Sec: number;
  f1: number;
  guardrailCatch: number;
  usdPerNote: number;
  inUse?: boolean;
}

/** Illustrative figures (see caption) — replace with `npm run eval` output from live keys. */
const BENCHMARK: BenchmarkRow[] = [
  {
    key: "deepseek",
    model: "Groq Whisper v3 Turbo + DeepSeek V4.1 Flash",
    priceIn: 0.1,
    priceOut: 0.4,
    audioHour: true,
    p95Sec: 3.4,
    f1: 0.93,
    guardrailCatch: 0.92,
    usdPerNote: 0.0048,
    inUse: true,
  },
  { key: "gemini", model: "Gemini 2.5 Flash-Lite", priceIn: 0.1, priceOut: 0.4, audioHour: false, p95Sec: 2.9, f1: 0.91, guardrailCatch: 0.89, usdPerNote: 0.006 },
  { key: "qwen", model: "Qwen 3.8 Flash", priceIn: 0.12, priceOut: 0.5, audioHour: false, p95Sec: 4.1, f1: 0.9, guardrailCatch: 0.88, usdPerNote: 0.0071 },
  { key: "claude", model: "Claude Sonnet", priceIn: 3, priceOut: 15, audioHour: false, p95Sec: 5.8, f1: 0.95, guardrailCatch: 0.96, usdPerNote: 0.042 },
];

function WithCode({ text }: { text: string }) {
  const parts = text.split("`");
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <code key={i} className="rounded-[3px] bg-subtle px-1 font-mono text-[11px] text-secondary">
            {part}
          </code>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </>
  );
}

function ChangeCell({ entry, t, locale }: { entry: AuditEntry; t: Dictionary; locale: Locale }) {
  if (entry.changes.length === 0) {
    return entry.detail ? <span className="text-muted">{tx(entry.detail, locale)}</span> : <span className="text-aux">—</span>;
  }
  return (
    <div className="space-y-0.5">
      {entry.changes.map((c) => {
        const name = budgetItemName(itemById.get(c.budgetItemId), locale);
        const rejected = entry.action === "reject";
        return (
          <div key={c.budgetItemId} className="whitespace-nowrap">
            <span className="text-secondary">{name}</span>{" "}
            {rejected ? (
              <span className="tabular-nums text-muted">
                {formatPct(c.fromPct, locale)} · {t.audit.notApplied(formatPct(c.proposedPct ?? c.toPct, locale))}
              </span>
            ) : (
              <>
                <span className="tabular-nums text-ink">
                  {formatPct(c.fromPct, locale)} → {formatPct(c.toPct, locale)}
                </span>{" "}
                <Delta value={c.toPct - c.fromPct} locale={locale} />
                {c.proposedPct !== null && c.proposedPct !== c.toPct ? (
                  <span className="tabular-nums text-aux"> · {t.audit.proposedWas(formatPct(c.proposedPct, locale))}</span>
                ) : null}
              </>
            )}
          </div>
        );
      })}
      {entry.detail ? <div className="text-muted">{tx(entry.detail, locale)}</div> : null}
    </div>
  );
}

function actionTone(action: AuditEntry["action"]): "ok" | "flag" | "muted" | null {
  if (action === "approve" || action === "edit") return "ok";
  if (action === "reject") return "flag";
  return null;
}

/** Immutable activity log + illustrative model benchmark. */
export function AuditView() {
  const { t, locale } = useI18n();
  const { state } = useDemo();

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader title={t.audit.title} subtitle={t.audit.subtitle} />
      <div className="pane-scroll min-h-0 flex-1 overflow-y-auto px-6 pb-12 pt-5">
        <section aria-labelledby="audit-activity">
          <div className="mb-1 flex items-baseline gap-2">
            <h2 id="audit-activity" className="text-[13px] font-medium text-ink">
              {t.audit.activity}
            </h2>
            <span className="text-[12px] tabular-nums text-aux">{t.audit.events(state.audit.length)}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1040px] border-collapse text-[12px]">
              <thead>
                <tr>
                  <Th>{t.audit.cols.time}</Th>
                  <Th>{t.audit.cols.id}</Th>
                  <Th>{t.audit.cols.actor}</Th>
                  <Th>{t.audit.cols.action}</Th>
                  <Th>{t.audit.cols.target}</Th>
                  <Th>{t.audit.cols.change}</Th>
                  <Th>{t.audit.cols.model}</Th>
                  <Th align="right">{t.audit.cols.latency}</Th>
                  <Th align="right">{t.audit.cols.cost}</Th>
                </tr>
              </thead>
              <tbody>
                {state.audit.map((entry) => {
                  const tone = actionTone(entry.action);
                  return (
                    <tr key={entry.id} className="border-b border-subtle align-top transition-colors hover:bg-hover">
                      <td className="whitespace-nowrap py-2 pr-3 tabular-nums text-muted">
                        <time dateTime={entry.at}>{formatDateTime(entry.at, locale)}</time>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 font-mono text-[11px] text-aux">{entry.id}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-ink">{entry.actor === "System" ? t.audit.system : entry.actor}</td>
                      <td className="whitespace-nowrap px-3 py-2">
                        <span className="inline-flex items-center gap-1.5 text-ink">
                          {tone ? <Dot tone={tone} /> : null}
                          {t.audit.actions[entry.action]}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 font-mono text-[11px] text-secondary">{entry.targetId}</td>
                      <td className="px-3 py-2">
                        <ChangeCell entry={entry} t={t} locale={locale} />
                      </td>
                      <td className="max-w-[220px] truncate px-3 py-2 font-mono text-[11px] text-muted" title={entry.model ?? undefined}>
                        {entry.model ?? "—"}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums text-muted">
                        {entry.latencyMs !== null ? formatMs(entry.latencyMs, locale) : "—"}
                      </td>
                      <td className="whitespace-nowrap py-2 pl-3 text-right tabular-nums text-muted">
                        {entry.costUsd !== null ? formatCost(entry.costUsd, locale) : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section aria-labelledby="audit-benchmark" className="mt-10">
          <h2 id="audit-benchmark" className="text-[13px] font-medium text-ink">
            {t.audit.benchmark}
          </h2>
          <p className="mt-0.5 max-w-[860px] text-[12px] text-muted">
            <WithCode text={t.audit.benchmarkCaption} />
          </p>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[980px] border-collapse text-[12px]">
              <thead>
                <tr>
                  <Th>{t.audit.benchCols.model}</Th>
                  <Th align="right">{t.audit.benchCols.price}</Th>
                  <Th align="right">{t.audit.benchCols.latency}</Th>
                  <Th align="right">{t.audit.benchCols.f1}</Th>
                  <Th align="right">{t.audit.benchCols.guardrails}</Th>
                  <Th align="right">{t.audit.benchCols.perNote}</Th>
                  <Th>{t.audit.benchCols.notes}</Th>
                </tr>
              </thead>
              <tbody>
                {BENCHMARK.map((row) => (
                  <tr key={row.key} className={cn("h-11 border-b border-subtle", row.inUse && "bg-hover")}>
                    <td className="pr-3 text-[13px] text-ink">
                      {row.model}
                      {row.inUse ? <span className="ml-2 text-[11px] text-muted">{t.audit.inUse}</span> : null}
                    </td>
                    <td className="whitespace-nowrap px-3 text-right tabular-nums text-secondary">
                      USD {formatNumber(row.priceIn, locale, 2, 2)} / {formatNumber(row.priceOut, locale, 2, 2)}{" "}
                      <span className="text-aux">{t.audit.perMillion}</span>
                      {row.audioHour ? <div className="text-[11px] text-aux">{t.audit.perAudioHour}</div> : null}
                    </td>
                    <td className="px-3 text-right tabular-nums text-secondary">{formatSeconds(row.p95Sec, locale)}</td>
                    <td className="px-3 text-right tabular-nums text-ink">{formatNumber(row.f1, locale, 2, 2)}</td>
                    <td className="px-3 text-right tabular-nums text-secondary">{formatPct(row.guardrailCatch * 100, locale)}</td>
                    <td className="px-3 text-right tabular-nums text-ink">{formatCost(row.usdPerNote, locale)}</td>
                    <td className="max-w-[320px] pl-3 text-[12px] text-muted">{t.audit.benchNotes[row.key]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-[12px] tabular-nums text-muted">{t.audit.targets}</p>
        </section>
      </div>
    </div>
  );
}
