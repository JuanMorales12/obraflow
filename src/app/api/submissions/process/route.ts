import { DEMO_BUDGET_ITEMS, DEMO_SUBMISSIONS } from "@/lib/demo-data";
import { isLocale } from "@/lib/i18n";
import { processSubmission, type PhotoInput } from "@/lib/ai/pipeline";
import {
  AUDIO_EXTENSIONS,
  AUDIO_MIME_TYPES,
  MAX_AUDIO_BYTES,
  MAX_PHOTO_BYTES,
  ProcessTextRequestSchema,
  SUBMISSION_REF_PATTERN,
} from "@/lib/ai/schema";
import { deriveCurrentPcts, toPipelineBudgetItems } from "@/lib/progress";
import {
  canWriteToSupabase,
  getSupabaseServerClient,
  loadBudgetItemsFromSupabase,
  persistProcessedSubmission,
} from "@/lib/supabase/server";
import type { Locale, PipelineBudgetItem } from "@/lib/types";

/**
 * POST /api/submissions/process
 *
 * multipart/form-data: audio (file), photo (file, optional), text (optional), locale, clientRef
 * application/json:    { text, locale, photoUrl?, submitterName?, clientRef? }
 *
 * Always answers with structured JSON. Missing API keys or provider failures
 * fall back to the deterministic local parser (mode: "demo-simulated").
 */

function errorResponse(status: number, code: string, message: string) {
  return Response.json({ ok: false, error: { code, message } }, { status });
}

function isAllowedAudio(file: File): boolean {
  const name = file.name.toLowerCase();
  const extOk = AUDIO_EXTENSIONS.some((ext) => name.endsWith(ext));
  const mimeOk = (AUDIO_MIME_TYPES as readonly string[]).includes(file.type.toLowerCase());
  return extOk || mimeOk;
}

async function resolveBudgetItems(): Promise<PipelineBudgetItem[]> {
  const client = getSupabaseServerClient();
  if (client) {
    const fromDb = await loadBudgetItemsFromSupabase(client);
    if (fromDb) return fromDb;
  }
  return toPipelineBudgetItems(DEMO_BUDGET_ITEMS, deriveCurrentPcts(DEMO_BUDGET_ITEMS, DEMO_SUBMISSIONS));
}

interface ParsedRequest {
  text: string | null;
  locale: Locale;
  audio: File | null;
  photoFile: File | null;
  photo: PhotoInput | null;
  submitterName?: string;
  clientRef?: string;
}

async function parseRequest(request: Request): Promise<ParsedRequest | Response> {
  const contentType = request.headers.get("content-type") ?? "";

  if (contentType.includes("multipart/form-data")) {
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return errorResponse(400, "invalid_form", "Could not read multipart form data.");
    }
    const audioEntry = form.get("audio");
    const photoEntry = form.get("photo");
    const textEntry = form.get("text");
    const localeEntry = form.get("locale");
    const refEntry = form.get("clientRef");

    const audio = audioEntry instanceof File && audioEntry.size > 0 ? audioEntry : null;
    const photoFile = photoEntry instanceof File && photoEntry.size > 0 ? photoEntry : null;
    const text = typeof textEntry === "string" && textEntry.trim().length > 0 ? textEntry.trim().slice(0, 4000) : null;

    if (audio) {
      if (!isAllowedAudio(audio)) {
        return errorResponse(415, "unsupported_audio", `Unsupported audio. Use ${AUDIO_EXTENSIONS.join(", ")}.`);
      }
      if (audio.size > MAX_AUDIO_BYTES) {
        return errorResponse(413, "audio_too_large", "Audio files are limited to 20 MB.");
      }
    }
    if (photoFile) {
      if (!photoFile.type.startsWith("image/")) {
        return errorResponse(415, "unsupported_photo", "The photo must be an image file.");
      }
      if (photoFile.size > MAX_PHOTO_BYTES) {
        return errorResponse(413, "photo_too_large", "Photos are limited to 10 MB.");
      }
    }
    if (!audio && !text) {
      return errorResponse(400, "missing_input", "Send an audio file or a text field note.");
    }
    return {
      text,
      locale: isLocale(localeEntry) ? localeEntry : "en",
      audio,
      photoFile,
      photo: photoFile
        ? { fileName: photoFile.name, mimeType: photoFile.type || null, sizeBytes: photoFile.size, url: null }
        : null,
      clientRef: typeof refEntry === "string" && SUBMISSION_REF_PATTERN.test(refEntry) ? refEntry : undefined,
    };
  }

  if (contentType.includes("application/json")) {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return errorResponse(400, "invalid_json", "Request body is not valid JSON.");
    }
    const parsed = ProcessTextRequestSchema.safeParse(body);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return errorResponse(400, "invalid_request", `${issue?.path.join(".") || "body"}: ${issue?.message ?? "invalid"}`);
    }
    const { text, locale, photoUrl, submitterName, clientRef } = parsed.data;
    return {
      text,
      locale,
      audio: null,
      photoFile: null,
      photo: photoUrl
        ? {
            fileName: decodeURIComponent(new URL(photoUrl).pathname.split("/").pop() || "photo"),
            mimeType: null,
            sizeBytes: null,
            url: photoUrl,
          }
        : null,
      submitterName,
      clientRef,
    };
  }

  return errorResponse(415, "unsupported_content_type", "Use multipart/form-data (audio) or application/json (text).");
}

export async function POST(request: Request): Promise<Response> {
  const parsed = await parseRequest(request);
  if (parsed instanceof Response) return parsed;

  try {
    const budgetItems = await resolveBudgetItems();
    const submission = await processSubmission({
      text: parsed.text,
      audio: parsed.audio,
      photo: parsed.photo,
      locale: parsed.locale,
      budgetItems,
      submissionId: parsed.clientRef,
      submitterName: parsed.submitterName,
    });

    let persisted = false;
    const client = canWriteToSupabase() ? getSupabaseServerClient() : null;
    if (client) {
      const result = await persistProcessedSubmission(client, submission, {
        audio: parsed.audio,
        photo: parsed.photoFile,
      });
      persisted = result.persisted;
      submission.warnings.push(...result.warnings);
    }

    return Response.json({ ok: true, submission, persisted });
  } catch (err) {
    console.error("[process] pipeline failed", err);
    return errorResponse(
      422,
      "processing_failed",
      "The field note could not be processed. Try again or send it as text.",
    );
  }
}
