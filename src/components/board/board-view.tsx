"use client";

import { cn } from "@/lib/cn";
import { DEMO_BUDGET_ITEMS } from "@/lib/demo-data";
import { budgetItemName, tx } from "@/lib/i18n";
import { formatDateTime, formatPct, formatShortDate, formatUsd } from "@/lib/format";
import { itemStatus, type ItemStatus } from "@/lib/progress";
import type { ProjectAlert } from "@/lib/types";
import { useI18n } from "@/components/providers/i18n-provider";
import { useDemo } from "@/components/providers/demo-store";
import { Delta, Dot, PageHeader, ProgressBar, Th, type DotTone } from "@/components/ui/primitives";

const itemById = new Map(DEMO_BUDGET_ITEMS.map((b) => [b.id, b]));

const STATUS_TONE: Record<ItemStatus, DotTone> = {
  complete: "ok",
  onPlan: "ok",
  behind: "flag",
  notStarted: "muted",
};

function Kpi({ label, value, helper }: { label: string; value: string; helper: string }) {
  return (
    <div className="min-w-0 flex-1 px-6 py-3 first:pl-6">
      <div className="text-[11px] font-medium text-muted">{label}</div>
      <div className="mt-1 text-[20px] font-semibold leading-tight tabular-nums text-ink">{value}</div>
      <div className="mt-0.5 truncate text-[12px] tabular-nums text-aux">{helper}</div>
    </div>
  );
}

function AlertRow({ alert, onResolve }: { alert: ProjectAlert; onResolve?: () => void }) {
  const { t, locale } = useI18n();
  const open = alert.status === "open";
  const item = alert.budgetItemId ? budgetItemName(itemById.get(alert.budgetItemId), locale) : null;
  return (
    <li className="flex items-start gap-3 border-b border-subtle py-2.5 last:border-b-0">
      <Dot
        tone={!open ? "ok" : alert.severity === "high" ? "flag" : alert.severity === "medium" ? "pending" : "muted"}
        className="mt-[7px]"
        label={open ? t.severity[alert.severity] : t.certificate.incidentResolved}
      />
      <div className="min-w-0 flex-1">
        <div className={cn("text-[13px]", open ? "text-ink" : "text-muted line-through decoration-hairline")}>
          {tx(alert.message, locale)}
        </div>
        <div className="mt-0.5 text-[12px] text-muted">
          <span className="font-mono text-[11px] text-aux">{alert.id}</span> · {t.alertType[alert.type]}
          {item ? ` · ${item}` : ""} · {t.board.reportedBy(alert.reportedBy)}
          {alert.sourceSubmissionId ? (
            <>
              {" · "}
              <span className="font-mono text-[11px] text-aux">{alert.sourceSubmissionId}</span>
            </>
          ) : null}
        </div>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <time dateTime={alert.createdAt} className="text-[12px] tabular-nums text-aux">
          {formatDateTime(alert.createdAt, locale)}
        </time>
        {open && onResolve ? (
          <button
            type="button"
            onClick={onResolve}
            className="rounded-[4px] text-[12px] text-muted transition-colors hover:text-ink"
          >
            {t.actions.markResolved}
          </button>
        ) : alert.resolvedAt ? (
          <span className="text-[12px] tabular-nums text-aux">{t.board.resolvedOn(formatShortDate(alert.resolvedAt, locale))}</span>
        ) : null}
      </div>
    </li>
  );
}

/** Project board: Neon-style KPI strip, dense budget-item table, open deviations. */
export function BoardView() {
  const { t, locale } = useI18n();
  const { derived, resolveAlert } = useDemo();

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader title={t.board.title} subtitle={t.board.subtitle} />
      <div className="pane-scroll min-h-0 flex-1 overflow-y-auto">
        {/* KPI strip */}
        <div className="flex divide-x divide-hairline border-b border-hairline max-[960px]:flex-wrap">
          <Kpi
            label={t.board.kpi.progress}
            value={formatPct(derived.weightedPct, locale, 1, 1)}
            helper={t.board.kpi.progressHelper(formatPct(derived.previousWeightedPct, locale, 1, 1))}
          />
          <Kpi
            label={t.board.kpi.certified}
            value={formatUsd(derived.totals.accumulatedUsd, locale)}
            helper={t.board.kpi.certifiedHelper(formatUsd(derived.totals.periodUsd, locale))}
          />
          <Kpi
            label={t.board.kpi.openAlerts}
            value={String(derived.openAlerts.length)}
            helper={t.board.kpi.openAlertsHelper}
          />
          <Kpi
            label={t.board.kpi.pending}
            value={String(derived.pendingCount)}
            helper={t.board.kpi.pendingHelper(derived.mandatoryCount)}
          />
        </div>

        <div className="px-6 pb-10 pt-5">
          {/* Budget items */}
          <section aria-labelledby="board-items">
            <h2 id="board-items" className="mb-1 text-[13px] font-medium text-ink">
              {t.board.budgetItems}
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] border-collapse text-[13px]">
                <thead>
                  <tr>
                    <Th>{t.board.cols.item}</Th>
                    <Th align="right">{t.board.cols.budget}</Th>
                    <Th align="right">{t.board.cols.weight}</Th>
                    <Th align="right">{t.board.cols.planned}</Th>
                    <Th align="right">{t.board.cols.previous}</Th>
                    <Th align="right">{t.board.cols.current}</Th>
                    <Th align="right">{t.board.cols.delta}</Th>
                    <Th align="right">{t.board.cols.vsPlan}</Th>
                    <Th className="w-[180px]">{t.board.cols.progress}</Th>
                    <Th>{t.board.cols.status}</Th>
                  </tr>
                </thead>
                <tbody>
                  {derived.lines.map((line) => {
                    const status = itemStatus(line.item, line.accumulatedPct);
                    const vsPlan = line.accumulatedPct - line.item.plannedPct;
                    return (
                      <tr key={line.item.id} className="h-11 border-b border-subtle transition-colors hover:bg-hover">
                        <td className="pr-3">
                          <span className="mr-2 font-mono text-[11px] text-aux">{line.item.code}</span>
                          <span className="text-ink">{budgetItemName(line.item, locale)}</span>
                        </td>
                        <td className="px-3 text-right tabular-nums text-secondary">{formatUsd(line.item.budgetUsd, locale)}</td>
                        <td className="px-3 text-right tabular-nums text-muted">{formatPct(line.weightPct, locale, 0, 1)}</td>
                        <td className="px-3 text-right tabular-nums text-muted">{formatPct(line.item.plannedPct, locale)}</td>
                        <td className="px-3 text-right tabular-nums text-muted">{formatPct(line.previousPct, locale)}</td>
                        <td className="px-3 text-right font-medium tabular-nums text-ink">{formatPct(line.accumulatedPct, locale)}</td>
                        <td className="px-3 text-right">
                          <Delta value={line.periodPct} locale={locale} />
                        </td>
                        <td className="px-3 text-right">
                          <Delta value={vsPlan} locale={locale} />
                        </td>
                        <td className="px-3">
                          <ProgressBar
                            value={line.accumulatedPct}
                            tone={status === "behind" ? "flag" : "ink"}
                            label={`${budgetItemName(line.item, locale)} ${formatPct(line.accumulatedPct, locale)}`}
                          />
                        </td>
                        <td className="pl-3">
                          <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[12px] text-muted">
                            <Dot tone={STATUS_TONE[status]} />
                            {t.board.itemStatus[status]}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="h-10">
                    <td className="pr-3 text-[12px] font-medium text-ink">{t.board.total}</td>
                    <td className="px-3 text-right font-medium tabular-nums text-ink">{formatUsd(derived.totals.budgetUsd, locale)}</td>
                    <td className="px-3 text-right tabular-nums text-muted">{formatPct(100, locale)}</td>
                    <td />
                    <td className="px-3 text-right tabular-nums text-muted">{formatPct(derived.previousWeightedPct, locale, 1, 1)}</td>
                    <td className="px-3 text-right font-medium tabular-nums text-ink">{formatPct(derived.weightedPct, locale, 1, 1)}</td>
                    <td className="px-3 text-right">
                      <Delta value={derived.weightedPct - derived.previousWeightedPct} locale={locale} decimals={1} />
                    </td>
                    <td />
                    <td className="px-3">
                      <ProgressBar value={derived.weightedPct} label={t.board.kpi.progress} />
                    </td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>

          {/* Alerts */}
          <section aria-labelledby="board-alerts" className="mt-8 max-w-[960px]">
            <div className="mb-1 flex items-baseline gap-2">
              <h2 id="board-alerts" className="text-[13px] font-medium text-ink">
                {t.board.alertsTitle}
              </h2>
              <span className="text-[12px] tabular-nums text-aux">{derived.openAlerts.length}</span>
            </div>
            {derived.openAlerts.length === 0 ? (
              <p className="border-t border-hairline py-3 text-[13px] text-aux">{t.board.alertsEmpty}</p>
            ) : (
              <ul className="border-t border-hairline">
                {derived.openAlerts.map((a) => (
                  <AlertRow key={a.id} alert={a} onResolve={() => resolveAlert(a.id)} />
                ))}
              </ul>
            )}

            {derived.resolvedAlerts.length > 0 ? (
              <div className="mt-5">
                <h3 className="mb-1 text-[11px] font-medium text-muted">
                  {t.board.resolvedTitle} · <span className="tabular-nums">{derived.resolvedAlerts.length}</span>
                </h3>
                <ul className="border-t border-hairline">
                  {derived.resolvedAlerts.map((a) => (
                    <AlertRow key={a.id} alert={a} />
                  ))}
                </ul>
              </div>
            ) : null}
          </section>
        </div>
      </div>
    </div>
  );
}
