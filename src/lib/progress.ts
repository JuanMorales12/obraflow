import { DYNAMIC_GUARDRAIL_CODES } from "./ai/schema";
import { evaluateGuardrails } from "./ai/guardrails";
import { sha256Hex } from "./sha256";
import type {
  BudgetItem,
  Guardrail,
  Locale,
  PipelineBudgetItem,
  Project,
  ProjectAlert,
  Submission,
} from "./types";

/**
 * Pure derivations shared by the UI, the API (default project state) and the
 * eval harness. Approved/edited decisions are the single source of truth for
 * current progress; rejected and pending submissions never move numbers.
 */

export type PctMap = Record<string, number>;

export function deriveCurrentPcts(items: BudgetItem[], submissions: Submission[]): PctMap {
  const pcts: PctMap = Object.fromEntries(items.map((i) => [i.id, i.previousCertifiedPct]));
  const decided = submissions
    .filter((s) => s.decision && (s.status === "approved" || s.status === "edited"))
    .sort((a, b) => (a.decision!.at < b.decision!.at ? -1 : a.decision!.at > b.decision!.at ? 1 : 0));
  for (const s of decided) {
    for (const applied of s.decision!.applied) {
      if (applied.budgetItemId in pcts) pcts[applied.budgetItemId] = applied.finalPct;
    }
  }
  return pcts;
}

export function toPipelineBudgetItems(items: BudgetItem[], pcts: PctMap): PipelineBudgetItem[] {
  return items.map((i) => ({
    id: i.id,
    nameEn: i.nameEn,
    nameEs: i.nameEs,
    currentPct: pcts[i.id] ?? i.previousCertifiedPct,
  }));
}

export function totalBudget(items: BudgetItem[]): number {
  return items.reduce((sum, i) => sum + i.budgetUsd, 0);
}

export function weightedPct(items: BudgetItem[], pcts: PctMap): number {
  const total = totalBudget(items);
  if (total === 0) return 0;
  return items.reduce((sum, i) => sum + i.budgetUsd * (pcts[i.id] ?? 0), 0) / total;
}

export function previousWeightedPct(items: BudgetItem[]): number {
  const pcts = Object.fromEntries(items.map((i) => [i.id, i.previousCertifiedPct]));
  return weightedPct(items, pcts);
}

export interface CertificateLine {
  item: BudgetItem;
  weightPct: number;
  previousPct: number;
  periodPct: number;
  accumulatedPct: number;
  previousUsd: number;
  periodUsd: number;
  accumulatedUsd: number;
}

export interface CertificateTotals {
  budgetUsd: number;
  previousPct: number;
  periodPct: number;
  accumulatedPct: number;
  previousUsd: number;
  periodUsd: number;
  accumulatedUsd: number;
  retainageUsd: number;
  netUsd: number;
}

export const RETAINAGE_RATE = 0.05;

export function certificateLines(items: BudgetItem[], pcts: PctMap): CertificateLine[] {
  const total = totalBudget(items);
  return items.map((item) => {
    const accumulatedPct = pcts[item.id] ?? item.previousCertifiedPct;
    const periodPct = accumulatedPct - item.previousCertifiedPct;
    return {
      item,
      weightPct: total ? (item.budgetUsd / total) * 100 : 0,
      previousPct: item.previousCertifiedPct,
      periodPct,
      accumulatedPct,
      previousUsd: (item.budgetUsd * item.previousCertifiedPct) / 100,
      periodUsd: (item.budgetUsd * periodPct) / 100,
      accumulatedUsd: (item.budgetUsd * accumulatedPct) / 100,
    };
  });
}

export function certificateTotals(lines: CertificateLine[]): CertificateTotals {
  const budgetUsd = lines.reduce((s, l) => s + l.item.budgetUsd, 0);
  const previousUsd = lines.reduce((s, l) => s + l.previousUsd, 0);
  const periodUsd = lines.reduce((s, l) => s + l.periodUsd, 0);
  const accumulatedUsd = lines.reduce((s, l) => s + l.accumulatedUsd, 0);
  const pct = (usd: number) => (budgetUsd ? (usd / budgetUsd) * 100 : 0);
  const retainageUsd = periodUsd * RETAINAGE_RATE;
  return {
    budgetUsd,
    previousUsd,
    periodUsd,
    accumulatedUsd,
    previousPct: pct(previousUsd),
    periodPct: pct(periodUsd),
    accumulatedPct: pct(accumulatedUsd),
    retainageUsd,
    netUsd: periodUsd - retainageUsd,
  };
}

/** Stable SHA-256 over the certificate contents and the approved evidence trail. */
export function certificateHash(
  project: Project,
  lines: CertificateLine[],
  approvedSubmissionIds: string[],
  incidents: ProjectAlert[],
): string {
  const payload = {
    project: project.id,
    certificate: project.certificateNumber,
    period: [project.periodStart, project.periodEnd],
    lines: lines.map((l) => [l.item.id, l.previousPct, Number(l.accumulatedPct.toFixed(2))]),
    approved: [...approvedSubmissionIds].sort(),
    incidents: incidents.map((a) => [a.id, a.status]).sort(),
  };
  return sha256Hex(JSON.stringify(payload));
}

export type ItemStatus = "complete" | "onPlan" | "behind" | "notStarted";

export function itemStatus(item: BudgetItem, currentPct: number): ItemStatus {
  if (currentPct >= 100) return "complete";
  if (currentPct <= 0 && item.plannedPct <= 0) return "notStarted";
  if (currentPct < item.plannedPct - 3) return "behind";
  if (currentPct <= 0) return "notStarted";
  return "onPlan";
}

export function isDecided(s: Submission): boolean {
  return s.status !== "pending";
}

export function isApprovedLike(s: Submission): boolean {
  return s.status === "approved" || s.status === "edited";
}

/** Live guardrails for a submission against the current approved state (and optional draft edits). */
export function liveGuardrails(
  submission: Submission,
  pcts: PctMap,
  items: BudgetItem[],
  locale: Locale,
  drafts?: Record<string, number | undefined>,
): Guardrail[] {
  const dynamicCodes = new Set<string>(DYNAMIC_GUARDRAIL_CODES);
  const staticOnes = submission.staticGuardrails.filter((g) => !dynamicCodes.has(g.code));
  const dynamic = evaluateGuardrails({
    changes: submission.changes.map((c) => {
      const draft = drafts?.[c.id];
      const edited = draft !== undefined && draft !== c.proposedPct;
      return {
        budgetItemId: c.budgetItemId,
        previousPct: pcts[c.budgetItemId] ?? 0,
        proposedPct: edited ? draft : c.proposedPct,
        reportedPct: edited ? draft : c.reportedPct,
        confidence: c.confidence,
        humanEdited: edited,
      };
    }),
    alerts: submission.alerts.map((a) => ({ type: a.type, budgetItemId: a.budgetItemId })),
    confidence: submission.confidence,
    locale,
    budgetItems: items,
  });
  return [...staticOnes, ...dynamic];
}
