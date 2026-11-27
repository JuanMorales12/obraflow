"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useReducer,
  useRef,
  type ReactNode,
} from "react";
import { demoNowIso } from "@/lib/clock";
import {
  DEMO_ALERTS,
  DEMO_AUDIT_LOG,
  DEMO_BUDGET_ITEMS,
  DEMO_PROJECT,
  DEMO_REVIEWER,
  DEMO_SUBMISSIONS,
} from "@/lib/demo-data";
import { dictionaries } from "@/lib/i18n";
import { formatBytes, clampPct, roundPct } from "@/lib/format";
import { requiresMandatoryReview } from "@/lib/ai/guardrails";
import { ProcessResponseSchema, type ProcessedSubmission } from "@/lib/ai/schema";
import {
  certificateHash,
  certificateLines,
  certificateTotals,
  deriveCurrentPcts,
  isApprovedLike,
  liveGuardrails,
  previousWeightedPct,
  weightedPct,
  type CertificateLine,
  type CertificateTotals,
  type PctMap,
} from "@/lib/progress";
import type {
  AppliedChange,
  AuditEntry,
  DecisionKind,
  LText,
  Locale,
  ProjectAlert,
  Submission,
  ViewId,
} from "@/lib/types";
import { useI18n } from "./i18n-provider";

/* -------------------------------------------------------------------------- */
/* State                                                                      */
/* -------------------------------------------------------------------------- */

export interface ProcessingItem {
  ref: string;
  label: string;
  startedAt: string;
}

export interface Toast {
  id: number;
  message: string;
  tone: "success" | "error";
}

interface DemoState {
  view: ViewId;
  selectedId: string | null;
  submissions: Submission[];
  /** Raw input strings for edited percentages: submissionId → changeId → value. */
  drafts: Record<string, Record<string, string>>;
  alerts: ProjectAlert[];
  audit: AuditEntry[];
  processing: ProcessingItem[];
  toasts: Toast[];
  toastSeq: number;
}

function createInitialState(): DemoState {
  return {
    view: "inbox",
    selectedId: "SUB-0141",
    submissions: structuredClone(DEMO_SUBMISSIONS),
    drafts: {},
    alerts: structuredClone(DEMO_ALERTS),
    audit: structuredClone(DEMO_AUDIT_LOG),
    processing: [],
    toasts: [],
    toastSeq: 0,
  };
}

type Action =
  | { type: "setView"; view: ViewId }
  | { type: "select"; id: string | null }
  | { type: "setDraft"; submissionId: string; changeId: string; value: string }
  | { type: "clearDrafts"; submissionId: string }
  | {
      type: "decide";
      submissionId: string;
      kind: DecisionKind;
      at: string;
      note: string | null;
      applied: AppliedChange[];
    }
  | { type: "processingStarted"; item: ProcessingItem }
  | { type: "processingFailed"; ref: string }
  | { type: "submissionAdded"; ref: string; submission: Submission }
  | { type: "resolveAlert"; alertId: string; at: string }
  | { type: "reset" }
  | { type: "toast"; message: string; tone: Toast["tone"] }
  | { type: "dismissToast"; id: number };

function maxSeq(ids: string[], prefix: string): number {
  return ids.reduce((max, id) => {
    if (!id.startsWith(prefix)) return max;
    const n = Number.parseInt(id.slice(prefix.length), 10);
    return Number.isFinite(n) && n > max ? n : max;
  }, 0);
}

const pad4 = (n: number) => String(n).padStart(4, "0");

function nextAuditId(audit: AuditEntry[]): string {
  return `AUD-${pad4(maxSeq(audit.map((a) => a.id), "AUD-") + 1)}`;
}

function bothLocales(build: (locale: Locale) => string): LText {
  return { en: build("en"), es: build("es") };
}

function reducer(state: DemoState, action: Action): DemoState {
  switch (action.type) {
    case "setView":
      return { ...state, view: action.view };
    case "select":
      return { ...state, selectedId: action.id };
    case "setDraft":
      return {
        ...state,
        drafts: {
          ...state.drafts,
          [action.submissionId]: { ...state.drafts[action.submissionId], [action.changeId]: action.value },
        },
      };
    case "clearDrafts": {
      const drafts = { ...state.drafts };
      delete drafts[action.submissionId];
      return { ...state, drafts };
    }
    case "decide": {
      const submission = state.submissions.find((s) => s.id === action.submissionId);
      if (!submission || submission.status !== "pending") return state;
      const status = action.kind === "approve" ? "approved" : action.kind === "edit" ? "edited" : "rejected";

      let alerts = state.alerts;
      const opened: string[] = [];
      if (action.kind !== "reject" && submission.alerts.length > 0) {
        let seq = maxSeq(state.alerts.map((a) => a.id), "ALR-");
        const created: ProjectAlert[] = submission.alerts.map((a) => {
          seq += 1;
          const id = `ALR-${pad4(seq)}`;
          opened.push(id);
          return {
            id,
            type: a.type,
            severity: a.severity,
            message: a.message,
            budgetItemId: a.budgetItemId,
            reportedBy: submission.submitter.name,
            createdAt: action.at,
            status: "open",
            resolvedAt: null,
            sourceSubmissionId: submission.id,
          };
        });
        alerts = [...created, ...state.alerts];
      }

      const entry: AuditEntry = {
        id: nextAuditId(state.audit),
        at: action.at,
        actor: DEMO_REVIEWER,
        action: action.kind,
        targetType: "submission",
        targetId: submission.id,
        changes: action.applied.map((a) => ({
          budgetItemId: a.budgetItemId,
          fromPct: a.fromPct,
          toPct: action.kind === "reject" ? a.fromPct : a.finalPct,
          proposedPct: a.proposedPct,
        })),
        detail:
          action.note || opened.length > 0
            ? bothLocales((locale) =>
                [
                  action.note ? dictionaries[locale].review.reason(action.note) : null,
                  opened.length > 0 ? `${locale === "es" ? "Abrió" : "Opened"} ${opened.join(", ")}` : null,
                ]
                  .filter(Boolean)
                  .join(" · "),
              )
            : null,
        model: submission.model,
        latencyMs: submission.latencyMs,
        costUsd: submission.costUsd,
      };

      const drafts = { ...state.drafts };
      delete drafts[submission.id];

      return {
        ...state,
        drafts,
        alerts,
        audit: [entry, ...state.audit],
        submissions: state.submissions.map((s) =>
          s.id === submission.id
            ? {
                ...s,
                status,
                decision: {
                  kind: action.kind,
                  at: action.at,
                  actor: DEMO_REVIEWER,
                  note: action.note,
                  applied: action.applied,
                },
              }
            : s,
        ),
      };
    }
    case "processingStarted":
      return { ...state, processing: [action.item, ...state.processing] };
    case "processingFailed":
      return { ...state, processing: state.processing.filter((p) => p.ref !== action.ref) };
    case "submissionAdded": {
      const s = action.submission;
      const entry: AuditEntry = {
        id: nextAuditId(state.audit),
        at: s.createdAt,
        actor: s.submitter.name,
        action: "submission_processed",
        targetType: "submission",
        targetId: s.id,
        changes: [],
        detail: bothLocales((locale) => {
          const t = dictionaries[locale];
          return `${t.audit.processedDetail(s.changes.length, s.alerts.length)} · ${t.detail.modes[s.mode]}`;
        }),
        model: s.model,
        latencyMs: s.latencyMs,
        costUsd: s.costUsd,
      };
      return {
        ...state,
        processing: state.processing.filter((p) => p.ref !== action.ref),
        submissions: [s, ...state.submissions.filter((x) => x.id !== s.id)],
        audit: [entry, ...state.audit],
        selectedId: s.id,
        view: "inbox",
      };
    }
    case "resolveAlert": {
      const alert = state.alerts.find((a) => a.id === action.alertId);
      if (!alert || alert.status !== "open") return state;
      const entry: AuditEntry = {
        id: nextAuditId(state.audit),
        at: action.at,
        actor: DEMO_REVIEWER,
        action: "alert_resolved",
        targetType: "alert",
        targetId: alert.id,
        changes: [],
        detail: alert.message,
        model: null,
        latencyMs: null,
        costUsd: null,
      };
      return {
        ...state,
        alerts: state.alerts.map((a) =>
          a.id === alert.id ? { ...a, status: "resolved", resolvedAt: action.at } : a,
        ),
        audit: [entry, ...state.audit],
      };
    }
    case "reset": {
      const fresh = createInitialState();
      return { ...fresh, view: state.view, toasts: state.toasts, toastSeq: state.toastSeq };
    }
    case "toast": {
      const id = state.toastSeq + 1;
      return {
        ...state,
        toastSeq: id,
        toasts: [...state.toasts.slice(-2), { id, message: action.message, tone: action.tone }],
      };
    }
    case "dismissToast":
      return { ...state, toasts: state.toasts.filter((t) => t.id !== action.id) };
  }
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

/** Parse a draft input; returns null for empty/invalid values. */
export function parseDraftPct(raw: string | undefined): number | null {
  if (raw === undefined) return null;
  const trimmed = raw.trim().replace(",", ".");
  if (trimmed === "") return null;
  const n = Number(trimmed);
  if (!Number.isFinite(n)) return null;
  return roundPct(clampPct(n));
}

export function draftValues(submission: Submission, drafts: Record<string, string> | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  for (const c of submission.changes) {
    const parsed = parseDraftPct(drafts?.[c.id]);
    if (parsed !== null) out[c.id] = parsed;
  }
  return out;
}

export function isEdited(submission: Submission, drafts: Record<string, string> | undefined): boolean {
  const values = draftValues(submission, drafts);
  return submission.changes.some((c) => values[c.id] !== undefined && values[c.id] !== c.proposedPct);
}

function fromProcessed(
  p: ProcessedSubmission,
  extras: { createdAt: string; audioUrl: string | null; photoUrl: string | null },
): Submission {
  const role: LText = bothLocales((locale) =>
    p.source === "audio" ? dictionaries[locale].capture.roleAudio : dictionaries[locale].capture.roleText,
  );
  return {
    id: p.id,
    title: p.title,
    submitter: { name: p.submitterName, role },
    createdAt: extras.createdAt,
    source: p.source,
    locale: p.locale,
    audio: p.audio
      ? { fileName: p.audio.fileName, durationSec: p.audio.durationSec, url: extras.audioUrl }
      : null,
    photo: p.photo
      ? {
          fileName: p.photo.fileName,
          meta:
            p.photo.sizeBytes !== null
              ? bothLocales((locale) => formatBytes(p.photo?.sizeBytes ?? 0, locale))
              : null,
          url: p.photo.url ?? extras.photoUrl,
        }
      : null,
    transcript: p.transcript,
    changes: p.changes.map((c) => ({
      id: c.id,
      budgetItemId: c.budgetItemId,
      proposedPct: c.proposedPct,
      reportedPct: c.reportedPct,
      evidenceQuote: c.evidenceQuote,
      rationale: c.rationale,
      confidence: c.confidence,
    })),
    alerts: p.alerts.map((a) => ({
      id: a.id,
      type: a.type,
      severity: a.severity,
      message: a.message,
      budgetItemId: a.budgetItemId,
      evidenceQuote: a.evidenceQuote,
    })),
    confidence: p.confidence,
    rationale: p.rationale,
    staticGuardrails: p.guardrails,
    model: p.model,
    transcriptionModel: p.transcriptionModel,
    mode: p.mode,
    latencyMs: p.latencyMs,
    costUsd: p.costUsd,
    warnings: p.warnings,
    status: "pending",
    decision: null,
  };
}

/** Pending first (newest first), then reviewed items by decision time. */
export function sortSubmissions(list: Submission[]): Submission[] {
  return [...list].sort((a, b) => {
    if (a.status === "pending" && b.status !== "pending") return -1;
    if (b.status === "pending" && a.status !== "pending") return 1;
    const ta = a.status === "pending" ? a.createdAt : (a.decision?.at ?? a.createdAt);
    const tb = b.status === "pending" ? b.createdAt : (b.decision?.at ?? b.createdAt);
    return Date.parse(tb) - Date.parse(ta);
  });
}

/* -------------------------------------------------------------------------- */
/* Context                                                                    */
/* -------------------------------------------------------------------------- */

export interface Derived {
  currentPcts: PctMap;
  weightedPct: number;
  previousWeightedPct: number;
  lines: CertificateLine[];
  totals: CertificateTotals;
  pendingCount: number;
  mandatoryCount: number;
  openAlerts: ProjectAlert[];
  resolvedAlerts: ProjectAlert[];
  incidents: ProjectAlert[];
  approvedIds: string[];
  certificateHash: string;
  hasPendingImpact: boolean;
}

export interface ProcessNoteInput {
  text: string;
  audio: File | null;
  photo: File | null;
}

interface DemoContextValue {
  state: DemoState;
  derived: Derived;
  setView: (view: ViewId) => void;
  select: (id: string | null) => void;
  setDraft: (submissionId: string, changeId: string, value: string) => void;
  clearDrafts: (submissionId: string) => void;
  decide: (submissionId: string, kind: "approve" | "reject", note?: string | null) => void;
  processNote: (input: ProcessNoteInput) => Promise<boolean>;
  resolveAlert: (alertId: string) => void;
  reset: () => void;
  toast: (message: string, tone?: Toast["tone"]) => void;
  dismissToast: (id: number) => void;
}

const DemoContext = createContext<DemoContextValue | null>(null);

const PERIOD_START_MS = Date.parse(`${DEMO_PROJECT.periodStart}T00:00:00-03:00`);

export function DemoStoreProvider({ children }: { children: ReactNode }) {
  const { locale, t } = useI18n();
  const [state, dispatch] = useReducer(reducer, undefined, createInitialState);
  const inFlight = useRef(new Set<string>());
  const reservedRefs = useRef(new Set<string>());

  const derived = useMemo<Derived>(() => {
    const currentPcts = deriveCurrentPcts(DEMO_BUDGET_ITEMS, state.submissions);
    const lines = certificateLines(DEMO_BUDGET_ITEMS, currentPcts);
    const pending = state.submissions.filter((s) => s.status === "pending");
    const approvedIds = state.submissions.filter(isApprovedLike).map((s) => s.id);
    const incidents = state.alerts.filter((a) => Date.parse(a.createdAt) >= PERIOD_START_MS);
    return {
      currentPcts,
      weightedPct: weightedPct(DEMO_BUDGET_ITEMS, currentPcts),
      previousWeightedPct: previousWeightedPct(DEMO_BUDGET_ITEMS),
      lines,
      totals: certificateTotals(lines),
      pendingCount: pending.length,
      mandatoryCount: pending.filter((s) =>
        requiresMandatoryReview(liveGuardrails(s, currentPcts, DEMO_BUDGET_ITEMS, "en")),
      ).length,
      openAlerts: state.alerts.filter((a) => a.status === "open"),
      resolvedAlerts: state.alerts.filter((a) => a.status === "resolved"),
      incidents,
      approvedIds,
      certificateHash: certificateHash(DEMO_PROJECT, lines, approvedIds, incidents),
      hasPendingImpact: pending.some((s) =>
        s.changes.some((c) => c.proposedPct !== (currentPcts[c.budgetItemId] ?? 0)),
      ),
    };
  }, [state.submissions, state.alerts]);

  const toast = useCallback((message: string, tone: Toast["tone"] = "success") => {
    dispatch({ type: "toast", message, tone });
  }, []);

  const decide = useCallback(
    (submissionId: string, requested: "approve" | "reject", note?: string | null) => {
      const submission = state.submissions.find((s) => s.id === submissionId);
      if (!submission || submission.status !== "pending" || inFlight.current.has(submissionId)) return;
      inFlight.current.add(submissionId);

      const values = draftValues(submission, state.drafts[submissionId]);
      const applied: AppliedChange[] = submission.changes.map((c) => ({
        changeId: c.id,
        budgetItemId: c.budgetItemId,
        fromPct: derived.currentPcts[c.budgetItemId] ?? 0,
        proposedPct: c.proposedPct,
        finalPct: values[c.id] ?? c.proposedPct,
      }));
      const kind: DecisionKind =
        requested === "reject" ? "reject" : applied.some((a) => a.finalPct !== a.proposedPct) ? "edit" : "approve";
      const cleanNote = note && note.trim().length > 0 ? note.trim().slice(0, 500) : null;

      dispatch({ type: "decide", submissionId, kind, at: demoNowIso(), note: cleanNote, applied });
      toast(t.toast[kind](submissionId));

      // Fire-and-forget persistence; the UI already reflects the decision.
      void fetch(`/api/submissions/${encodeURIComponent(submissionId)}/decision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision: kind,
          changes: applied.map((a) => ({
            budgetItemId: a.budgetItemId,
            previousPct: a.fromPct,
            proposedPct: a.proposedPct,
            // Nothing is applied on rejection: the budget item stays where it was.
            finalPct: kind === "reject" ? a.fromPct : a.finalPct,
          })),
          ...(cleanNote ? { note: cleanNote } : {}),
          actor: DEMO_REVIEWER,
        }),
      })
        .catch(() => undefined)
        .finally(() => inFlight.current.delete(submissionId));
    },
    [state.submissions, state.drafts, derived.currentPcts, toast, t],
  );

  const processNote = useCallback(
    async ({ text, audio, photo }: ProcessNoteInput): Promise<boolean> => {
      const taken = new Set([
        ...state.submissions.map((s) => s.id),
        ...state.processing.map((p) => p.ref),
        ...reservedRefs.current,
      ]);
      let seq = maxSeq([...taken], "SUB-") + 1;
      while (taken.has(`SUB-${pad4(seq)}`)) seq += 1;
      const ref = `SUB-${pad4(seq)}`;
      reservedRefs.current.add(ref);

      const label = audio ? audio.name : text.trim().slice(0, 60);
      dispatch({ type: "processingStarted", item: { ref, label, startedAt: demoNowIso() } });

      const audioUrl = audio ? URL.createObjectURL(audio) : null;
      const photoUrl = photo ? URL.createObjectURL(photo) : null;
      try {
        let res: Response;
        if (audio || photo) {
          const form = new FormData();
          if (audio) form.append("audio", audio);
          if (photo) form.append("photo", photo);
          if (text.trim()) form.append("text", text.trim());
          form.append("locale", locale);
          form.append("clientRef", ref);
          res = await fetch("/api/submissions/process", { method: "POST", body: form });
        } else {
          res = await fetch("/api/submissions/process", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text: text.trim(), locale, clientRef: ref }),
          });
        }
        const json: unknown = await res.json();
        const parsed = ProcessResponseSchema.safeParse(json);
        if (!parsed.success) throw new Error("Unexpected response from /api/submissions/process");
        if (!parsed.data.ok) throw new Error(parsed.data.error.message);

        const submission = fromProcessed(parsed.data.submission, {
          createdAt: demoNowIso(),
          audioUrl,
          photoUrl,
        });
        dispatch({ type: "submissionAdded", ref, submission });
        toast(t.toast.processed(submission.id));
        return true;
      } catch (err) {
        if (audioUrl) URL.revokeObjectURL(audioUrl);
        if (photoUrl) URL.revokeObjectURL(photoUrl);
        dispatch({ type: "processingFailed", ref });
        const detail = err instanceof Error && err.message ? ` ${err.message}` : "";
        toast(`${t.toast.processFailed}${detail}`, "error");
        return false;
      } finally {
        reservedRefs.current.delete(ref);
      }
    },
    [state.submissions, state.processing, locale, toast, t],
  );

  const resolveAlert = useCallback(
    (alertId: string) => {
      dispatch({ type: "resolveAlert", alertId, at: demoNowIso() });
      toast(t.toast.alertResolved(alertId));
    },
    [toast, t],
  );

  const reset = useCallback(() => {
    for (const s of state.submissions) {
      if (s.audio?.url?.startsWith("blob:")) URL.revokeObjectURL(s.audio.url);
      if (s.photo?.url?.startsWith("blob:")) URL.revokeObjectURL(s.photo.url);
    }
    inFlight.current.clear();
    dispatch({ type: "reset" });
    toast(t.toast.reset);
  }, [state.submissions, toast, t]);

  const setView = useCallback((view: ViewId) => dispatch({ type: "setView", view }), []);
  const select = useCallback((id: string | null) => dispatch({ type: "select", id }), []);
  const setDraft = useCallback(
    (submissionId: string, changeId: string, value: string) =>
      dispatch({ type: "setDraft", submissionId, changeId, value }),
    [],
  );
  const clearDrafts = useCallback(
    (submissionId: string) => dispatch({ type: "clearDrafts", submissionId }),
    [],
  );
  const dismissToast = useCallback((id: number) => dispatch({ type: "dismissToast", id }), []);

  const value = useMemo<DemoContextValue>(
    () => ({
      state,
      derived,
      setView,
      select,
      setDraft,
      clearDrafts,
      decide,
      processNote,
      resolveAlert,
      reset,
      toast,
      dismissToast,
    }),
    [state, derived, setView, select, setDraft, clearDrafts, decide, processNote, resolveAlert, reset, toast, dismissToast],
  );

  return <DemoContext.Provider value={value}>{children}</DemoContext.Provider>;
}

export function useDemo(): DemoContextValue {
  const ctx = useContext(DemoContext);
  if (!ctx) throw new Error("useDemo must be used inside <DemoStoreProvider>");
  return ctx;
}
