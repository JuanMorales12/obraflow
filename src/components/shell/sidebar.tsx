"use client";

import { FileText, History, Inbox, Rows3, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import { LOCALES } from "@/lib/i18n";
import { DEMO_REVIEWER } from "@/lib/demo-data";
import type { ViewId } from "@/lib/types";
import { useI18n } from "@/components/providers/i18n-provider";
import { useDemo } from "@/components/providers/demo-store";

const NAV: { id: ViewId; icon: LucideIcon }[] = [
  { id: "inbox", icon: Inbox },
  { id: "board", icon: Rows3 },
  { id: "certificate", icon: FileText },
  { id: "audit", icon: History },
];

export function Sidebar() {
  const { t, locale, setLocale } = useI18n();
  const { state, derived, setView, reset } = useDemo();

  return (
    <aside
      data-print="hide"
      className="flex w-[232px] shrink-0 flex-col border-r border-hairline bg-sidebar max-[960px]:w-14"
    >
      {/* Brand */}
      <div className="flex h-[52px] shrink-0 items-center gap-2.5 px-4 max-[960px]:justify-center max-[960px]:px-0">
        <span
          aria-hidden
          className="flex size-5 shrink-0 items-center justify-center rounded-[4px] bg-ink text-[11px] font-semibold leading-none text-white"
        >
          O
        </span>
        <div className="min-w-0 leading-tight max-[960px]:hidden">
          <div className="text-[13px] font-medium text-ink">{t.app.name}</div>
          <div className="truncate text-[11px] text-aux">{t.app.projectShort}</div>
        </div>
      </div>

      {/* Navigation */}
      <nav aria-label={t.app.mainNav} className="flex flex-col gap-0.5 px-2 pt-2">
        {NAV.map(({ id, icon: Icon }) => {
          const active = state.view === id;
          const label = t.nav[id];
          return (
            <button
              key={id}
              type="button"
              onClick={() => setView(id)}
              aria-current={active ? "page" : undefined}
              title={label}
              className={cn(
                "flex h-8 items-center gap-2.5 rounded-md border px-2 text-left text-[13px] transition-colors max-[960px]:justify-center max-[960px]:px-0",
                active
                  ? "border-hairline bg-white font-medium text-ink"
                  : "border-transparent text-secondary hover:bg-hairline/60 hover:text-ink",
              )}
            >
              <Icon size={16} strokeWidth={1.75} className="shrink-0 text-muted" aria-hidden />
              <span className="flex-1 truncate max-[960px]:hidden">{label}</span>
              {id === "inbox" && derived.pendingCount > 0 ? (
                <span
                  className="text-[11px] tabular-nums text-muted max-[960px]:hidden"
                  aria-label={t.nav.pendingBadge(derived.pendingCount)}
                >
                  {derived.pendingCount}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      <div className="flex-1" />

      {/* Footer */}
      <div className="border-t border-hairline px-4 py-3 max-[960px]:px-2">
        <div className="flex items-center gap-2 max-[960px]:justify-center">
          <span
            aria-hidden
            className="flex size-5 shrink-0 items-center justify-center rounded-full bg-hairline text-[10px] font-medium text-muted"
          >
            JM
          </span>
          <div className="min-w-0 leading-tight max-[960px]:hidden">
            <div className="truncate text-[12px] text-ink">{DEMO_REVIEWER}</div>
            <div className="truncate text-[11px] text-aux">{t.app.demoMode}</div>
          </div>
        </div>
        <div className="mt-2.5 flex items-center justify-between max-[960px]:flex-col max-[960px]:gap-2">
          <button
            type="button"
            onClick={reset}
            className="rounded-[4px] text-[12px] text-muted transition-colors hover:text-ink max-[960px]:hidden"
          >
            {t.app.resetDemo}
          </button>
          <div role="group" aria-label={t.locale.label} className="flex items-center gap-1 text-[11px] font-medium">
            {LOCALES.map((l, i) => (
              <span key={l} className="flex items-center gap-1">
                {i > 0 ? <span className="text-hairline" aria-hidden>|</span> : null}
                <button
                  type="button"
                  onClick={() => setLocale(l)}
                  aria-pressed={locale === l}
                  lang={l}
                  className={cn(
                    "rounded-[4px] px-0.5 transition-colors",
                    locale === l ? "text-ink" : "text-aux hover:text-muted",
                  )}
                >
                  {t.locale[l]}
                </button>
              </span>
            ))}
          </div>
        </div>
      </div>
    </aside>
  );
}
