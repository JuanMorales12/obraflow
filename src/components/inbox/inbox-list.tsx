"use client";

import { Loader2, Search } from "lucide-react";
import { cn } from "@/lib/cn";
import { useDemoNow } from "@/lib/clock";
import { DEMO_BUDGET_ITEMS } from "@/lib/demo-data";
import { budgetItemName, tx } from "@/lib/i18n";
import { formatDuration, formatRelative } from "@/lib/format";
import { requiresMandatoryReview } from "@/lib/ai/guardrails";
import { liveGuardrails } from "@/lib/progress";
import { resolveAudio, type Submission } from "@/lib/types";
import { useI18n } from "@/components/providers/i18n-provider";
import { useDemo } from "@/components/providers/demo-store";
import { Confidence, Dot, Kbd } from "@/components/ui/primitives";
import { QuickCapture } from "./quick-capture";
import { statusTone } from "./submission-detail";

export type InboxFilter = "all" | "pending" | "approved";

const itemById = new Map(DEMO_BUDGET_ITEMS.map((b) => [b.id, b]));

function Row({ submission, selected, onSelect }: { submission: Submission; selected: boolean; onSelect: () => void }) {
  const { t, locale } = useI18n();
  const { derived } = useDemo();
  const now = useDemoNow();
  const pending = submission.status === "pending";
  const mandatory =
    pending && requiresMandatoryReview(liveGuardrails(submission, derived.currentPcts, DEMO_BUDGET_ITEMS, locale));

  const first = submission.changes[0];
  const scope = first
    ? `${budgetItemName(itemById.get(first.budgetItemId), locale)}${submission.changes.length > 1 ? ` +${submission.changes.length - 1}` : ""}`
    : submission.alerts[0]
      ? t.alertType[submission.alerts[0].type]
      : null;
  const audioDuration = submission.audio ? resolveAudio(submission.audio, locale).durationSec : null;
  const source = [
    submission.source === "audio" ? t.inbox.sourceAudio : t.inbox.sourceText,
    audioDuration ? formatDuration(audioDuration) : null,
    submission.photo ? t.inbox.plusPhoto : null,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <li>
      <button
        type="button"
        onClick={onSelect}
        aria-current={selected ? "true" : undefined}
        className={cn(
          "flex w-full gap-2.5 border-b border-subtle px-4 py-2.5 text-left transition-colors",
          selected ? "bg-subtle" : "hover:bg-hover",
        )}
      >
        <Dot tone={statusTone(submission)} className="mt-[7px]" label={t.status[submission.status]} />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-2">
            <span className="truncate text-[13px] font-medium text-ink">{tx(submission.title, locale)}</span>
            <time dateTime={submission.createdAt} className="ml-auto shrink-0 text-[12px] tabular-nums text-aux">
              {formatRelative(submission.createdAt, now, t.time)}
            </time>
          </span>
          <span className="mt-0.5 block truncate text-[12px] text-muted">
            {submission.submitter.name} · <span className="tabular-nums">{source}</span>
            {scope ? ` · ${scope}` : ""}
          </span>
          <span className="mt-0.5 flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-[12px] text-aux">{tx(submission.transcript, locale)}</span>
            {pending ? (
              <span className="flex shrink-0 items-center gap-2">
                {mandatory ? <span className="text-[11px] text-reject">{t.inbox.review}</span> : null}
                <Confidence value={submission.confidence} locale={locale} reviewLabel={t.review.mandatory} />
              </span>
            ) : (
              <span className="shrink-0 text-[11px] text-muted">{t.status[submission.status]}</span>
            )}
          </span>
        </span>
      </button>
    </li>
  );
}

interface InboxListProps {
  items: Submission[];
  total: number;
  filter: InboxFilter;
  onFilter: (filter: InboxFilter) => void;
  query: string;
  onQuery: (query: string) => void;
  selectedId: string | null;
  onSelect: (id: string) => void;
}

export function InboxList({ items, total, filter, onFilter, query, onQuery, selectedId, onSelect }: InboxListProps) {
  const { t } = useI18n();
  const { state } = useDemo();
  const filters: InboxFilter[] = ["all", "pending", "approved"];

  return (
    <section
      aria-label={t.inbox.listLabel}
      className="flex w-[340px] shrink-0 flex-col border-r border-hairline max-[960px]:h-[46vh] max-[960px]:w-full max-[960px]:border-b max-[960px]:border-r-0"
    >
      <div className="flex h-[52px] shrink-0 items-center gap-2 border-b border-hairline px-4">
        <h1 className="text-[13px] font-medium text-ink">{t.inbox.title}</h1>
        <span className="text-[12px] tabular-nums text-aux">{t.inbox.count(total)}</span>
        <div className="relative ml-auto">
          <Search size={13} strokeWidth={1.75} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-aux" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            placeholder={t.inbox.searchPlaceholder}
            aria-label={t.inbox.searchLabel}
            className="h-7 w-[156px] rounded-md border border-hairline bg-white pl-7 pr-2 text-[12px] text-ink placeholder:text-aux"
          />
        </div>
      </div>

      <div className="flex h-9 shrink-0 items-center gap-0.5 border-b border-hairline px-3" role="group" aria-label={t.inbox.filterLabel}>
        {filters.map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => onFilter(f)}
            aria-pressed={filter === f}
            className={cn(
              "h-6 rounded-[5px] px-2 text-[12px] transition-colors",
              filter === f ? "bg-subtle font-medium text-ink" : "text-muted hover:text-ink",
            )}
          >
            {t.inbox.filters[f]}
          </button>
        ))}
        <span className="ml-auto flex items-center gap-1 text-[11px] text-aux">
          <Kbd>↑</Kbd>
          <Kbd>↓</Kbd>
          <span className="ml-0.5">{t.inbox.navHint}</span>
        </span>
      </div>

      <ul className="pane-scroll min-h-0 flex-1 overflow-y-auto">
        {state.processing.map((p) => (
          <li key={p.ref} className="flex gap-2.5 border-b border-subtle px-4 py-2.5" aria-busy="true">
            <Dot tone="muted" className="mt-[7px] animate-pulse" />
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2">
                <span className="truncate text-[13px] text-muted">{t.inbox.processingTitle}</span>
                <Loader2 size={13} className="ml-auto shrink-0 animate-spin text-aux" aria-hidden />
              </span>
              <span className="mt-0.5 block truncate text-[12px] text-aux">
                <span className="font-mono text-[11px]">{p.ref}</span> · {t.inbox.processingMeta} · {p.label}
              </span>
            </span>
          </li>
        ))}
        {items.map((s) => (
          <Row key={s.id} submission={s} selected={s.id === selectedId} onSelect={() => onSelect(s.id)} />
        ))}
        {items.length === 0 && state.processing.length === 0 ? (
          <li className="px-4 py-6 text-[13px] text-aux">{t.inbox.emptyFilter}</li>
        ) : null}
      </ul>

      <QuickCapture />
    </section>
  );
}
