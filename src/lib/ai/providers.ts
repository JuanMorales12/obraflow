import { z } from "zod";
import type { Locale, PipelineBudgetItem } from "../types";
import { buildSystemPrompt, buildUserPrompt, WHISPER_VOCABULARY_PROMPT } from "./prompt";
import {
  approxTokens,
  estimateTokenCostUsd,
  estimateWhisperCostUsd,
} from "./pricing";
import { EXTRACTION_JSON_SCHEMA, ModelExtractionSchema, type ModelExtraction } from "./schema";

/**
 * Thin, dependency-free provider clients (fetch only). Every function throws a
 * ProviderError on failure; the pipeline catches it and falls back to the
 * deterministic local parser.
 */

export class ProviderError extends Error {
  constructor(
    readonly provider: string,
    message: string,
  ) {
    super(`${provider}: ${message}`);
    this.name = "ProviderError";
  }
}

export interface AudioPayload {
  data: ArrayBuffer;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}

export interface TranscriptionResult {
  text: string;
  durationSec: number | null;
  model: string;
  costUsd: number;
}

export interface ExtractionResult {
  extraction: ModelExtraction;
  model: string;
  costUsd: number;
}

type FetchLike = typeof fetch;

const TRANSCRIBE_TIMEOUT_MS = 45_000;
const EXTRACT_TIMEOUT_MS = 30_000;

async function readErrorBody(res: Response): Promise<string> {
  try {
    return (await res.text()).slice(0, 300);
  } catch {
    return "";
  }
}

/** Accept raw JSON or JSON wrapped in markdown fences / surrounding text. */
export function parseJsonLoose(raw: string): unknown {
  const fenced = raw.replace(/^\s*```(?:json)?\s*/i, "").replace(/\s*```\s*$/, "");
  try {
    return JSON.parse(fenced);
  } catch {
    const start = fenced.indexOf("{");
    const end = fenced.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(fenced.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

function validateExtraction(provider: string, raw: string): ModelExtraction {
  const json = parseJsonLoose(raw);
  if (json === null) throw new ProviderError(provider, "model returned non-JSON output");
  const parsed = ModelExtractionSchema.safeParse(json);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new ProviderError(
      provider,
      `model output failed schema validation (${issue?.path.join(".") ?? "root"}: ${issue?.message ?? "invalid"})`,
    );
  }
  return parsed.data;
}

/* -------------------------------------------------------------------------- */
/* Groq Whisper                                                               */
/* -------------------------------------------------------------------------- */

const GroqTranscriptionSchema = z.object({
  text: z.string(),
  duration: z.number().optional(),
});

export async function transcribeWithGroq(
  audio: AudioPayload,
  apiKey: string,
  fetchImpl: FetchLike = fetch,
): Promise<TranscriptionResult> {
  const form = new FormData();
  form.append("file", new Blob([audio.data], { type: audio.mimeType }), audio.fileName);
  form.append("model", "whisper-large-v3-turbo");
  form.append("response_format", "verbose_json");
  form.append("temperature", "0");
  form.append("prompt", WHISPER_VOCABULARY_PROMPT);

  let res: Response;
  try {
    res = await fetchImpl("https://api.groq.com/openai/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
      signal: AbortSignal.timeout(TRANSCRIBE_TIMEOUT_MS),
    });
  } catch (err) {
    throw new ProviderError("groq", err instanceof Error ? err.message : "network error");
  }
  if (!res.ok) throw new ProviderError("groq", `HTTP ${res.status} ${await readErrorBody(res)}`);
  const parsed = GroqTranscriptionSchema.safeParse(await res.json());
  if (!parsed.success) throw new ProviderError("groq", "unexpected transcription payload");
  const durationSec = parsed.data.duration ?? null;
  return {
    text: parsed.data.text.trim(),
    durationSec,
    model: "groq/whisper-large-v3-turbo",
    costUsd: estimateWhisperCostUsd(durationSec),
  };
}

/* -------------------------------------------------------------------------- */
/* OpenRouter (OpenAI-compatible chat completions)                            */
/* -------------------------------------------------------------------------- */

const OpenRouterResponseSchema = z.object({
  model: z.string().optional(),
  choices: z
    .array(
      z.object({
        message: z.object({ content: z.string().nullable().optional() }),
      }),
    )
    .min(1),
  usage: z
    .object({
      prompt_tokens: z.number().optional(),
      completion_tokens: z.number().optional(),
      cost: z.number().optional(),
    })
    .optional(),
});

export async function extractWithOpenRouter(
  transcript: string,
  budgetItems: PipelineBudgetItem[],
  locale: Locale,
  apiKey: string,
  model: string,
  fetchImpl: FetchLike = fetch,
): Promise<ExtractionResult> {
  const messages = [
    { role: "system", content: buildSystemPrompt(locale) },
    { role: "user", content: buildUserPrompt(transcript, budgetItems, locale) },
  ];

  const call = async (responseFormat: Record<string, unknown>) => {
    try {
      return await fetchImpl("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model,
          messages,
          temperature: 0.1,
          response_format: responseFormat,
          usage: { include: true },
        }),
        signal: AbortSignal.timeout(EXTRACT_TIMEOUT_MS),
      });
    } catch (err) {
      throw new ProviderError("openrouter", err instanceof Error ? err.message : "network error");
    }
  };

  let res = await call({
    type: "json_schema",
    json_schema: { name: "field_note_extraction", strict: true, schema: EXTRACTION_JSON_SCHEMA },
  });
  // Some routed providers reject json_schema; retry once with plain JSON mode.
  if (res.status === 400 || res.status === 404 || res.status === 422) {
    res = await call({ type: "json_object" });
  }
  if (!res.ok) throw new ProviderError("openrouter", `HTTP ${res.status} ${await readErrorBody(res)}`);

  const parsed = OpenRouterResponseSchema.safeParse(await res.json());
  if (!parsed.success) throw new ProviderError("openrouter", "unexpected completion payload");
  const content = parsed.data.choices[0]?.message.content ?? "";
  const extraction = validateExtraction("openrouter", content);

  const usage = parsed.data.usage;
  const costUsd =
    usage?.cost ??
    estimateTokenCostUsd(
      model,
      usage?.prompt_tokens ?? approxTokens(messages.map((m) => m.content).join("\n")),
      usage?.completion_tokens ?? approxTokens(content),
    );
  return { extraction, model: `openrouter/${model}`, costUsd };
}

/* -------------------------------------------------------------------------- */
/* Google Gemini                                                              */
/* -------------------------------------------------------------------------- */

const GeminiResponseSchema = z.object({
  candidates: z
    .array(
      z.object({
        content: z
          .object({
            parts: z.array(z.object({ text: z.string().optional() })).optional(),
          })
          .optional(),
      }),
    )
    .optional(),
  usageMetadata: z
    .object({
      promptTokenCount: z.number().optional(),
      candidatesTokenCount: z.number().optional(),
    })
    .optional(),
});

async function callGemini(
  model: string,
  apiKey: string,
  body: Record<string, unknown>,
  fetchImpl: FetchLike,
  timeoutMs: number,
): Promise<{ text: string; inputTokens: number | null; outputTokens: number | null }> {
  let res: Response;
  try {
    res = await fetchImpl(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      },
    );
  } catch (err) {
    throw new ProviderError("gemini", err instanceof Error ? err.message : "network error");
  }
  if (!res.ok) throw new ProviderError("gemini", `HTTP ${res.status} ${await readErrorBody(res)}`);
  const parsed = GeminiResponseSchema.safeParse(await res.json());
  if (!parsed.success) throw new ProviderError("gemini", "unexpected response payload");
  const text = (parsed.data.candidates?.[0]?.content?.parts ?? [])
    .map((p) => p.text ?? "")
    .join("")
    .trim();
  if (!text) throw new ProviderError("gemini", "empty response");
  return {
    text,
    inputTokens: parsed.data.usageMetadata?.promptTokenCount ?? null,
    outputTokens: parsed.data.usageMetadata?.candidatesTokenCount ?? null,
  };
}

function toBase64(data: ArrayBuffer): string {
  return Buffer.from(data).toString("base64");
}

export async function transcribeWithGemini(
  audio: AudioPayload,
  apiKey: string,
  model: string,
  fetchImpl: FetchLike = fetch,
): Promise<TranscriptionResult> {
  const { text, inputTokens, outputTokens } = await callGemini(
    model,
    apiKey,
    {
      contents: [
        {
          role: "user",
          parts: [
            { inlineData: { mimeType: audio.mimeType || "audio/mpeg", data: toBase64(audio.data) } },
            {
              text: `Transcribe this construction site voice note verbatim in its original language. Return only the transcript text. Context: ${WHISPER_VOCABULARY_PROMPT}`,
            },
          ],
        },
      ],
      generationConfig: { temperature: 0 },
    },
    fetchImpl,
    TRANSCRIBE_TIMEOUT_MS,
  );
  return {
    text,
    durationSec: null,
    model: `google/${model}`,
    costUsd: estimateTokenCostUsd(model, inputTokens ?? 0, outputTokens ?? approxTokens(text)),
  };
}

export async function extractWithGemini(
  transcript: string,
  budgetItems: PipelineBudgetItem[],
  locale: Locale,
  apiKey: string,
  model: string,
  fetchImpl: FetchLike = fetch,
): Promise<ExtractionResult> {
  const userPrompt = buildUserPrompt(transcript, budgetItems, locale);
  const { text, inputTokens, outputTokens } = await callGemini(
    model,
    apiKey,
    {
      systemInstruction: { parts: [{ text: buildSystemPrompt(locale) }] },
      contents: [{ role: "user", parts: [{ text: userPrompt }] }],
      generationConfig: { temperature: 0.1, responseMimeType: "application/json" },
    },
    fetchImpl,
    EXTRACT_TIMEOUT_MS,
  );
  const extraction = validateExtraction("gemini", text);
  return {
    extraction,
    model: `google/${model}`,
    costUsd: estimateTokenCostUsd(
      model,
      inputTokens ?? approxTokens(userPrompt),
      outputTokens ?? approxTokens(text),
    ),
  };
}
