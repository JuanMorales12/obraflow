"use client";

import { useEffect, useMemo, useState, type MouseEvent, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { CONFIDENCE_THRESHOLD } from "@/lib/ai/schema";
import { quoteAppearsIn } from "@/lib/ai/guardrails";
import { buildSystemPrompt, buildUserPrompt } from "@/lib/ai/prompt";
import { approxTokens } from "@/lib/ai/pricing";
import { cn } from "@/lib/cn";
import { DEMO_BUDGET_ITEMS } from "@/lib/demo-data";
import { formatConfidence, formatCost, formatDelta, formatDuration, formatMs, formatNumber, formatPct } from "@/lib/format";
import { budgetItemName, tx, type Dictionary } from "@/lib/i18n";
import { toPipelineBudgetItems } from "@/lib/progress";
import { sha256Hex } from "@/lib/sha256";
import { resolveAudio, type Guardrail, type Locale, type Submission } from "@/lib/types";
import { useI18n } from "@/components/providers/i18n-provider";
import { Dot, type DotTone } from "@/components/ui/primitives";
import { guardrailText } from "./guardrail-text";

const STEP_DELAYS_MS = [280, 300, 260, 280] as const;
const STEP_COUNT = STEP_DELAYS_MS.length;

type CheckResult = "pass" | "warn" | "block";
type StepVisual = "pending" | "running" | "done";

interface TraceCheck {
  id: string;
  label: string;
  reason: string;
  result: CheckResult;
}

interface AiTraceProps {
  submission: Submission;
  guardrails: Guardrail[];
  previous: Record<string, number>;
}

const itemById = new Map(DEMO_BUDGET_ITEMS.map((b) => [b.id, b]));

const BLOCK_CODES = new Set([
  "unknown_budget_item",
  "out_of_range",
  "missing_evidence",
  "negative_delta",
]);

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function stripModelPrefix(model: string): string {
  return model.replace(/^(groq|openrouter|google|gemini)\//, "");
}

function extractionModelName(model: string): string {
  const parts = model.split(" + ");
  return parts.length > 1 ? parts[parts.length - 1]! : model;
}

function ingestModelLabel(model: string | null, t: Dictionary): string {
  if (!model || model === "typed-text" || model === "simulated") return t.detail.trace.directIngest;
  const short = stripModelPrefix(model);
  if (model.startsWith("groq/") || short.includes("whisper")) return t.detail.trace.whisperViaGroq(short);
  if (model.includes("gemini") || short.startsWith("gemini")) return t.detail.trace.viaProvider(short, "Gemini");
  return short;
}

function extractionPayload(submission: Submission, locale: Locale) {
  return {
    title: tx(submission.title, locale),
    progressUpdates: submission.changes.map((c) => ({
      budgetItemId: c.budgetItemId,
      proposedPct: c.proposedPct,
      explicitPercentage: c.reportedPct !== null,
      evidenceQuote: tx(c.evidenceQuote, locale),
      rationale: tx(c.rationale, locale),
      confidence: c.confidence,
    })),
    alerts: submission.alerts.map((a) => ({
      type: a.type,
      message: tx(a.message, locale),
      budgetItemId: a.budgetItemId,
      severity: a.severity,
      evidenceQuote: a.evidenceQuote ? tx(a.evidenceQuote, locale) : null,
    })),
    confidence: submission.confidence,
    rationale: tx(submission.rationale, locale),
  };
}

function tokenCounts(submission: Submission): { prompt: number; completion: number } {
  const locale = submission.locale;
  const transcript = tx(submission.transcript, locale);
  const pcts = Object.fromEntries(DEMO_BUDGET_ITEMS.map((i) => [i.id, i.previousCertifiedPct]));
  const prompt = buildSystemPrompt(locale) + "\n" + buildUserPrompt(transcript, toPipelineBudgetItems(DEMO_BUDGET_ITEMS, pcts), locale);
  const completion = JSON.stringify(extractionPayload(submission, locale));
  return { prompt: approxTokens(prompt), completion: approxTokens(completion) };
}

function ingestHash(submission: Submission): string {
  return sha256Hex(
    JSON.stringify({
      id: submission.id,
      source: submission.source,
      locale: submission.locale,
      transcript: tx(submission.transcript, submission.locale),
      audio: submission.audio?.fileName ?? null,
      photo: submission.photo?.fileName ?? null,
    }),
  );
}

function auditHash(submission: Submission): string {
  return sha256Hex(
    JSON.stringify({
      id: submission.id,
      transcript: tx(submission.transcript, submission.locale),
      changes: submission.changes.map((c) => ({
        budgetItemId: c.budgetItemId,
        proposedPct: c.proposedPct,
        reportedPct: c.reportedPct,
        confidence: c.confidence,
      })),
      alerts: submission.alerts.map((a) => ({ type: a.type, severity: a.severity, budgetItemId: a.budgetItemId })),
      confidence: submission.confidence,
      status: submission.status,
      decision: submission.decision
        ? {
            kind: submission.decision.kind,
            at: submission.decision.at,
            actor: submission.decision.actor,
            applied: submission.decision.applied,
          }
        : null,
    }),
  );
}

function truncateHash(hex: string, keep = 16): string {
  return `${hex.slice(0, keep)}…`;
}

function resultOf(code: Guardrail["code"], severity: Guardrail["severity"]): CheckResult {
  if (severity === "info") return "warn";
  return BLOCK_CODES.has(code) ? "block" : "warn";
}

function buildChecks(
  submission: Submission,
  guardrails: Guardrail[],
  previous: Record<string, number>,
  t: Dictionary,
  locale: Locale,
): TraceCheck[] {
  const checks: TraceCheck[] = [];
  const originalTranscript = tx(submission.transcript, submission.locale);
  const named = (id: string) => budgetItemName(itemById.get(id), locale);
  const many = submission.changes.length > 1;

  const findFired = (code: Guardrail["code"], budgetItemId?: string) =>
    guardrails.find((g) => g.code === code && (budgetItemId === undefined ? true : g.budgetItemId === budgetItemId));

  const overall = guardrails.find((g) => g.code === "low_confidence" && !g.budgetItemId);
  checks.push({
    id: "low_confidence",
    label: t.guardrailShort.low_confidence,
    result: overall ? resultOf(overall.code, overall.severity) : "pass",
    reason: overall
      ? guardrailText(overall, t, locale)
      : t.detail.trace.passConfidence(formatConfidence(submission.confidence, locale), formatConfidence(CONFIDENCE_THRESHOLD, locale)),
  });

  if (submission.changes.length === 0 && submission.alerts.length === 0) {
    const g = findFired("no_progress_detected");
    checks.push({
      id: "no_progress_detected",
      label: t.guardrailShort.no_progress_detected,
      result: g ? resultOf(g.code, g.severity) : "pass",
      reason: g ? guardrailText(g, t, locale) : t.detail.trace.passProgress,
    });
  }

  for (const change of submission.changes) {
    const item = named(change.budgetItemId);
    const prefix = many ? `${item} · ` : "";
    const suffix = many ? ` (${item})` : "";

    const range = guardrails.find((g) => g.code === "out_of_range" && g.budgetItemId === change.budgetItemId);
    const rangeValue = change.reportedPct ?? change.proposedPct;
    checks.push({
      id: `out_of_range-${change.id}`,
      label: t.guardrailShort.out_of_range,
      result: range ? resultOf(range.code, range.severity) : "pass",
      reason: range ? guardrailText(range, t, locale) : `${prefix}${t.detail.trace.passRange(formatPct(rangeValue, locale))}`,
    });

    const explicit = guardrails.find((g) => g.code === "no_explicit_percentage" && g.budgetItemId === change.budgetItemId);
    checks.push({
      id: `no_explicit_percentage-${change.id}`,
      label: t.guardrailShort.no_explicit_percentage,
      result: explicit ? resultOf(explicit.code, explicit.severity) : "pass",
      reason: explicit ? guardrailText(explicit, t, locale) : `${t.detail.trace.passExplicit}${suffix}`,
    });

    const delta = change.proposedPct - (previous[change.budgetItemId] ?? 0);
    const negative = guardrails.find((g) => g.code === "negative_delta" && g.budgetItemId === change.budgetItemId);
    checks.push({
      id: `negative_delta-${change.id}`,
      label: t.guardrailShort.negative_delta,
      result: negative ? resultOf(negative.code, negative.severity) : "pass",
      reason: negative ? guardrailText(negative, t, locale) : `${prefix}${t.detail.trace.passDelta(formatDelta(delta, locale))}`,
    });

    const evidence = guardrails.find((g) => g.code === "missing_evidence" && g.budgetItemId === change.budgetItemId);
    const verbatim = quoteAppearsIn(tx(change.evidenceQuote, submission.locale), originalTranscript);
    checks.push({
      id: `missing_evidence-${change.id}`,
      label: t.guardrailShort.missing_evidence,
      result: evidence || !verbatim ? "block" : "pass",
      reason:
        evidence ? guardrailText(evidence, t, locale) : verbatim ? `${t.detail.trace.passEvidence}${suffix}` : `${t.guardrailShort.missing_evidence}${suffix}`,
    });

    const itemLow = guardrails.find((g) => g.code === "low_confidence" && g.budgetItemId === change.budgetItemId);
    if (itemLow) {
      checks.push({
        id: `low_confidence-${change.id}`,
        label: t.guardrailShort.low_confidence,
        result: resultOf(itemLow.code, itemLow.severity),
        reason: guardrailText(itemLow, t, locale),
      });
    }
  }

  const covered = new Set(["low_confidence", "out_of_range", "no_explicit_percentage", "negative_delta", "missing_evidence", "no_progress_detected"]);
  for (const g of guardrails) {
    if (covered.has(g.code)) continue;
    const id = `${g.code}-${g.budgetItemId ?? "all"}`;
    if (checks.some((c) => c.id === id)) continue;
    checks.push({
      id,
      label: t.guardrailShort[g.code],
      result: resultOf(g.code, g.severity),
      reason: guardrailText(g, t, locale),
    });
  }

  return checks;
}

function checkTone(result: CheckResult): DotTone {
  if (result === "pass") return "ok";
  if (result === "block") return "flag";
  return "pending";
}

function hitlCopy(status: Submission["status"], t: Dictionary): { label: string; tone: DotTone } {
  if (status === "pending") return { label: t.detail.trace.queued, tone: "pending" };
  if (status === "rejected") return { label: t.detail.trace.rejected, tone: "flag" };
  if (status === "edited") return { label: t.detail.trace.edited, tone: "ok" };
  return { label: t.detail.trace.approved, tone: "ok" };
}

function stepVisual(index: number, cursor: number | null): StepVisual {
  // cursor null: static cached log (all done). cursor 0–3: that step is running. cursor >= 4: finished replay.
  if (cursor === null || cursor >= STEP_COUNT) return "done";
  if (index < cursor) return "done";
  if (index === cursor) return "running";
  return "pending";
}

export function AiTrace({ submission, guardrails, previous }: AiTraceProps) {
  const { t, locale } = useI18n();
  const [open, setOpen] = useState(false);
  const [jsonOpen, setJsonOpen] = useState(false);
  const [runId, setRunId] = useState(0);
  const [cursor, setCursor] = useState<number | null>(null);
  const [replayed, setReplayed] = useState(false);

  const audio = submission.audio ? resolveAudio(submission.audio, locale) : null;
  const transcript = tx(submission.transcript, locale);
  const tokens = useMemo(() => tokenCounts(submission), [submission]);
  const ingest = useMemo(() => ingestHash(submission), [submission]);
  const audit = useMemo(() => auditHash(submission), [submission]);
  const payload = useMemo(() => extractionPayload(submission, locale), [submission, locale]);
  const payloadJson = useMemo(() => JSON.stringify(payload, null, 2), [payload]);
  const checks = useMemo(
    () => buildChecks(submission, guardrails, previous, t, locale),
    [submission, guardrails, previous, t, locale],
  );
  const hitl = hitlCopy(submission.status, t);
  const running = cursor !== null && cursor < STEP_COUNT;

  useEffect(() => {
    if (runId === 0) return;
    const timers: number[] = [];
    let elapsed = 0;
    STEP_DELAYS_MS.forEach((ms, i) => {
      elapsed += ms;
      timers.push(
        window.setTimeout(() => {
          if (i === STEP_DELAYS_MS.length - 1) {
            setCursor(STEP_COUNT);
            setReplayed(true);
          } else {
            setCursor(i + 1);
          }
        }, elapsed),
      );
    });
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [runId]);

  const onRerun = (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    event.preventDefault();
    setOpen(true);
    setJsonOpen(false);
    if (prefersReducedMotion()) {
      setCursor(STEP_COUNT);
      setReplayed(true);
      return;
    }
    setCursor(0);
    setReplayed(false);
    setRunId((n) => n + 1);
  };

  const charCount = formatNumber(transcript.length, locale);

  return (
    <section className="border-y border-hairline" aria-labelledby="ai-trace-title">
      <div className="flex h-10 items-center gap-3">
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
          aria-expanded={open}
          aria-controls="ai-trace-panel"
          onClick={() => setOpen((v) => !v)}
        >
          <ChevronRight
            size={14}
            strokeWidth={1.75}
            className={cn("shrink-0 text-aux transition-transform duration-150", open && "rotate-90")}
            aria-hidden
          />
          <span id="ai-trace-title" className="shrink-0 text-[12px] font-medium text-ink">
            {t.detail.trace.title}
          </span>
          <span
            className="hidden min-w-0 truncate rounded-[4px] border border-hairline bg-hover px-1.5 py-px font-mono text-[11px] text-muted sm:inline"
            title={submission.model}
          >
            {extractionModelName(submission.model)}
          </span>
          <span className="shrink-0 tabular-nums text-[12px] text-muted">
            {formatMs(submission.latencyMs, locale)}
          </span>
          <span className="shrink-0 tabular-nums text-[12px] text-muted">
            USD {formatCost(submission.costUsd, locale)}
          </span>
          <span className="sr-only">{open ? t.detail.trace.collapse : t.detail.trace.expand}</span>
        </button>
        {replayed ? (
          <span className="hidden shrink-0 text-[11px] text-aux sm:inline">{t.detail.trace.cachedReplay}</span>
        ) : null}
        <button
          type="button"
          className="shrink-0 text-[12px] font-medium text-muted hover:text-ink disabled:text-aux"
          onClick={onRerun}
          disabled={running}
        >
          {running ? t.detail.trace.rerunning : t.detail.trace.rerun}
        </button>
      </div>

      {open ? (
        <ol id="ai-trace-panel" className="relative mb-3 ml-[5px] space-y-3 border-l border-hairline pb-1 pl-5">
          <TraceStep
            index={0}
            cursor={cursor}
            title={t.detail.trace.stepIngest}
            runningLabel={t.detail.trace.running}
          >
            {submission.source === "audio" ? (
              <>
                <div className="font-mono text-[11px] text-secondary">{ingestModelLabel(submission.transcriptionModel, t)}</div>
                <div className="tabular-nums text-muted">
                  {t.detail.trace.audioMeta(audio?.durationSec != null ? formatDuration(audio.durationSec) : "—", charCount)}
                  {submission.photo ? ` · ${t.detail.trace.photoAttached(submission.photo.fileName)}` : ""}
                </div>
              </>
            ) : (
              <>
                <div className="text-secondary">{t.detail.trace.directIngest}</div>
                <div className="tabular-nums text-muted">
                  {t.detail.trace.textMeta(charCount)}
                  {submission.photo ? ` · ${t.detail.trace.photoAttached(submission.photo.fileName)}` : ""}
                </div>
              </>
            )}
            <HashLine label={t.detail.trace.contentHash} hex={ingest} />
          </TraceStep>

          <TraceStep
            index={1}
            cursor={cursor}
            title={t.detail.trace.stepExtract}
            runningLabel={t.detail.trace.running}
          >
            <div className="font-mono text-[11px] text-secondary">{extractionModelName(submission.model)}</div>
            <div className="tabular-nums text-muted">
              {t.detail.trace.tokensMeta(
                formatNumber(tokens.prompt, locale),
                formatNumber(tokens.completion, locale),
                formatConfidence(submission.confidence, locale),
              )}
            </div>
            <div>
              <button
                type="button"
                className="inline-flex items-center gap-1 text-[11px] font-medium text-muted hover:text-ink"
                aria-expanded={jsonOpen}
                aria-controls="ai-trace-json"
                onClick={() => setJsonOpen((v) => !v)}
              >
                <ChevronRight
                  size={12}
                  strokeWidth={1.75}
                  className={cn("shrink-0 text-aux transition-transform duration-150", jsonOpen && "rotate-90")}
                  aria-hidden
                />
                {jsonOpen ? t.detail.trace.hideJson : t.detail.trace.showJson}
              </button>
              {jsonOpen ? (
                <pre
                  id="ai-trace-json"
                  aria-label={t.detail.trace.jsonLabel}
                  className="mt-1.5 max-h-[240px] overflow-auto rounded-md border border-hairline bg-subtle px-3 py-2 font-mono text-[11px] leading-relaxed text-secondary"
                >
                  {payloadJson}
                </pre>
              ) : null}
            </div>
          </TraceStep>

          <TraceStep
            index={2}
            cursor={cursor}
            title={t.detail.trace.stepGuardrails}
            runningLabel={t.detail.trace.running}
          >
            <ul className="space-y-1">
              {checks.map((check) => (
                <li key={check.id} className="flex items-start gap-2">
                  <Dot
                    tone={checkTone(check.result)}
                    className="mt-[5px]"
                    label={t.detail.trace[check.result]}
                  />
                  <span className="min-w-0 text-[12px] leading-snug">
                    <span className="text-ink">{check.label}</span>
                    <span className="text-aux"> · </span>
                    <span className="tabular-nums text-muted">{check.reason}</span>
                  </span>
                </li>
              ))}
            </ul>
          </TraceStep>

          <TraceStep
            index={3}
            cursor={cursor}
            title={t.detail.trace.stepHitl}
            runningLabel={t.detail.trace.running}
          >
            <div className="inline-flex items-center gap-1.5 text-[12px] text-ink">
              <Dot tone={hitl.tone} />
              {hitl.label}
            </div>
            <HashLine label={t.detail.trace.auditHash} hex={audit} />
            {replayed ? <div className="text-[11px] text-aux">{t.detail.trace.cachedReplay}</div> : null}
          </TraceStep>
        </ol>
      ) : null}
    </section>
  );
}

function HashLine({ label, hex }: { label: string; hex: string }) {
  return (
    <div className="truncate font-mono text-[11px] text-aux" title={`${label} ${hex}`}>
      {label} {truncateHash(hex)}
    </div>
  );
}

function TraceStep({
  index,
  cursor,
  title,
  runningLabel,
  children,
}: {
  index: number;
  cursor: number | null;
  title: string;
  runningLabel: string;
  children: ReactNode;
}) {
  const visual = stepVisual(index, cursor);
  return (
    <li
      className={cn(
        "relative transition-opacity duration-200",
        visual === "pending" && "opacity-40",
        visual === "running" && "opacity-100",
        visual === "done" && "opacity-100",
      )}
    >
      <span
        className={cn(
          "absolute -left-[25px] top-[5px] size-1.5 rounded-full",
          visual === "running" && "animate-pulse bg-ink",
          visual === "pending" && "bg-aux",
          visual === "done" && "bg-ok",
        )}
        aria-hidden
      />
      <div className="flex items-baseline gap-2">
        <h4 className="text-[12px] font-medium text-ink">{title}</h4>
        {visual === "running" ? (
          <span className="text-[11px] text-aux" aria-live="polite">
            {runningLabel}
          </span>
        ) : null}
      </div>
      <div
        className={cn(
          "mt-0.5 space-y-0.5 text-[12px] transition-opacity duration-200",
          visual === "pending" && "opacity-0",
          visual !== "pending" && "opacity-100",
        )}
      >
        {children}
      </div>
    </li>
  );
}
