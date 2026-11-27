"use client";

import { useState, type KeyboardEvent } from "react";
import { formatDateTime } from "@/lib/format";
import type { Guardrail, Submission } from "@/lib/types";
import { useI18n } from "@/components/providers/i18n-provider";
import { Button, Dot } from "@/components/ui/primitives";
import { reviewSummary } from "./guardrail-text";

interface ActionBarProps {
  submission: Submission;
  guardrails: Guardrail[];
  edited: boolean;
  rejectOpen: boolean;
  onApprove: () => void;
  onEdit: () => void;
  onOpenReject: () => void;
  onCloseReject: () => void;
  onConfirmReject: (note: string) => void;
  onResetEdits: () => void;
}

function RejectForm({
  onCancel,
  onConfirm,
}: {
  onCancel: () => void;
  onConfirm: (note: string) => void;
}) {
  const { t } = useI18n();
  const [note, setNote] = useState("");
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      onConfirm(note);
    } else if (event.key === "Escape") {
      event.preventDefault();
      onCancel();
    }
  };
  return (
    <>
      <label htmlFor="reject-reason" className="sr-only">
        {t.actions.reasonLabel}
      </label>
      <input
        id="reject-reason"
        autoFocus
        value={note}
        maxLength={500}
        onChange={(e) => setNote(e.target.value)}
        onKeyDown={onKeyDown}
        placeholder={t.actions.reasonPlaceholder}
        className="h-8 min-w-0 max-w-[360px] flex-1 rounded-md border border-hairline bg-white px-2.5 text-[13px] text-ink placeholder:text-aux"
      />
      <div className="ml-auto flex items-center gap-2">
        <Button variant="ghost" onClick={onCancel} kbd="Esc">
          {t.actions.cancel}
        </Button>
        <Button variant="reject" onClick={() => onConfirm(note)} kbd="↵">
          {t.actions.confirmReject}
        </Button>
      </div>
    </>
  );
}

export function ActionBar({
  submission,
  guardrails,
  edited,
  rejectOpen,
  onApprove,
  onEdit,
  onOpenReject,
  onCloseReject,
  onConfirmReject,
  onResetEdits,
}: ActionBarProps) {
  const { t, locale } = useI18n();
  const base = "flex h-14 shrink-0 items-center gap-2 border-t border-hairline bg-white px-6";

  if (submission.status !== "pending" && submission.decision) {
    const d = submission.decision;
    const approved = d.kind !== "reject";
    return (
      <div data-print="hide" className={base}>
        <Dot tone={approved ? "ok" : "flag"} />
        <span className="shrink-0 text-[12px] tabular-nums text-secondary">
          {t.review.decided[d.kind](d.actor, formatDateTime(d.at, locale))}
        </span>
        <span className="text-[12px] text-aux">·</span>
        <span className="truncate text-[12px] text-muted">{approved ? t.review.flowsInto : t.review.notFlowing}</span>
      </div>
    );
  }

  if (rejectOpen) {
    return (
      <div data-print="hide" role="toolbar" aria-label={t.actions.actionBarLabel} className={base}>
        <RejectForm onCancel={onCloseReject} onConfirm={onConfirmReject} />
      </div>
    );
  }

  const summary = reviewSummary(guardrails, t, locale);

  return (
    <div data-print="hide" role="toolbar" aria-label={t.actions.actionBarLabel} className={base}>
      <div className="flex min-w-0 flex-1 items-center gap-2 text-[12px]">
        {summary ? (
          <>
            <Dot tone="flag" />
            <span className="truncate font-medium tabular-nums text-warn">{summary}</span>
          </>
        ) : (
          <>
            <Dot tone="ok" />
            <span className="truncate text-muted">{t.review.clean}</span>
          </>
        )}
        {edited ? (
          <>
            <span className="text-aux">·</span>
            <span className="shrink-0 text-ink">{t.detail.editedBy("Juan Morales")}</span>
            <button
              type="button"
              onClick={onResetEdits}
              className="shrink-0 rounded-[4px] text-muted underline-offset-2 hover:text-ink hover:underline"
            >
              {t.detail.resetEdits}
            </button>
          </>
        ) : null}
      </div>
      <Button variant="reject" onClick={onOpenReject} kbd="R">
        {t.actions.reject}
      </Button>
      <Button variant="secondary" onClick={onEdit} kbd="E">
        {t.actions.edit}
      </Button>
      <Button variant="primary" onClick={onApprove} kbd="A">
        {edited ? t.actions.approveEdited : t.actions.approve}
      </Button>
    </div>
  );
}
