"use client";

import { useState, type ReactNode } from "react";
import Image from "next/image";
import { ImageIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import { useDemoNow } from "@/lib/clock";
import { DEMO_BUDGET_ITEMS } from "@/lib/demo-data";
import { tx } from "@/lib/i18n";
import {
  formatConfidence,
  formatCost,
  formatDateTime,
  formatDuration,
  formatMs,
  formatRelative,
} from "@/lib/format";
import { liveGuardrails } from "@/lib/progress";
import { resolveAudio, type Submission } from "@/lib/types";
import { useI18n } from "@/components/providers/i18n-provider";
import { draftValues, isEdited, useDemo } from "@/components/providers/demo-store";
import { Dot, SectionLabel, type DotTone } from "@/components/ui/primitives";
import { ActionBar } from "./action-bar";
import { AudioPlayer } from "./audio-player";
import { buildRows, ChangesTable } from "./changes-table";
import { guardrailText } from "./guardrail-text";
import { Transcript } from "./transcript";
import { AiTrace } from "./ai-trace";

export function statusTone(s: Submission): DotTone {
  if (s.status === "pending") return "pending";
  if (s.status === "rejected") return "flag";
  return "ok";
}

function KeyValue({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-subtle py-1.5 text-[12px] last:border-b-0">
      <dt className="shrink-0 text-muted">{label}</dt>
      <dd className="min-w-0 truncate text-right text-ink">{children}</dd>
    </div>
  );
}

function PhotoCard({ photo, locale, label }: { photo: NonNullable<Submission["photo"]>; locale: "en" | "es"; label: string }) {
  return (
    <figure className="flex items-center gap-3 rounded-md border border-hairline p-2">
      {photo.url ? (
        <Image
          src={photo.url}
          alt={photo.fileName}
          width={120}
          height={90}
          unoptimized
          className="h-[90px] w-[120px] shrink-0 rounded-[4px] border border-hairline object-cover"
        />
      ) : (
        <div className="flex aspect-[4/3] w-[120px] shrink-0 items-center justify-center rounded-[4px] bg-subtle" aria-hidden>
          <ImageIcon size={16} strokeWidth={1.75} className="text-aux" />
        </div>
      )}
      <figcaption className="min-w-0">
        <div className="text-[11px] text-aux">{label}</div>
        <div className="truncate text-[12px] font-medium text-ink">{photo.fileName}</div>
        {photo.meta ? <div className="truncate text-[12px] tabular-nums text-muted">{tx(photo.meta, locale)}</div> : null}
      </figcaption>
    </figure>
  );
}

interface SubmissionDetailProps {
  submission: Submission;
  rejectOpen: boolean;
  onOpenReject: () => void;
  onCloseReject: () => void;
}

export function SubmissionDetail({ submission, rejectOpen, onOpenReject, onCloseReject }: SubmissionDetailProps) {
  const { t, locale } = useI18n();
  const { state, derived, setDraft, clearDrafts, decide } = useDemo();
  const now = useDemoNow();
  const [hoverQuote, setHoverQuote] = useState<string | null>(null);

  const pending = submission.status === "pending";
  const drafts = pending ? state.drafts[submission.id] : undefined;
  const edited = pending && isEdited(submission, drafts);

  // Pending notes compare against the live approved state; decided ones against the state at decision time.
  const previous: Record<string, number> = pending
    ? derived.currentPcts
    : Object.fromEntries((submission.decision?.applied ?? []).map((a) => [a.budgetItemId, a.fromPct]));
  const values: Record<string, number> = pending
    ? draftValues(submission, drafts)
    : Object.fromEntries(
        (submission.decision?.applied ?? []).map((a) => [
          a.changeId,
          submission.decision?.kind === "reject" ? a.proposedPct : a.finalPct,
        ]),
      );
  const guardrails = liveGuardrails(submission, previous, DEMO_BUDGET_ITEMS, locale, values);
  const rows = buildRows(submission, previous, values, locale);

  const transcript = tx(submission.transcript, locale);
  const quotes = [
    ...submission.changes.map((c) => tx(c.evidenceQuote, locale)),
    ...submission.alerts.flatMap((a) => (a.evidenceQuote ? [tx(a.evidenceQuote, locale)] : [])),
  ];
  const translated = typeof submission.transcript !== "string" && submission.locale !== locale;
  const audio = submission.audio ? resolveAudio(submission.audio, locale) : null;
  const statusLabel = t.status[submission.status];

  const focusFirstInput = () => {
    const input = document.querySelector<HTMLInputElement>(`[data-pct-input="${submission.id}"]`);
    input?.focus();
    input?.select();
  };

  const channel =
    submission.mode === "live"
      ? t.detail.channelLive
      : submission.source === "audio"
        ? t.detail.channelAudio
        : t.detail.channelText;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex h-[52px] shrink-0 items-center justify-between gap-4 border-b border-hairline px-6">
        <div className="min-w-0">
          <h2 className="truncate text-[15px] font-medium leading-tight text-ink">{tx(submission.title, locale)}</h2>
          <p className="truncate text-[12px] leading-tight text-muted">
            {submission.submitter.name} · {tx(submission.submitter.role, locale)} ·{" "}
            <time dateTime={submission.createdAt} title={formatDateTime(submission.createdAt, locale)} className="tabular-nums">
              {formatRelative(submission.createdAt, now, t.time)}
            </time>
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <span className="inline-flex items-center gap-1.5 text-[12px] text-muted">
            <Dot tone={statusTone(submission)} />
            {statusLabel}
          </span>
          <span className="font-mono text-[11px] text-aux">{submission.id}</span>
        </div>
      </header>

      <div className="pane-scroll min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[1180px] px-6 pt-5">
          <AiTrace key={submission.id} submission={submission} guardrails={guardrails} previous={previous} />
        </div>
        <div className="mx-auto grid max-w-[1180px] gap-x-10 gap-y-7 px-6 py-5 min-[1500px]:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] min-[1500px]:grid-rows-[auto_1fr]">
          {/* Evidence: audio + transcript (stays above the proposal when stacked) */}
          <section
            aria-labelledby="evidence-heading"
            className="min-w-0 space-y-4 min-[1500px]:col-start-1 min-[1500px]:row-start-1"
          >
            <SectionLabel as="h3">
              <span id="evidence-heading">{t.detail.evidence}</span>
            </SectionLabel>
            {submission.audio && audio ? (
              <AudioPlayer
                key={`${submission.id}-${locale}`}
                seedKey={submission.id}
                fileName={submission.audio.fileName}
                durationSec={audio.durationSec}
                url={audio.url}
              />
            ) : null}

            <div>
              <div className="mb-1.5 flex items-baseline justify-between gap-3">
                <SectionLabel as="div">{t.detail.transcript}</SectionLabel>
                {translated ? (
                  <span className="text-[11px] text-aux">{t.detail.translatedHint(t.locale.names[submission.locale])}</span>
                ) : null}
              </div>
              {transcript ? (
                <Transcript text={transcript} quotes={quotes} activeQuote={hoverQuote} />
              ) : (
                <p className="text-[13px] text-aux">{t.detail.noTranscript}</p>
              )}
            </div>

          </section>

          {/* Proposal */}
          <section
            aria-labelledby="proposal-heading"
            className="min-w-0 space-y-6 min-[1500px]:col-start-2 min-[1500px]:row-span-2 min-[1500px]:row-start-1"
          >
            <div>
              <SectionLabel as="h3" className="mb-1">
                <span id="proposal-heading">{t.detail.proposed}</span>
              </SectionLabel>
              <ChangesTable
                submission={submission}
                rows={rows}
                editable={pending}
                rejected={submission.status === "rejected"}
                drafts={drafts}
                guardrails={guardrails}
                onDraft={(changeId, value) => setDraft(submission.id, changeId, value)}
                onSubmit={() => decide(submission.id, "approve")}
                onCancelEdits={() => clearDrafts(submission.id)}
                onHoverQuote={setHoverQuote}
              />
              {submission.decision?.note ? (
                <p className="mt-2 text-[12px] text-muted">
                  <span className="text-secondary">{t.review.reviewerNote}:</span> {tx(submission.decision.note, locale)}
                </p>
              ) : null}
            </div>

            {submission.alerts.length > 0 ? (
              <div>
                <SectionLabel as="h3" className="mb-1.5">
                  {t.detail.alerts}
                </SectionLabel>
                <ul className="divide-y divide-subtle border-y border-subtle">
                  {submission.alerts.map((a) => (
                    <li
                      key={a.id}
                      className="flex items-start gap-2.5 py-2"
                      onMouseEnter={() => setHoverQuote(a.evidenceQuote ? tx(a.evidenceQuote, locale) : null)}
                      onMouseLeave={() => setHoverQuote(null)}
                    >
                      <Dot tone={a.severity === "high" ? "flag" : a.severity === "medium" ? "pending" : "muted"} className="mt-[6px]" />
                      <div className="min-w-0">
                        <div className="text-[13px] text-ink">{tx(a.message, locale)}</div>
                        <div className="text-[12px] text-muted">
                          {t.alertType[a.type]} · {t.severity[a.severity]}
                          {pending ? ` · ${t.detail.alertOnApprove}` : ""}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <div>
              <SectionLabel as="h3" className="mb-1.5">
                {t.detail.guardrails}
              </SectionLabel>
              {guardrails.length === 0 ? (
                <p className="text-[12px] text-muted">{t.detail.noGuardrails}</p>
              ) : (
                <ul className="space-y-1">
                  {guardrails.map((g, i) => (
                    <li key={`${g.code}-${g.budgetItemId ?? "all"}-${i}`} className="flex items-start gap-2 text-[12px]">
                      <Dot tone={g.severity === "review" ? "flag" : "muted"} className="mt-[6px]" />
                      <span className={cn("tabular-nums", g.severity === "review" ? "text-secondary" : "text-muted")}>
                        {guardrailText(g, t, locale)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <SectionLabel as="h3" className="mb-1">
                {t.detail.modelRun}
              </SectionLabel>
              <dl>
                <KeyValue label={t.detail.model}>
                  <span className="font-mono text-[11px] text-muted">{submission.model}</span>
                </KeyValue>
                <KeyValue label={t.detail.latency}>
                  <span className="tabular-nums">{formatMs(submission.latencyMs, locale)}</span>
                </KeyValue>
                <KeyValue label={t.detail.cost}>
                  <span className="tabular-nums">USD {formatCost(submission.costUsd, locale)}</span>
                </KeyValue>
                <KeyValue label={t.detail.mode}>{t.detail.modes[submission.mode]}</KeyValue>
                <KeyValue label={t.detail.confidence}>
                  <span className={cn("tabular-nums", submission.confidence < 0.75 && "font-medium text-warn")}>
                    {formatConfidence(submission.confidence, locale)}
                  </span>
                </KeyValue>
              </dl>
              <p className="mt-2 text-[12px] leading-relaxed text-muted">
                <span className="text-secondary">{t.detail.rationale}:</span> {tx(submission.rationale, locale)}
              </p>
              {submission.warnings.length > 0 ? (
                <div className="mt-2">
                  <div className="text-[11px] font-medium text-muted">{t.detail.warnings}</div>
                  <ul className="mt-0.5 space-y-0.5">
                    {submission.warnings.map((w, i) => (
                      <li key={i} className="text-[12px] text-aux">
                        {w}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          </section>

          {/* Evidence: attachments + metadata (below the proposal when stacked) */}
          <section
            aria-label={t.detail.photo}
            className="min-w-0 space-y-4 min-[1500px]:col-start-1 min-[1500px]:row-start-2"
          >
            {submission.photo ? <PhotoCard photo={submission.photo} locale={locale} label={t.detail.photo} /> : null}

            <dl>
              <KeyValue label={t.detail.received}>
                <span className="tabular-nums">{formatDateTime(submission.createdAt, locale)}</span>
              </KeyValue>
              <KeyValue label={t.detail.channel}>{channel}</KeyValue>
              {audio ? (
                <KeyValue label={t.detail.duration}>
                  <span className="tabular-nums">
                    {audio.durationSec !== null ? formatDuration(audio.durationSec) : "—"}
                  </span>
                </KeyValue>
              ) : null}
              {submission.transcriptionModel ? (
                <KeyValue label={t.detail.transcription}>
                  <span className="font-mono text-[11px] text-muted">{submission.transcriptionModel}</span>
                </KeyValue>
              ) : null}
            </dl>
          </section>

        </div>
      </div>

      <ActionBar
        submission={submission}
        guardrails={guardrails}
        edited={edited}
        rejectOpen={rejectOpen}
        onApprove={() => decide(submission.id, "approve")}
        onEdit={focusFirstInput}
        onOpenReject={onOpenReject}
        onCloseReject={onCloseReject}
        onConfirmReject={(note) => {
          decide(submission.id, "reject", note);
          onCloseReject();
        }}
        onResetEdits={() => clearDrafts(submission.id)}
      />
    </div>
  );
}
