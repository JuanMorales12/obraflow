import { z } from "zod";

/**
 * Strict Zod schemas for everything that crosses a trust boundary:
 * model output, API requests and API responses.
 */

export const LocaleSchema = z.enum(["en", "es"]);
export const ModeSchema = z.enum(["live", "demo-simulated"]);

export const ALERT_TYPES = [
  "material_shortage",
  "schedule_delay",
  "quality_issue",
  "safety",
  "other",
] as const;
export const AlertTypeSchema = z.enum(ALERT_TYPES);
export const SeveritySchema = z.enum(["low", "medium", "high"]);

export const GUARDRAIL_CODES = [
  "low_confidence",
  "negative_delta",
  "out_of_range",
  "no_explicit_percentage",
  "unknown_budget_item",
  "unmapped_scope",
  "missing_evidence",
  "no_progress_detected",
  "material_shortage",
  "simulated_transcript",
  "provider_fallback",
] as const;

/** Guardrails that depend on live project state and are recomputed in the UI. */
export const DYNAMIC_GUARDRAIL_CODES = [
  "low_confidence",
  "negative_delta",
  "out_of_range",
  "no_explicit_percentage",
  "no_progress_detected",
  "material_shortage",
] as const;

export const CONFIDENCE_THRESHOLD = 0.75;

/* -------------------------------------------------------------------------- */
/* Model output                                                               */
/* -------------------------------------------------------------------------- */

export const ModelProgressUpdateSchema = z
  .object({
    budgetItemId: z.string().min(1),
    proposedPct: z.number().finite(),
    explicitPercentage: z.boolean(),
    evidenceQuote: z.string().min(1),
    rationale: z.string(),
    confidence: z.number().min(0).max(1),
  })
  .strict();

export const ModelAlertSchema = z
  .object({
    type: AlertTypeSchema,
    message: z.string().min(1),
    budgetItemId: z.string().nullable(),
    severity: SeveritySchema,
    evidenceQuote: z.string().nullable(),
  })
  .strict();

export const ModelExtractionSchema = z
  .object({
    title: z.string().min(1).max(160),
    progressUpdates: z.array(ModelProgressUpdateSchema).max(12),
    alerts: z.array(ModelAlertSchema).max(12),
    confidence: z.number().min(0).max(1),
    rationale: z.string(),
  })
  .strict();

export type ModelProgressUpdate = z.infer<typeof ModelProgressUpdateSchema>;
export type ModelAlert = z.infer<typeof ModelAlertSchema>;
export type ModelExtraction = z.infer<typeof ModelExtractionSchema>;

/**
 * JSON Schema handed to providers that support structured output. Written by
 * hand so it stays compatible with OpenAI-style strict mode (every property
 * required, nullable instead of optional, no additional properties).
 */
export const EXTRACTION_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "progressUpdates", "alerts", "confidence", "rationale"],
  properties: {
    title: { type: "string", description: "Short sentence-case summary, max 60 chars." },
    progressUpdates: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "budgetItemId",
          "proposedPct",
          "explicitPercentage",
          "evidenceQuote",
          "rationale",
          "confidence",
        ],
        properties: {
          budgetItemId: { type: "string" },
          proposedPct: { type: "number" },
          explicitPercentage: { type: "boolean" },
          evidenceQuote: { type: "string" },
          rationale: { type: "string" },
          confidence: { type: "number" },
        },
      },
    },
    alerts: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["type", "message", "budgetItemId", "severity", "evidenceQuote"],
        properties: {
          type: { type: "string", enum: [...ALERT_TYPES] },
          message: { type: "string" },
          budgetItemId: { type: ["string", "null"] },
          severity: { type: "string", enum: ["low", "medium", "high"] },
          evidenceQuote: { type: ["string", "null"] },
        },
      },
    },
    confidence: { type: "number" },
    rationale: { type: "string" },
  },
} as const;

/* -------------------------------------------------------------------------- */
/* Processed submission (pipeline output / API response)                      */
/* -------------------------------------------------------------------------- */

export const GuardrailSchema = z
  .object({
    code: z.enum(GUARDRAIL_CODES),
    severity: z.enum(["review", "info"]),
    message: z.string(),
    budgetItemId: z.string().optional(),
    value: z.number().optional(),
  })
  .strict();

export const ProposedChangeSchema = z
  .object({
    id: z.string().min(1),
    budgetItemId: z.string().min(1),
    previousPct: z.number().min(0).max(100),
    proposedPct: z.number().min(0).max(100),
    reportedPct: z.number().nullable(),
    evidenceQuote: z.string(),
    rationale: z.string(),
    confidence: z.number().min(0).max(1),
  })
  .strict();

export const ProcessedAlertSchema = z
  .object({
    id: z.string().min(1),
    type: AlertTypeSchema,
    severity: SeveritySchema,
    message: z.string().min(1),
    budgetItemId: z.string().nullable(),
    evidenceQuote: z.string().nullable(),
  })
  .strict();

export const ProcessedSubmissionSchema = z
  .object({
    id: z.string().min(1),
    title: z.string().min(1),
    locale: LocaleSchema,
    createdAt: z.string(),
    source: z.enum(["audio", "text"]),
    submitterName: z.string(),
    transcript: z.string(),
    audio: z
      .object({
        fileName: z.string(),
        mimeType: z.string(),
        sizeBytes: z.number().int().nonnegative(),
        durationSec: z.number().nullable(),
      })
      .strict()
      .nullable(),
    photo: z
      .object({
        fileName: z.string(),
        mimeType: z.string().nullable(),
        sizeBytes: z.number().int().nonnegative().nullable(),
        url: z.string().nullable(),
      })
      .strict()
      .nullable(),
    changes: z.array(ProposedChangeSchema),
    alerts: z.array(ProcessedAlertSchema),
    confidence: z.number().min(0).max(1),
    rationale: z.string(),
    guardrails: z.array(GuardrailSchema),
    mandatoryReview: z.boolean(),
    model: z.string(),
    transcriptionModel: z.string().nullable(),
    mode: ModeSchema,
    latencyMs: z.number().nonnegative(),
    costUsd: z.number().nonnegative(),
    warnings: z.array(z.string()),
  })
  .strict();

export type ProcessedSubmission = z.infer<typeof ProcessedSubmissionSchema>;
export type ProposedChange = z.infer<typeof ProposedChangeSchema>;
export type ProcessedAlert = z.infer<typeof ProcessedAlertSchema>;

export const ApiErrorSchema = z
  .object({
    code: z.string(),
    message: z.string(),
  })
  .strict();

export const ProcessResponseSchema = z.discriminatedUnion("ok", [
  z.object({
    ok: z.literal(true),
    submission: ProcessedSubmissionSchema,
    persisted: z.boolean(),
  }),
  z.object({ ok: z.literal(false), error: ApiErrorSchema }),
]);

export type ProcessResponse = z.infer<typeof ProcessResponseSchema>;

/* -------------------------------------------------------------------------- */
/* API requests                                                               */
/* -------------------------------------------------------------------------- */

export const SUBMISSION_REF_PATTERN = /^SUB-\d{4}$/;

export const ProcessTextRequestSchema = z
  .object({
    text: z.string().trim().min(3, "Text must be at least 3 characters").max(4000),
    locale: LocaleSchema.default("en"),
    photoUrl: z.string().url().optional(),
    submitterName: z.string().trim().min(1).max(80).optional(),
    clientRef: z.string().regex(SUBMISSION_REF_PATTERN).optional(),
  })
  .strict();

export type ProcessTextRequest = z.infer<typeof ProcessTextRequestSchema>;

export const AUDIO_EXTENSIONS = [".mp3", ".wav", ".m4a", ".ogg", ".webm"] as const;
export const AUDIO_MIME_TYPES = [
  "audio/mpeg",
  "audio/mp3",
  "audio/wav",
  "audio/x-wav",
  "audio/wave",
  "audio/mp4",
  "audio/x-m4a",
  "audio/m4a",
  "audio/aac",
  "audio/ogg",
  "audio/webm",
  "video/webm",
] as const;
export const MAX_AUDIO_BYTES = 20 * 1024 * 1024;
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

export const DecisionChangeSchema = z
  .object({
    budgetItemId: z.string().min(1),
    previousPct: z.number().min(0).max(100),
    proposedPct: z.number().min(0).max(100),
    finalPct: z.number().min(0).max(100),
  })
  .strict();

export const DecisionRequestSchema = z
  .object({
    decision: z.enum(["approve", "edit", "reject"]),
    changes: z.array(DecisionChangeSchema).max(20).optional(),
    note: z.string().trim().max(500).optional(),
    actor: z.string().trim().min(1).max(80).optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.decision === "edit" && (!value.changes || value.changes.length === 0)) {
      ctx.addIssue({
        code: "custom",
        path: ["changes"],
        message: "An edit decision must include the edited changes",
      });
    }
  });

export type DecisionRequest = z.infer<typeof DecisionRequestSchema>;

export const DecisionResponseSchema = z.discriminatedUnion("ok", [
  z.object({
    ok: z.literal(true),
    mode: ModeSchema,
    persisted: z.boolean(),
    submissionId: z.string(),
    decision: z.enum(["approve", "edit", "reject"]),
    receivedAt: z.string(),
    warnings: z.array(z.string()),
  }),
  z.object({ ok: z.literal(false), error: ApiErrorSchema }),
]);

export type DecisionResponse = z.infer<typeof DecisionResponseSchema>;
