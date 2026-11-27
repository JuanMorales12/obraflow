"use client";

import { useEffect, useMemo, useState } from "react";
import { tx } from "@/lib/i18n";
import { useI18n } from "@/components/providers/i18n-provider";
import { sortSubmissions, useDemo } from "@/components/providers/demo-store";
import { InboxList, type InboxFilter } from "./inbox-list";
import { SubmissionDetail } from "./submission-detail";

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

/** Field inbox: Linear-style list + review split view with A / E / R shortcuts. */
export function InboxView() {
  const { t, locale } = useI18n();
  const { state, select, decide } = useDemo();
  const [filter, setFilter] = useState<InboxFilter>("all");
  const [query, setQuery] = useState("");
  const [rejectingId, setRejectingId] = useState<string | null>(null);

  const sorted = useMemo(() => sortSubmissions(state.submissions), [state.submissions]);
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sorted.filter((s) => {
      if (filter === "pending" && s.status !== "pending") return false;
      if (filter === "approved" && s.status !== "approved" && s.status !== "edited") return false;
      if (!q) return true;
      const haystack = [s.id, s.submitter.name, tx(s.title, locale), tx(s.transcript, locale)].join(" ").toLowerCase();
      return haystack.includes(q);
    });
  }, [sorted, filter, query, locale]);

  const selected = state.submissions.find((s) => s.id === state.selectedId) ?? null;
  const rejectOpen = selected !== null && rejectingId === selected.id && selected.status === "pending";

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      if (isTypingTarget(event.target)) return;
      const key = event.key.toLowerCase();

      if (key === "arrowdown" || key === "arrowup" || key === "j" || key === "k") {
        if (visible.length === 0) return;
        event.preventDefault();
        const index = visible.findIndex((s) => s.id === state.selectedId);
        const step = key === "arrowdown" || key === "j" ? 1 : -1;
        const next = index === -1 ? 0 : Math.min(visible.length - 1, Math.max(0, index + step));
        select(visible[next].id);
        setRejectingId(null);
        return;
      }

      if (!selected || selected.status !== "pending" || event.repeat) return;
      if (key === "a") {
        event.preventDefault();
        decide(selected.id, "approve");
      } else if (key === "e") {
        event.preventDefault();
        const input = document.querySelector<HTMLInputElement>(`[data-pct-input="${selected.id}"]`);
        input?.focus();
        input?.select();
      } else if (key === "r") {
        event.preventDefault();
        setRejectingId(selected.id);
      } else if (key === "escape" && rejectingId) {
        setRejectingId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [visible, selected, state.selectedId, select, decide, rejectingId]);

  return (
    <div className="flex min-h-0 flex-1 max-[960px]:flex-col">
      <InboxList
        items={visible}
        total={state.submissions.length}
        filter={filter}
        onFilter={setFilter}
        query={query}
        onQuery={setQuery}
        selectedId={state.selectedId}
        onSelect={(id) => {
          select(id);
          setRejectingId(null);
        }}
      />
      <section aria-label={selected ? tx(selected.title, locale) : t.inbox.noSelection} className="flex min-h-0 min-w-0 flex-1 flex-col">
        {selected ? (
          <SubmissionDetail
            key={selected.id}
            submission={selected}
            rejectOpen={rejectOpen}
            onOpenReject={() => setRejectingId(selected.id)}
            onCloseReject={() => setRejectingId(null)}
          />
        ) : (
          <div className="flex flex-1 items-center justify-center text-[13px] text-aux">{t.inbox.noSelection}</div>
        )}
      </section>
    </div>
  );
}
