"use client";

import { Fragment } from "react";
import { cn } from "@/lib/cn";

interface Range {
  start: number;
  end: number;
  quote: string;
}

function findRanges(text: string, quotes: string[]): Range[] {
  const lower = text.toLowerCase();
  const ranges: Range[] = [];
  for (const raw of quotes) {
    const quote = raw.trim().replace(/[.,;:!?…]+$/, "");
    if (!quote) continue;
    const idx = lower.indexOf(quote.toLowerCase());
    if (idx >= 0) ranges.push({ start: idx, end: idx + quote.length, quote: raw });
  }
  ranges.sort((a, b) => a.start - b.start);
  const merged: Range[] = [];
  for (const r of ranges) {
    const last = merged[merged.length - 1];
    if (last && r.start <= last.end) {
      last.end = Math.max(last.end, r.end);
    } else {
      merged.push({ ...r });
    }
  }
  return merged;
}

/** Transcript with the exact evidence quotes marked — quiet gray, ink underline. */
export function Transcript({
  text,
  quotes,
  activeQuote,
}: {
  text: string;
  quotes: string[];
  activeQuote: string | null;
}) {
  const ranges = findRanges(text, quotes);
  const parts: { text: string; mark: boolean; quote?: string }[] = [];
  let cursor = 0;
  for (const r of ranges) {
    if (r.start > cursor) parts.push({ text: text.slice(cursor, r.start), mark: false });
    parts.push({ text: text.slice(r.start, r.end), mark: true, quote: r.quote });
    cursor = r.end;
  }
  if (cursor < text.length) parts.push({ text: text.slice(cursor), mark: false });

  const activeLower = activeQuote?.toLowerCase().trim().replace(/[.,;:!?…]+$/, "") ?? null;

  return (
    <p className="text-[13px] leading-[1.65] text-secondary">
      {parts.map((p, i) =>
        p.mark ? (
          <mark
            key={i}
            className={cn(
              "rounded-[2px] px-[1px] text-ink shadow-[inset_0_-1px_0_#111827] transition-colors [box-decoration-break:clone]",
              activeLower && p.text.toLowerCase().includes(activeLower) ? "bg-hairline" : "bg-subtle",
            )}
          >
            {p.text}
          </mark>
        ) : (
          <Fragment key={i}>{p.text}</Fragment>
        ),
      )}
    </p>
  );
}
