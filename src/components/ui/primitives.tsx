"use client";

import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { formatConfidence, formatDelta } from "@/lib/format";
import { CONFIDENCE_THRESHOLD } from "@/lib/ai/schema";
import type { Locale } from "@/lib/types";

/* -------------------------------------------------------------------------- */
/* Button                                                                     */
/* -------------------------------------------------------------------------- */

type ButtonVariant = "primary" | "secondary" | "ghost" | "reject";
type ButtonSize = "md" | "sm";

const VARIANTS: Record<ButtonVariant, string> = {
  primary: "bg-ink text-white hover:bg-ink-hover disabled:bg-aux",
  secondary: "border border-hairline bg-white text-ink hover:bg-hover disabled:text-aux",
  ghost: "text-muted hover:bg-subtle hover:text-ink disabled:text-aux",
  reject: "border border-hairline bg-white text-reject hover:bg-hover disabled:text-aux",
};

const SIZES: Record<ButtonSize, string> = {
  md: "h-8 px-3 text-[13px]",
  sm: "h-7 px-2.5 text-[12px]",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  kbd?: string;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", size = "md", kbd, className, children, type = "button", ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn(
        "inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md font-medium transition-colors disabled:cursor-not-allowed",
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
      {...props}
    >
      {children}
      {kbd ? (
        <Kbd className={variant === "primary" ? "border-white/20 bg-white/10 text-white/80" : undefined}>{kbd}</Kbd>
      ) : null}
    </button>
  );
});

/* -------------------------------------------------------------------------- */
/* Kbd                                                                        */
/* -------------------------------------------------------------------------- */

export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <kbd
      className={cn(
        "inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-[4px] border border-hairline bg-hover px-[5px] font-sans text-[11px] font-medium tabular-nums leading-none text-muted",
        className,
      )}
    >
      {children}
    </kbd>
  );
}

/* -------------------------------------------------------------------------- */
/* Status dot                                                                 */
/* -------------------------------------------------------------------------- */

export type DotTone = "pending" | "ok" | "flag" | "muted" | "ink";

const DOT_TONES: Record<DotTone, string> = {
  pending: "bg-pending",
  ok: "bg-ok",
  flag: "bg-flag",
  muted: "bg-aux",
  ink: "bg-ink",
};

export function Dot({ tone, className, label }: { tone: DotTone; className?: string; label?: string }) {
  return (
    <span
      className={cn("inline-block size-1.5 shrink-0 rounded-full", DOT_TONES[tone], className)}
      aria-label={label}
      role={label ? "img" : undefined}
      aria-hidden={label ? undefined : true}
    />
  );
}

/* -------------------------------------------------------------------------- */
/* Progress bar (4px)                                                         */
/* -------------------------------------------------------------------------- */

export function ProgressBar({
  value,
  tone = "ink",
  className,
  label,
}: {
  value: number;
  tone?: "ink" | "flag";
  className?: string;
  label?: string;
}) {
  const clamped = Math.min(100, Math.max(0, value));
  return (
    <div
      className={cn("h-1 w-full overflow-hidden rounded-full bg-hairline", className)}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped)}
      aria-label={label}
    >
      <div
        className={cn("h-full rounded-full transition-[width] duration-500", tone === "flag" ? "bg-flag" : "bg-ink")}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Delta (+13% / −8%)                                                         */
/* -------------------------------------------------------------------------- */

export function Delta({
  value,
  locale,
  decimals = 0,
  className,
  muteZero = true,
}: {
  value: number;
  locale: Locale;
  decimals?: number;
  className?: string;
  muteZero?: boolean;
}) {
  const rounded = Number(value.toFixed(Math.max(decimals, 1)));
  return (
    <span
      className={cn(
        "tabular-nums",
        rounded > 0 && "text-positive",
        rounded < 0 && "text-negative",
        rounded === 0 && (muteZero ? "text-aux" : "text-muted"),
        className,
      )}
    >
      {formatDelta(value, locale, decimals)}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Confidence                                                                 */
/* -------------------------------------------------------------------------- */

export function Confidence({
  value,
  locale,
  reviewLabel,
  showLabel = false,
  className,
}: {
  value: number;
  locale: Locale;
  reviewLabel: string;
  showLabel?: boolean;
  className?: string;
}) {
  const low = value < CONFIDENCE_THRESHOLD;
  if (!low) {
    return <span className={cn("text-[12px] tabular-nums text-muted", className)}>{formatConfidence(value, locale)}</span>;
  }
  return (
    <span className={cn("inline-flex flex-col items-end gap-0.5", className)} title={reviewLabel}>
      <span className="inline-flex items-center gap-1.5 text-[12px] font-medium tabular-nums text-warn">
        <Dot tone="flag" />
        {formatConfidence(value, locale)}
      </span>
      {showLabel ? <span className="text-[11px] leading-none text-reject">{reviewLabel}</span> : null}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Labels and headers                                                         */
/* -------------------------------------------------------------------------- */

export function SectionLabel({ children, className, as: Tag = "h3" }: { children: ReactNode; className?: string; as?: "h2" | "h3" | "div" }) {
  return <Tag className={cn("text-[11px] font-medium text-muted", className)}>{children}</Tag>;
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header
      data-print="hide"
      className="flex h-[52px] shrink-0 items-center justify-between gap-4 border-b border-hairline bg-white px-6"
    >
      <div className="flex min-w-0 items-baseline gap-3">
        <h1 className="truncate text-[18px] font-medium leading-none text-ink">{title}</h1>
        {subtitle ? <p className="truncate text-[12px] text-muted">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </header>
  );
}

export function Th({
  children,
  align = "left",
  className,
}: {
  children?: ReactNode;
  align?: "left" | "right" | "center";
  className?: string;
}) {
  return (
    <th
      scope="col"
      className={cn(
        "h-8 whitespace-nowrap border-b border-hairline px-3 text-[11px] font-medium text-muted first:pl-0 last:pr-0",
        align === "right" && "text-right",
        align === "center" && "text-center",
        align === "left" && "text-left",
        className,
      )}
    >
      {children}
    </th>
  );
}
