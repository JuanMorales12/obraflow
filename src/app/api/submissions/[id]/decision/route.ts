import { DEMO_REVIEWER } from "@/lib/demo-data";
import { DecisionRequestSchema } from "@/lib/ai/schema";
import { canWriteToSupabase, getSupabaseServerClient, persistDecision } from "@/lib/supabase/server";

/**
 * POST /api/submissions/[id]/decision
 * Body: { decision: "approve" | "edit" | "reject", changes?, note?, actor? }
 *
 * Persists to Supabase when SUPABASE_SERVICE_ROLE_KEY is configured; otherwise
 * returns a demo acknowledgement. Never fails because env vars are missing.
 */

const ID_PATTERN = /^[A-Za-z0-9_-]{3,64}$/;

function errorResponse(status: number, code: string, message: string) {
  return Response.json({ ok: false, error: { code, message } }, { status });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await params;
  if (!ID_PATTERN.test(id)) {
    return errorResponse(400, "invalid_id", "Submission id must be 3–64 letters, digits, dashes or underscores.");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse(400, "invalid_json", "Request body is not valid JSON.");
  }

  const parsed = DecisionRequestSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return errorResponse(400, "invalid_request", `${issue?.path.join(".") || "body"}: ${issue?.message ?? "invalid"}`);
  }

  const decision = parsed.data;
  const actor = decision.actor ?? DEMO_REVIEWER;
  const receivedAt = new Date().toISOString();

  const client = canWriteToSupabase() ? getSupabaseServerClient() : null;
  if (!client) {
    return Response.json({
      ok: true,
      mode: "demo-simulated",
      persisted: false,
      submissionId: id,
      decision: decision.decision,
      receivedAt,
      warnings: [],
    });
  }

  try {
    const result = await persistDecision(client, id, decision, actor);
    return Response.json({
      ok: true,
      mode: "live",
      persisted: result.persisted,
      submissionId: id,
      decision: decision.decision,
      receivedAt,
      warnings: result.warnings,
    });
  } catch (err) {
    console.error("[decision] persistence failed", err);
    return Response.json({
      ok: true,
      mode: "live",
      persisted: false,
      submissionId: id,
      decision: decision.decision,
      receivedAt,
      warnings: ["Supabase persistence failed; decision kept in the browser session only."],
    });
  }
}
