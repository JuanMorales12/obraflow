"use client";

import { Printer } from "lucide-react";
import { cn } from "@/lib/cn";
import { DEMO_PROJECT, DEMO_REVIEWER } from "@/lib/demo-data";
import { budgetItemName, tx } from "@/lib/i18n";
import { formatDate, formatDateTime, formatPct, formatUsd } from "@/lib/format";
import { useI18n } from "@/components/providers/i18n-provider";
import { useDemo } from "@/components/providers/demo-store";
import { Button, Delta, Dot, PageHeader } from "@/components/ui/primitives";

function SummaryRow({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-6 border-b border-subtle py-1.5 print:py-1">
      <dt className="text-[12px] text-muted">{label}</dt>
      <dd className={cn("text-right text-[13px] tabular-nums text-ink", strong && "font-medium")}>{value}</dd>
    </div>
  );
}

function CertificateSheet() {
  const { t, locale } = useI18n();
  const { derived } = useDemo();
  const { totals, lines } = derived;
  const ready = !derived.hasPendingImpact;
  const p = DEMO_PROJECT;

  return (
    <article
      data-print="sheet"
      aria-label={`${t.certificate.title} ${p.certificateNumber}`}
      className="mx-auto flex min-h-[297mm] w-full max-w-[210mm] flex-col rounded-lg border border-hairline bg-white px-12 py-11 text-[12px] text-ink max-[960px]:px-6"
    >
      {/* Letterhead */}
      <div className="flex items-start justify-between gap-6">
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden
            className="flex size-[18px] items-center justify-center rounded-[4px] bg-ink text-[10px] font-semibold leading-none text-white"
          >
            O
          </span>
          <div className="leading-tight">
            <div className="text-[11px] text-aux">ObraFlow</div>
            <div className="text-[12px] text-muted">{t.certificate.docType}</div>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-hairline px-2 py-0.5 text-[11px] font-medium text-secondary">
          <Dot tone={ready ? "ok" : "pending"} />
          {ready ? t.certificate.statusReady : t.certificate.statusDraft}
        </span>
      </div>

      <h1 className="mt-9 text-[24px] print:mt-4 font-medium leading-tight tracking-tight">
        {t.certificate.title} <span className="font-semibold tabular-nums">{p.certificateNumber}</span>
      </h1>
      <p className="mt-1.5 text-[12px] text-muted">
        {p.name} · {t.certificate.period}: <span className="tabular-nums">{t.certificate.periodValue}</span> ·{" "}
        {t.certificate.issued}: <span className="tabular-nums">{formatDate(`${p.issueDate}T12:00:00-03:00`, locale)}</span>
      </p>

      {/* Summary */}
      <div data-print="avoid-break" className="print-cols-2 mt-8 grid grid-cols-2 gap-x-10 max-[700px]:grid-cols-1 print:mt-4">
        <dl>
          <SummaryRow label={t.certificate.contractor} value={p.contractor} />
          <SummaryRow label={t.certificate.client} value={p.client} />
          <SummaryRow label={t.certificate.project} value={p.location} />
        </dl>
        <dl>
          <SummaryRow label={t.certificate.contract} value={formatUsd(p.contractValueUsd, locale)} />
          <SummaryRow
            label={t.certificate.previousAccum}
            value={`${formatUsd(totals.previousUsd, locale)} · ${formatPct(totals.previousPct, locale, 1, 1)}`}
          />
          <SummaryRow label={t.certificate.currentProgress} value={formatPct(totals.accumulatedPct, locale, 1, 1)} />
          <SummaryRow label={t.certificate.thisPeriod} value={formatUsd(totals.periodUsd, locale)} strong />
        </dl>
      </div>

      {/* Line items */}
      <h2 className="mb-1 mt-9 text-[11px] font-medium text-muted print:mt-5">{t.certificate.lineItems}</h2>
      <table className="w-full border-collapse text-[12px]">
        <thead>
          <tr className="border-b border-hairline text-[11px] text-muted">
            <th scope="col" className="h-8 pr-3 text-left font-medium">{t.certificate.cols.item}</th>
            <th scope="col" className="px-2 text-right font-medium">{t.certificate.cols.weight}</th>
            <th scope="col" className="px-2 text-right font-medium">{t.certificate.cols.budget}</th>
            <th scope="col" className="px-2 text-right font-medium">{t.certificate.cols.previous}</th>
            <th scope="col" className="px-2 text-right font-medium">{t.certificate.cols.period}</th>
            <th scope="col" className="px-2 text-right font-medium">{t.certificate.cols.accumulated}</th>
            <th scope="col" className="pl-2 text-right font-medium">{t.certificate.cols.amount}</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.item.id} className="h-9 border-b border-subtle print:h-[26px]">
              <td className="pr-3">
                <span className="mr-2 font-mono text-[10px] text-aux">{l.item.code}</span>
                {budgetItemName(l.item, locale)}
              </td>
              <td className="px-2 text-right tabular-nums text-muted">{formatPct(l.weightPct, locale, 0, 1)}</td>
              <td className="px-2 text-right tabular-nums text-secondary">{formatUsd(l.item.budgetUsd, locale)}</td>
              <td className="px-2 text-right tabular-nums text-secondary">{formatPct(l.previousPct, locale)}</td>
              <td className="px-2 text-right">
                <Delta value={l.periodPct} locale={locale} />
              </td>
              <td className="px-2 text-right tabular-nums">{formatPct(l.accumulatedPct, locale)}</td>
              <td className={cn("pl-2 text-right tabular-nums", l.periodUsd < 0 ? "text-negative" : "text-ink")}>
                {formatUsd(l.periodUsd, locale)}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="h-9 border-t border-hairline font-medium print:h-[26px]">
            <td className="pr-3">{t.certificate.totals}</td>
            <td className="px-2 text-right tabular-nums text-muted">{formatPct(100, locale)}</td>
            <td className="px-2 text-right tabular-nums">{formatUsd(totals.budgetUsd, locale)}</td>
            <td className="px-2 text-right tabular-nums">{formatPct(totals.previousPct, locale, 1, 1)}</td>
            <td className="px-2 text-right">
              <Delta value={totals.periodPct} locale={locale} decimals={1} />
            </td>
            <td className="px-2 text-right tabular-nums">{formatPct(totals.accumulatedPct, locale, 1, 1)}</td>
            <td className="pl-2 text-right tabular-nums">{formatUsd(totals.periodUsd, locale)}</td>
          </tr>
        </tfoot>
      </table>

      <dl data-print="avoid-break" className="ml-auto mt-4 w-[320px] max-w-full print:mt-2">
        <SummaryRow label={t.certificate.subtotal} value={formatUsd(totals.periodUsd, locale)} />
        <SummaryRow label={t.certificate.retainage} value={formatUsd(-totals.retainageUsd, locale)} />
        <div className="flex items-baseline justify-between gap-6 pt-2">
          <dt className="text-[12px] font-medium text-ink">{t.certificate.net}</dt>
          <dd className="text-[15px] font-semibold tabular-nums text-ink">{formatUsd(totals.netUsd, locale)}</dd>
        </div>
      </dl>

      {/* Incidents */}
      <section data-print="avoid-break" className="mt-8 print:mt-5">
        <h2 className="mb-1 text-[11px] font-medium text-muted">{t.certificate.incidents}</h2>
        {derived.incidents.length === 0 ? (
          <p className="text-[12px] text-muted">{t.certificate.noIncidents}</p>
        ) : (
          <ul className="border-t border-subtle">
            {derived.incidents.map((a) => (
              <li key={a.id} className="flex items-baseline gap-2.5 border-b border-subtle py-1.5 print:py-1">
                <Dot tone={a.status === "open" ? (a.severity === "high" ? "flag" : "pending") : "ok"} className="translate-y-[-1px]" />
                <span className="min-w-0 flex-1 text-[12px]">{tx(a.message, locale)}</span>
                <span className="shrink-0 text-[11px] tabular-nums text-muted">
                  {a.status === "open" ? t.certificate.incidentOpen : t.certificate.incidentResolved} ·{" "}
                  {formatDateTime(a.createdAt, locale)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="print-cols-notes mt-6 grid grid-cols-[160px_1fr] print:mt-3 gap-x-6 gap-y-2 text-[12px] max-[700px]:grid-cols-1">
        <h2 className="text-[11px] font-medium text-muted">{t.certificate.supporting}</h2>
        <p className="font-mono text-[11px] text-secondary">
          {derived.approvedIds.length > 0 ? [...derived.approvedIds].sort().join(" · ") : t.certificate.none}
        </p>
        <h2 className="text-[11px] font-medium text-muted">{t.certificate.notes}</h2>
        <p className="text-[12px] leading-relaxed text-muted print:text-[11px] print:leading-snug">{t.certificate.notesText}</p>
      </section>

      {/* Footer */}
      <footer data-print="avoid-break" className="mt-auto pt-14 print:pt-5">
        <div className="grid grid-cols-2 gap-10">
          <div>
            <div className="h-10 border-b border-hairline print:h-6" />
            <div className="mt-1.5 text-[12px] text-ink">{t.certificate.reviewedBy(DEMO_REVIEWER)}</div>
          </div>
          <div>
            <div className="h-10 border-b border-hairline print:h-6" />
            <div className="mt-1.5 text-[12px] text-muted">{t.certificate.clientSignature}</div>
          </div>
        </div>
        <div className="mt-8 flex items-end justify-between gap-6 border-t border-hairline pt-3 text-[11px] text-aux print:mt-4">
          <div className="min-w-0">
            <span>{t.certificate.auditSeal}</span>
            <span className="mx-1.5">·</span>
            <span className="break-all font-mono">sha256:{derived.certificateHash}</span>
          </div>
          <span className="shrink-0 tabular-nums">{t.certificate.page}</span>
        </div>
      </footer>
    </article>
  );
}

/** Certificate N° 04 on a gray document canvas; prints as a clean A4 sheet. */
export function CertificateView() {
  const { t } = useI18n();
  const { toast } = useDemo();

  const exportPdf = () => {
    toast(t.toast.printReady);
    window.requestAnimationFrame(() => window.print());
  };

  return (
    <div data-print="flow" className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title={t.certificate.pageTitle}
        subtitle={t.certificate.pageSubtitle}
        actions={
          <Button variant="secondary" onClick={exportPdf}>
            <Printer size={14} strokeWidth={1.75} aria-hidden />
            {t.actions.exportPdf}
          </Button>
        }
      />
      <div data-print="flow" className="pane-scroll min-h-0 flex-1 overflow-y-auto bg-doc-canvas px-6 py-8 max-[960px]:px-3">
        <CertificateSheet />
      </div>
    </div>
  );
}
