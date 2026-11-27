import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { DEMO_PROJECT } from "../demo-data";
import type { DecisionRequest, ProcessedSubmission } from "../ai/schema";
import type { PipelineBudgetItem } from "../types";

/**
 * Server-side Supabase helpers. Every function degrades gracefully: when the
 * env vars are missing `getSupabaseServerClient()` returns null and callers
 * stay in demo mode; when a query fails the error is returned as a warning
 * instead of being thrown.
 *
 * Writes need SUPABASE_SERVICE_ROLE_KEY (bypasses RLS, server only). With just
 * the anon key the helpers can read the public demo org but inserts are
 * rejected by RLS and reported as `persisted: false`.
 */

export const DEMO_ORGANIZATION_ID = "00000000-0000-4000-8000-000000000001";
export const DEMO_PROJECT_ID = DEMO_PROJECT.id;
export const MEDIA_BUCKET = "field-media";

export function getSupabaseServerClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  try {
    return createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  } catch {
    return null;
  }
}

export function canWriteToSupabase(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

const BudgetRowSchema = z.object({
  id: z.string(),
  ref: z.string(),
  name: z.string(),
  name_en: z.string().nullable(),
  current_pct: z.coerce.number(),
});

const ProjectRowSchema = z.object({ id: z.string(), organization_id: z.string() });

function errorMessage(err: unknown): string {
  if (err && typeof err === "object" && "message" in err && typeof err.message === "string") return err.message;
  return String(err);
}

async function loadProject(client: SupabaseClient, projectId: string) {
  const { data, error } = await client
    .from("projects")
    .select("id, organization_id")
    .eq("id", projectId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  const parsed = ProjectRowSchema.safeParse(data);
  if (!parsed.success) throw new Error(`project ${projectId} not found`);
  return parsed.data;
}

async function loadBudgetRows(client: SupabaseClient, projectId: string) {
  const { data, error } = await client
    .from("budget_items")
    .select("id, ref, name, name_en, current_pct")
    .eq("project_id", projectId)
    .order("sort_order", { ascending: true });
  if (error) throw new Error(error.message);
  return z.array(BudgetRowSchema).parse(data ?? []);
}

/** Budget items for the pipeline, or null to fall back to the demo dataset. */
export async function loadBudgetItemsFromSupabase(
  client: SupabaseClient,
  projectId: string = DEMO_PROJECT_ID,
): Promise<PipelineBudgetItem[] | null> {
  try {
    const rows = await loadBudgetRows(client, projectId);
    if (rows.length === 0) return null;
    return rows.map((r) => ({
      id: r.ref,
      nameEs: r.name,
      nameEn: r.name_en ?? r.name,
      currentPct: r.current_pct,
    }));
  } catch {
    return null;
  }
}

export interface PersistResult {
  persisted: boolean;
  warnings: string[];
}

export interface MediaFiles {
  audio?: File | null;
  photo?: File | null;
}

export async function persistProcessedSubmission(
  client: SupabaseClient,
  submission: ProcessedSubmission,
  files: MediaFiles = {},
  projectId: string = DEMO_PROJECT_ID,
): Promise<PersistResult> {
  const warnings: string[] = [];
  try {
    const project = await loadProject(client, projectId);
    const orgId = project.organization_id;
    const basePath = `${orgId}/${projectId}/${submission.id}`;

    const upload = async (file: File | null | undefined): Promise<string | null> => {
      if (!file) return null;
      const path = `${basePath}/${file.name.replace(/[^\w.-]+/g, "_")}`;
      const { error } = await client.storage
        .from(MEDIA_BUCKET)
        .upload(path, file, { contentType: file.type || undefined, upsert: true });
      if (error) {
        warnings.push(`storage: ${error.message}`);
        return null;
      }
      return path;
    };
    const [audioPath, photoPath] = await Promise.all([upload(files.audio), upload(files.photo)]);

    const { data: inserted, error: insertError } = await client
      .from("submissions")
      .insert({
        organization_id: orgId,
        project_id: projectId,
        ref: submission.id,
        status: "pending",
        locale: submission.locale,
        title: submission.title,
        transcript: submission.transcript,
        audio_path: audioPath,
        photo_path: photoPath,
        confidence: submission.confidence,
        model: submission.model,
        transcription_model: submission.transcriptionModel,
        mode: submission.mode,
        latency_ms: submission.latencyMs,
        cost_usd: submission.costUsd,
        submitter_name: submission.submitterName,
        extraction: {
          rationale: submission.rationale,
          alerts: submission.alerts,
          guardrails: submission.guardrails,
          warnings: submission.warnings,
        },
      })
      .select("id")
      .single();
    if (insertError || !inserted) throw new Error(insertError?.message ?? "insert failed");
    const submissionUuid = z.object({ id: z.string() }).parse(inserted).id;

    const budgetRows = await loadBudgetRows(client, projectId);
    const uuidByRef = new Map(budgetRows.map((r) => [r.ref, r.id]));
    const changeRows = submission.changes
      .filter((c) => uuidByRef.has(c.budgetItemId))
      .map((c) => ({
        organization_id: orgId,
        submission_id: submissionUuid,
        budget_item_id: uuidByRef.get(c.budgetItemId),
        previous_pct: c.previousPct,
        proposed_pct: c.proposedPct,
        reported_pct: c.reportedPct,
        evidence_quote: c.evidenceQuote,
        rationale: c.rationale,
        confidence: c.confidence,
      }));
    if (changeRows.length > 0) {
      const { error } = await client.from("proposed_changes").insert(changeRows);
      if (error) warnings.push(`proposed_changes: ${error.message}`);
    }

    const { error: auditError } = await client.from("audit_logs").insert({
      organization_id: orgId,
      project_id: projectId,
      actor: submission.submitterName,
      action: "submission_processed",
      target_type: "submission",
      target_id: submission.id,
      before: null,
      after: { changes: submission.changes, alerts: submission.alerts },
      model: submission.model,
      latency_ms: submission.latencyMs,
      cost_usd: submission.costUsd,
    });
    if (auditError) warnings.push(`audit_logs: ${auditError.message}`);

    return { persisted: true, warnings };
  } catch (err) {
    warnings.push(`supabase: ${errorMessage(err)}`);
    return { persisted: false, warnings };
  }
}

const SubmissionRowSchema = z.object({
  id: z.string(),
  status: z.string(),
  model: z.string().nullable(),
  latency_ms: z.coerce.number().nullable(),
  cost_usd: z.coerce.number().nullable(),
  extraction: z
    .object({
      alerts: z
        .array(
          z.object({
            type: z.string(),
            severity: z.string(),
            message: z.string(),
            budgetItemId: z.string().nullable(),
          }),
        )
        .optional(),
    })
    .passthrough()
    .nullable(),
});

export async function persistDecision(
  client: SupabaseClient,
  submissionRef: string,
  decision: DecisionRequest,
  actor: string,
  projectId: string = DEMO_PROJECT_ID,
): Promise<PersistResult> {
  const warnings: string[] = [];
  try {
    const project = await loadProject(client, projectId);
    const orgId = project.organization_id;
    const { data, error } = await client
      .from("submissions")
      .select("id, status, model, latency_ms, cost_usd, extraction")
      .eq("project_id", projectId)
      .eq("ref", submissionRef)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) {
      return { persisted: false, warnings: [`submission ${submissionRef} not found in Supabase (browser-only demo item)`] };
    }
    const row = SubmissionRowSchema.parse(data);
    if (row.status !== "pending") {
      return { persisted: false, warnings: [`submission ${submissionRef} already ${row.status}`] };
    }

    const status = decision.decision === "approve" ? "approved" : decision.decision === "edit" ? "edited" : "rejected";
    const now = new Date().toISOString();
    const { error: updateError } = await client
      .from("submissions")
      .update({ status, decided_at: now, decided_by: actor, decision_note: decision.note ?? null })
      .eq("id", row.id);
    if (updateError) throw new Error(updateError.message);

    const budgetRows = await loadBudgetRows(client, projectId);
    const rowByRef = new Map(budgetRows.map((r) => [r.ref, r]));

    if (decision.decision !== "reject") {
      for (const change of decision.changes ?? []) {
        const budget = rowByRef.get(change.budgetItemId);
        if (!budget) continue;
        const [{ error: changeError }, { error: budgetError }] = await Promise.all([
          client
            .from("proposed_changes")
            .update({ final_pct: change.finalPct })
            .eq("submission_id", row.id)
            .eq("budget_item_id", budget.id),
          client.from("budget_items").update({ current_pct: change.finalPct }).eq("id", budget.id),
        ]);
        if (changeError) warnings.push(`proposed_changes: ${changeError.message}`);
        if (budgetError) warnings.push(`budget_items: ${budgetError.message}`);
      }
      const alerts = row.extraction?.alerts ?? [];
      if (alerts.length > 0) {
        const { error: alertError } = await client.from("alerts").insert(
          alerts.map((a) => ({
            organization_id: orgId,
            project_id: projectId,
            submission_id: row.id,
            budget_item_id: a.budgetItemId ? (rowByRef.get(a.budgetItemId)?.id ?? null) : null,
            type: a.type,
            severity: a.severity,
            message: a.message,
            status: "open",
          })),
        );
        if (alertError) warnings.push(`alerts: ${alertError.message}`);
      }
    }

    const { error: auditError } = await client.from("audit_logs").insert({
      organization_id: orgId,
      project_id: projectId,
      actor,
      action: decision.decision,
      target_type: "submission",
      target_id: submissionRef,
      before: { changes: (decision.changes ?? []).map((c) => ({ budgetItemId: c.budgetItemId, pct: c.previousPct })) },
      after: {
        status,
        note: decision.note ?? null,
        changes: (decision.changes ?? []).map((c) => ({
          budgetItemId: c.budgetItemId,
          proposedPct: c.proposedPct,
          pct: decision.decision === "reject" ? c.previousPct : c.finalPct,
        })),
      },
      model: row.model,
      latency_ms: row.latency_ms,
      cost_usd: row.cost_usd,
    });
    if (auditError) warnings.push(`audit_logs: ${auditError.message}`);

    return { persisted: true, warnings };
  } catch (err) {
    warnings.push(`supabase: ${errorMessage(err)}`);
    return { persisted: false, warnings };
  }
}
