/**
 * Price hints used to estimate cost when a provider does not report it.
 * Illustrative USD figures — check each provider's pricing page before
 * relying on them for budgeting.
 */

export const GROQ_WHISPER_TURBO_USD_PER_AUDIO_HOUR = 0.04;
/** Groq bills a minimum of 10 seconds per request. */
export const GROQ_MIN_BILLED_SECONDS = 10;

interface TokenPrice {
  inputPerMillion: number;
  outputPerMillion: number;
}

const TOKEN_PRICES: Record<string, TokenPrice> = {
  "deepseek/deepseek-v4.1-flash": { inputPerMillion: 0.1, outputPerMillion: 0.4 },
  "gemini-2.5-flash-lite": { inputPerMillion: 0.1, outputPerMillion: 0.4 },
  "qwen/qwen3.8-flash": { inputPerMillion: 0.12, outputPerMillion: 0.5 },
};

const DEFAULT_PRICE: TokenPrice = { inputPerMillion: 0.5, outputPerMillion: 1.5 };

export function estimateTokenCostUsd(model: string, inputTokens: number, outputTokens: number): number {
  const price = TOKEN_PRICES[model] ?? DEFAULT_PRICE;
  return (inputTokens * price.inputPerMillion + outputTokens * price.outputPerMillion) / 1_000_000;
}

export function estimateWhisperCostUsd(durationSec: number | null): number {
  const billed = Math.max(GROQ_MIN_BILLED_SECONDS, durationSec ?? GROQ_MIN_BILLED_SECONDS);
  return (billed / 3600) * GROQ_WHISPER_TURBO_USD_PER_AUDIO_HOUR;
}

/** Rough token estimate (~4 chars per token) for providers that omit usage. */
export function approxTokens(text: string): number {
  return Math.ceil(text.length / 4);
}
