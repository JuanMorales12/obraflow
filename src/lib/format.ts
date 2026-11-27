import type { Locale } from "./types";

/**
 * Deterministic, locale-aware formatting. Every formatter pins the locale and
 * the America/Argentina/Buenos_Aires time zone so server and client render
 * identical strings (no hydration mismatches).
 */

export const TIME_ZONE = "America/Argentina/Buenos_Aires";
const MINUS = "−";

const intlLocale = (locale: Locale) => (locale === "es" ? "es-AR" : "en-US");

const numberFormatters = new Map<string, Intl.NumberFormat>();
function numberFormat(locale: Locale, min: number, max: number): Intl.NumberFormat {
  const key = `${locale}:${min}:${max}`;
  let nf = numberFormatters.get(key);
  if (!nf) {
    nf = new Intl.NumberFormat(intlLocale(locale), {
      minimumFractionDigits: min,
      maximumFractionDigits: max,
    });
    numberFormatters.set(key, nf);
  }
  return nf;
}

export function formatNumber(value: number, locale: Locale, min = 0, max = 0): string {
  return numberFormat(locale, min, max).format(value);
}

/** "USD 1,840,000" / "USD 1.840.000". Signed adds "+" or "−". */
export function formatUsd(
  value: number,
  locale: Locale,
  opts: { signed?: boolean; decimals?: number } = {},
): string {
  const decimals = opts.decimals ?? 0;
  const abs = Math.abs(value);
  const rounded = Number(abs.toFixed(decimals));
  const body = `USD ${formatNumber(rounded, locale, decimals, decimals)}`;
  if (rounded === 0) return opts.signed ? `USD ${formatNumber(0, locale, decimals, decimals)}` : body;
  if (value < 0) return `${MINUS}${body}`;
  return opts.signed ? `+${body}` : body;
}

/** Bare cost with fixed decimals, e.g. "0.0042". */
export function formatCost(value: number, locale: Locale, decimals = 4): string {
  return formatNumber(value, locale, decimals, decimals);
}

/** "78%" or "39.2%" (es: "39,2%"). */
export function formatPct(value: number, locale: Locale, decimals = 0, maxDecimals?: number): string {
  return `${formatNumber(value, locale, decimals, maxDecimals ?? Math.max(decimals, 1))}%`;
}

/** Fraction 0–1 as an integer percentage: 0.94 → "94%". */
export function formatConfidence(value: number, locale: Locale): string {
  return `${formatNumber(Math.round(value * 100), locale)}%`;
}

/** "+13%" / "−8%" / "0%". */
export function formatDelta(value: number, locale: Locale, decimals = 0): string {
  const rounded = Number(value.toFixed(Math.max(decimals, 1)));
  const body = formatPct(Math.abs(rounded), locale, decimals);
  if (rounded > 0) return `+${body}`;
  if (rounded < 0) return `${MINUS}${body}`;
  return body;
}

/** "3,100 ms". */
export function formatMs(value: number, locale: Locale): string {
  return `${formatNumber(Math.round(value), locale)} ms`;
}

/** "3.4 s". */
export function formatSeconds(value: number, locale: Locale): string {
  return `${formatNumber(value, locale, 1, 1)} s`;
}

/** "0:48". */
export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const minutes = Math.floor(s / 60);
  const seconds = s % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

export function formatBytes(bytes: number, locale: Locale): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${formatNumber(bytes / 1024, locale, 0, 0)} KB`;
  return `${formatNumber(bytes / (1024 * 1024), locale, 1, 1)} MB`;
}

const dateFormatters = new Map<string, Intl.DateTimeFormat>();
function dateFormat(locale: Locale, kind: "date" | "time" | "short" | "datetime"): Intl.DateTimeFormat {
  const key = `${locale}:${kind}`;
  let df = dateFormatters.get(key);
  if (!df) {
    const base: Intl.DateTimeFormatOptions = { timeZone: TIME_ZONE };
    const options: Intl.DateTimeFormatOptions =
      kind === "date"
        ? { ...base, day: "numeric", month: "short", year: "numeric" }
        : kind === "time"
          ? { ...base, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }
          : kind === "short"
            ? { ...base, day: "numeric", month: "short" }
            : { ...base, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" };
    df = new Intl.DateTimeFormat(intlLocale(locale), options);
    dateFormatters.set(key, df);
  }
  return df;
}

function cleanEs(value: string): string {
  // es-AR renders "27 nov. 2026"; Argentine documents usually drop the dot.
  return value.replace(/\./g, "").replace(/\bde\b\s*/g, "").replace(/\s+/g, " ").trim();
}

/** "Nov 27, 2026" / "27 nov 2026". */
export function formatDate(iso: string, locale: Locale): string {
  const out = dateFormat(locale, "date").format(new Date(iso));
  return locale === "es" ? cleanEs(out) : out;
}

/** "Nov 27" / "27 nov". */
export function formatShortDate(iso: string, locale: Locale): string {
  const out = dateFormat(locale, "short").format(new Date(iso));
  return locale === "es" ? cleanEs(out) : out;
}

/** "14:06". */
export function formatTime(iso: string, locale: Locale): string {
  return dateFormat(locale, "time").format(new Date(iso));
}

/** "Nov 27, 14:06" / "27 nov, 14:06". */
export function formatDateTime(iso: string, locale: Locale): string {
  return `${formatShortDate(iso, locale)}, ${formatTime(iso, locale)}`;
}

export function formatRelative(
  iso: string,
  nowMs: number,
  labels: {
    justNow: string;
    minutes: (n: number) => string;
    hours: (n: number) => string;
    days: (n: number) => string;
  },
): string {
  const diff = Math.max(0, nowMs - new Date(iso).getTime());
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return labels.justNow;
  if (minutes < 60) return labels.minutes(minutes);
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return labels.hours(hours);
  return labels.days(Math.floor(hours / 24));
}

export function roundPct(value: number): number {
  return Math.round(value * 10) / 10;
}

export function clampPct(value: number): number {
  return Math.min(100, Math.max(0, value));
}
