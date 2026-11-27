/**
 * Domain types shared by the UI, the API routes, the pipeline and the eval
 * harness. Keep this file free of runtime imports so it can be loaded from
 * `tsx` scripts with relative paths.
 */

export type Locale = "en" | "es";

/** A string that is either already in one language or available in both. */
export type LText = string | { en: string; es: string };

export type ViewId = "inbox" | "board" | "certificate" | "audit";

export interface BudgetItem {
  id: string;
  code: string;
  nameEn: string;
  nameEs: string;
  budgetUsd: number;
  unitEn: string;
  unitEs: string;
  contractQty: number;
  /** Planned cumulative % at the demo reference date. */
  plannedPct: number;
  /** Cumulative % certified up to the previous certificate (N° 03). */
  previousCertifiedPct: number;
}

/** Minimal shape the extraction pipeline needs about a budget item. */
export interface PipelineBudgetItem {
  id: string;
  nameEn: string;
  nameEs: string;
  /** Latest approved cumulative %, used to detect negative deltas. */
  currentPct: number;
}

export type AlertType =
  | "material_shortage"
  | "schedule_delay"
  | "quality_issue"
  | "safety"
  | "other";

export type Severity = "low" | "medium" | "high";

export type ProcessingMode = "live" | "demo-simulated";

export type SubmissionStatus = "pending" | "approved" | "edited" | "rejected";

export type DecisionKind = "approve" | "edit" | "reject";

export type GuardrailCode =
  | "low_confidence"
  | "negative_delta"
  | "out_of_range"
  | "no_explicit_percentage"
  | "unknown_budget_item"
  | "unmapped_scope"
  | "missing_evidence"
  | "no_progress_detected"
  | "material_shortage"
  | "simulated_transcript"
  | "provider_fallback";

export interface Guardrail {
  code: GuardrailCode;
  severity: "review" | "info";
  message: string;
  budgetItemId?: string;
  value?: number;
}

export interface SubmissionChange {
  id: string;
  budgetItemId: string;
  proposedPct: number;
  /** Raw value stated in the note (before clamping); null when inferred. */
  reportedPct: number | null;
  evidenceQuote: LText;
  rationale: LText;
  confidence: number;
}

export interface SubmissionAlert {
  id: string;
  type: AlertType;
  severity: Severity;
  message: LText;
  budgetItemId: string | null;
  evidenceQuote: LText | null;
}

export interface AppliedChange {
  changeId: string;
  budgetItemId: string;
  fromPct: number;
  proposedPct: number;
  finalPct: number;
}

export interface SubmissionDecision {
  kind: DecisionKind;
  at: string;
  actor: string;
  note: LText | null;
  applied: AppliedChange[];
}


export interface SubmissionAudio {
  fileName: string;
  /** Duration of the original (or only) recording, in seconds. */
  durationSec: number | null;
  /** Single-url recordings such as Quick Capture uploads (including blob URLs). */
  url: string | null;
  /** Locale-specific demo files. Preferred over `url` when present. */
  urls?: { es: string; en: string };
  /** Locale-specific durations when both recordings exist. */
  durationSecs?: { es: number; en: number };
}

/** Pick the playable URL and duration for the active UI locale. */
export function resolveAudio(
  audio: SubmissionAudio,
  locale: Locale,
): { url: string | null; durationSec: number | null } {
  return {
    url: audio.urls?.[locale] ?? audio.url,
    durationSec: audio.durationSecs?.[locale] ?? audio.durationSec,
  };
}

export interface Submission {
  id: string;
  title: LText;
  submitter: { name: string; role: LText };
  createdAt: string;
  source: "audio" | "text";
  /** Language the note was recorded in. */
  locale: Locale;
  audio: SubmissionAudio | null;
  photo: { fileName: string; meta: LText | null; url: string | null } | null;
  transcript: LText;
  changes: SubmissionChange[];
  alerts: SubmissionAlert[];
  confidence: number;
  rationale: LText;
  /** Guardrails computed at extraction time that cannot be recomputed client-side. */
  staticGuardrails: Guardrail[];
  model: string;
  transcriptionModel: string | null;
  mode: ProcessingMode | "seed";
  latencyMs: number;
  costUsd: number;
  warnings: string[];
  status: SubmissionStatus;
  decision: SubmissionDecision | null;
}

export interface ProjectAlert {
  id: string;
  type: AlertType;
  severity: Severity;
  message: LText;
  budgetItemId: string | null;
  reportedBy: string;
  createdAt: string;
  status: "open" | "resolved";
  resolvedAt: string | null;
  sourceSubmissionId: string | null;
}

export type AuditAction =
  | "certificate_issued"
  | "certificate_drafted"
  | "submission_processed"
  | "approve"
  | "edit"
  | "reject"
  | "alert_resolved";

export interface AuditChange {
  budgetItemId: string;
  fromPct: number;
  toPct: number;
  proposedPct: number | null;
}

export interface AuditEntry {
  id: string;
  at: string;
  actor: string;
  action: AuditAction;
  targetType: "submission" | "certificate" | "alert";
  targetId: string;
  changes: AuditChange[];
  detail: LText | null;
  model: string | null;
  latencyMs: number | null;
  costUsd: number | null;
}

export interface Project {
  id: string;
  name: string;
  location: string;
  contractValueUsd: number;
  currency: "USD";
  contractor: string;
  client: string;
  certificateNumber: string;
  previousCertificateNumber: string;
  periodStart: string;
  periodEnd: string;
  issueDate: string;
}
