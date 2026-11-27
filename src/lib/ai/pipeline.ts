import { SIMULATED_TRANSCRIPTS } from "../demo-data";
import { budgetItemName } from "../i18n";
import { clampPct, roundPct } from "../format";
import type { Guardrail, Locale, PipelineBudgetItem } from "../types";
import { evaluateGuardrails, guardrailMessage, quoteAppearsIn, requiresMandatoryReview } from "./guardrails";
import { hasUnmappedPercentage, LOCAL_PARSER_MODEL, parseFieldNoteLocally } from "./local-parser";
import {
  extractWithGemini,
  extractWithOpenRouter,
  transcribeWithGemini,
  transcribeWithGroq,
  type AudioPayload,
} from "./providers";
import {
  ProcessedSubmissionSchema,
  type ModelExtraction,
  type ProcessedAlert,
  type ProcessedSubmission,
  type ProposedChange,
} from "./schema";

/**
 * processSubmission: audio/text → transcript → structured extraction →
 * guardrails. Live providers are used when their keys exist; otherwise (or on
 * any provider failure) the deterministic local parser takes over so the demo
 * never fails.
 */

export interface PipelineEnv {
  GROQ_API_KEY?: string;
  OPENROUTER_API_KEY?: string;
  OPENROUTER_MODEL?: string;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
}

export interface PhotoInput {
  fileName: string;
  mimeType: string | null;
  sizeBytes: number | null;
  url: string | null;
}

export interface ProcessSubmissionInput {
  text?: string | null;
  audio?: AudioPayload | Blob | null;
  photo?: PhotoInput | null;
  locale: Locale;
  budgetItems: PipelineBudgetItem[];
  submissionId?: string;
  submitterName?: string;
  env?: PipelineEnv;
  fetchImpl?: typeof fetch;
  /** Skip every provider (used by `npm run eval -- --dry-run`). */
  forceLocal?: boolean;
}

export const DEFAULT_OPENROUTER_MODEL = "deepseek/deepseek-v4.1-flash";
export const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash-lite";

export function readPipelineEnv(source: Record<string, string | undefined> = process.env): PipelineEnv {
  const clean = (v: string | undefined) => (v && v.trim().length > 0 ? v.trim() : undefined);
  return {
    GROQ_API_KEY: clean(source.GROQ_API_KEY),
    OPENROUTER_API_KEY: clean(source.OPENROUTER_API_KEY),
    OPENROUTER_MODEL: clean(source.OPENROUTER_MODEL),
    GEMINI_API_KEY: clean(source.GEMINI_API_KEY),
    GEMINI_MODEL: clean(source.GEMINI_MODEL),
  };
}

export function hasLiveExtractionKeys(env: PipelineEnv = readPipelineEnv()): boolean {
  return Boolean(env.OPENROUTER_API_KEY || env.GEMINI_API_KEY);
}

function generateSubmissionId(): string {
  return `SUB-${String(Math.floor(2000 + Math.random() * 7999)).padStart(4, "0")}`;
}

async function toAudioPayload(audio: AudioPayload | Blob): Promise<AudioPayload> {
  if (audio instanceof Blob) {
    const fileName = "name" in audio && typeof audio.name === "string" ? audio.name : "field-note.webm";
    return {
      data: await audio.arrayBuffer(),
      fileName,
      mimeType: audio.type || "application/octet-stream",
      sizeBytes: audio.size,
    };
  }
  return audio;
}

function pickSimulatedTranscript(locale: Locale, audio: AudioPayload): string {
  const options = SIMULATED_TRANSCRIPTS[locale];
  let hash = audio.sizeBytes;
  for (const ch of audio.fileName) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return options[hash % options.length];
}

function round(value: number, digits: number): number {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}

interface PostProcessResult {
  changes: ProposedChange[];
  alerts: ProcessedAlert[];
  guardrails: Guardrail[];
}

/** Validate IDs, clamp ranges, verify quotes and run guardrails. */
export function applyGuardrails(
  extraction: ModelExtraction,
  ctx: {
    submissionId: string;
    transcript: string;
    locale: Locale;
    budgetItems: PipelineBudgetItem[];
    extraGuardrails?: Guardrail[];
  },
): PostProcessResult {
  const { locale, budgetItems, transcript, submissionId } = ctx;
  const byId = new Map(budgetItems.map((b) => [b.id, b]));
  const staticGuardrails: Guardrail[] = [...(ctx.extraGuardrails ?? [])];
  const changes: ProposedChange[] = [];
  const seen = new Set<string>();

  extraction.progressUpdates.forEach((update, index) => {
    const id = update.budgetItemId.trim();
    const item = byId.get(id);
    if (!item) {
      staticGuardrails.push({
        code: "unknown_budget_item",
        severity: "review",
        message: guardrailMessage("unknown_budget_item", locale, { value: id }),
      });
      return;
    }
    if (seen.has(id)) return;
    seen.add(id);

    const raw = update.proposedPct;
    if (!quoteAppearsIn(update.evidenceQuote, transcript)) {
      staticGuardrails.push({
        code: "missing_evidence",
        severity: "review",
        message: guardrailMessage("missing_evidence", locale, { item: budgetItemName(item, locale) }),
        budgetItemId: id,
      });
    }
    changes.push({
      id: `${submissionId}-c${index + 1}`,
      budgetItemId: id,
      previousPct: roundPct(clampPct(item.currentPct)),
      proposedPct: roundPct(clampPct(raw)),
      reportedPct: update.explicitPercentage ? roundPct(raw) : null,
      evidenceQuote: update.evidenceQuote,
      rationale: update.rationale,
      confidence: round(Math.min(1, Math.max(0, update.confidence)), 2),
    });
  });

  const alerts: ProcessedAlert[] = extraction.alerts.map((alert, index) => ({
    id: `${submissionId}-a${index + 1}`,
    type: alert.type,
    severity: alert.severity,
    message: alert.message,
    budgetItemId: alert.budgetItemId && byId.has(alert.budgetItemId) ? alert.budgetItemId : null,
    evidenceQuote: alert.evidenceQuote,
  }));

  const dynamic = evaluateGuardrails({
    changes: changes.map((c) => ({
      budgetItemId: c.budgetItemId,
      previousPct: c.previousPct,
      proposedPct: c.proposedPct,
      reportedPct: c.reportedPct,
      confidence: c.confidence,
    })),
    alerts,
    confidence: extraction.confidence,
    locale,
    budgetItems,
  });

  return { changes, alerts, guardrails: [...staticGuardrails, ...dynamic] };
}

export async function processSubmission(input: ProcessSubmissionInput): Promise<ProcessedSubmission> {
  const started = Date.now();
  const env = input.env ?? readPipelineEnv();
  const fetchImpl = input.fetchImpl ?? fetch;
  const locale = input.locale;
  const submissionId = input.submissionId ?? generateSubmissionId();
  const warnings: string[] = [];
  const infoGuardrails: Guardrail[] = [];
  let costUsd = 0;

  const audio = input.audio ? await toAudioPayload(input.audio) : null;
  const typedText = input.text?.trim() ?? "";

  /* 1. Transcript ---------------------------------------------------------- */
  let transcript = typedText;
  let transcriptionModel: string | null = null;
  let transcriptIsReal = true;
  let audioDurationSec: number | null = null;

  if (audio) {
    let transcribed = false;
    if (!input.forceLocal && env.GROQ_API_KEY) {
      try {
        const result = await transcribeWithGroq(audio, env.GROQ_API_KEY, fetchImpl);
        transcript = result.text;
        transcriptionModel = result.model;
        audioDurationSec = result.durationSec;
        costUsd += result.costUsd;
        transcribed = true;
      } catch (err) {
        warnings.push(err instanceof Error ? err.message : "Groq transcription failed");
      }
    }
    if (!transcribed && !input.forceLocal && env.GEMINI_API_KEY) {
      try {
        const result = await transcribeWithGemini(
          audio,
          env.GEMINI_API_KEY,
          env.GEMINI_MODEL ?? DEFAULT_GEMINI_MODEL,
          fetchImpl,
        );
        transcript = result.text;
        transcriptionModel = result.model;
        costUsd += result.costUsd;
        transcribed = true;
      } catch (err) {
        warnings.push(err instanceof Error ? err.message : "Gemini transcription failed");
      }
    }
    if (!transcribed) {
      if (typedText) {
        transcript = typedText;
        transcriptionModel = "typed-text";
        warnings.push(
          locale === "es"
            ? "Sin transcripción disponible: se usó el texto escrito junto al audio."
            : "No transcription available: used the text typed alongside the audio.",
        );
      } else {
        transcript = pickSimulatedTranscript(locale, audio);
        transcriptionModel = "simulated";
        transcriptIsReal = false;
        infoGuardrails.push({
          code: "simulated_transcript",
          severity: "info",
          message: guardrailMessage("simulated_transcript", locale, {}),
        });
        warnings.push(
          locale === "es"
            ? "Transcripción simulada: configurá GROQ_API_KEY o GEMINI_API_KEY para transcribir audios reales."
            : "Simulated transcript: set GROQ_API_KEY or GEMINI_API_KEY to transcribe real audio.",
        );
      }
    }
  }

  /* 2. Extraction ---------------------------------------------------------- */
  let extraction: ModelExtraction | null = null;
  let model = LOCAL_PARSER_MODEL;
  let liveExtraction = false;

  if (!input.forceLocal && transcript && env.OPENROUTER_API_KEY) {
    try {
      const result = await extractWithOpenRouter(
        transcript,
        input.budgetItems,
        locale,
        env.OPENROUTER_API_KEY,
        env.OPENROUTER_MODEL ?? DEFAULT_OPENROUTER_MODEL,
        fetchImpl,
      );
      extraction = result.extraction;
      model = result.model;
      costUsd += result.costUsd;
      liveExtraction = true;
    } catch (err) {
      warnings.push(err instanceof Error ? err.message : "OpenRouter extraction failed");
    }
  }
  if (!extraction && !input.forceLocal && transcript && env.GEMINI_API_KEY) {
    try {
      const result = await extractWithGemini(
        transcript,
        input.budgetItems,
        locale,
        env.GEMINI_API_KEY,
        env.GEMINI_MODEL ?? DEFAULT_GEMINI_MODEL,
        fetchImpl,
      );
      extraction = result.extraction;
      model = result.model;
      costUsd += result.costUsd;
      liveExtraction = true;
    } catch (err) {
      warnings.push(err instanceof Error ? err.message : "Gemini extraction failed");
    }
  }
  if (!extraction) {
    if (!input.forceLocal && hasLiveExtractionKeys(env)) {
      infoGuardrails.push({
        code: "provider_fallback",
        severity: "info",
        message: guardrailMessage("provider_fallback", locale, {}),
      });
    }
    extraction = parseFieldNoteLocally({ text: transcript, locale, budgetItems: input.budgetItems });
    if (hasUnmappedPercentage(transcript, input.budgetItems)) {
      infoGuardrails.push({
        code: "unmapped_scope",
        severity: "review",
        message: guardrailMessage("unmapped_scope", locale, {}),
      });
    }
  }

  /* 3. Guardrails ---------------------------------------------------------- */
  const { changes, alerts, guardrails } = applyGuardrails(extraction, {
    submissionId,
    transcript,
    locale,
    budgetItems: input.budgetItems,
    extraGuardrails: infoGuardrails,
  });

  const result: ProcessedSubmission = {
    id: submissionId,
    title: extraction.title,
    locale,
    createdAt: new Date().toISOString(),
    source: audio ? "audio" : "text",
    submitterName: input.submitterName ?? "Juan Morales",
    transcript,
    audio: audio
      ? {
          fileName: audio.fileName,
          mimeType: audio.mimeType,
          sizeBytes: audio.sizeBytes,
          durationSec: audioDurationSec,
        }
      : null,
    photo: input.photo ?? null,
    changes,
    alerts,
    confidence: round(extraction.confidence, 2),
    rationale: extraction.rationale,
    guardrails,
    mandatoryReview: requiresMandatoryReview(guardrails),
    model,
    transcriptionModel,
    mode: liveExtraction && transcriptIsReal ? "live" : "demo-simulated",
    latencyMs: Date.now() - started,
    costUsd: round(costUsd, 6),
    warnings,
  };

  return ProcessedSubmissionSchema.parse(result);
}
