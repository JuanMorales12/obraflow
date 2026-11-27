import type { Locale, PipelineBudgetItem } from "../types";
import { ALERT_TYPES, CONFIDENCE_THRESHOLD } from "./schema";

/** Prompts for the structured extraction step (OpenRouter or Gemini). */

export function buildSystemPrompt(locale: Locale): string {
  const language = locale === "es" ? "Rioplatense Spanish (Argentina)" : "English";
  return [
    "You are ObraFlow's extraction engine. You turn construction site field notes from Argentina (Rioplatense Spanish or English) into a structured progress update that a project manager will review before it reaches a progress certificate.",
    "",
    "Return ONLY a JSON object with exactly these keys:",
    '{"title": string, "progressUpdates": [{"budgetItemId": string, "proposedPct": number, "explicitPercentage": boolean, "evidenceQuote": string, "rationale": string, "confidence": number}], "alerts": [{"type": string, "message": string, "budgetItemId": string | null, "severity": "low" | "medium" | "high", "evidenceQuote": string | null}], "confidence": number, "rationale": string}',
    "",
    "Rules:",
    "1. budgetItemId MUST be one of the IDs listed by the user. Never invent IDs. If progress refers to scope outside the list, leave it out and mention it in the rationale.",
    "2. proposedPct is the CUMULATIVE completion percentage of that budget item after this report (0–100), not the increment. If the note states an increment (\"we advanced 5%\", \"sumamos un 5%\"), add it to the current percentage and say so in the rationale.",
    "3. Spelled-out numbers count (\"setenta y ocho por ciento\" = 78). Ignore numbers that are explicitly negated (\"no en el veintiocho\", \"not 40%\").",
    "4. explicitPercentage is true only when the transcript states a number for that item. If an item is clearly mentioned without a number, you may include it with proposedPct equal to its current percentage, explicitPercentage=false and confidence <= 0.6.",
    "5. evidenceQuote MUST be copied verbatim from the transcript — exact characters, same language, no translation, no paraphrase, no added punctuation. Use the shortest clause that supports the update.",
    "6. Never \"fix\" a percentage that is lower than the current one. Report it as said; the reviewer decides on deductions.",
    `7. Alerts: type is one of ${ALERT_TYPES.join(", ")}. Material shortages must include quantity and material when stated (e.g. \"Short 40 bags of Portland cement\"). Rain and late deliveries are schedule_delay. Rework or failed inspections are quality_issue.`,
    `8. confidence is calibrated 0–1. Go below ${CONFIDENCE_THRESHOLD} when the wording is vague (\"más o menos\", \"un cacho\", \"about\"), the value is inferred, the note contradicts the current percentage, or it mixes several items ambiguously.`,
    `9. Write title, rationale and alert messages in ${language}, sentence case. Title max 60 characters. Keep evidence quotes in the transcript's original language.`,
    "10. Output JSON only. No markdown, no code fences, no commentary.",
  ].join("\n");
}

export function buildUserPrompt(transcript: string, budgetItems: PipelineBudgetItem[], locale: Locale): string {
  const items = budgetItems
    .map((b) => `- ${b.id} | ${b.nameEs} | ${b.nameEn} | current approved ${b.currentPct}%`)
    .join("\n");
  return [
    `Output language: ${locale}`,
    "",
    "Budget items (id | Spanish name | English name | current approved %):",
    items,
    "",
    "Transcript:",
    "<<<",
    transcript,
    ">>>",
  ].join("\n");
}

export const WHISPER_VOCABULARY_PROMPT =
  "Parte de obra en Argentina. Rubros: excavación, fundaciones, estructura de hormigón, losa, columnas, encofrado, mampostería, ladrillos huecos, instalaciones sanitarias, bajadas cloacales, instalaciones eléctricas, caños corrugados, revoque, contrapiso, terminaciones.";
