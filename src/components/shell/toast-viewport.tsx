"use client";

import { useEffect } from "react";
import { AlertCircle, Check } from "lucide-react";
import { useDemo, type Toast } from "@/components/providers/demo-store";

const TOAST_MS = 2000;

function ToastItem({ toast, onDismiss }: { toast: Toast; onDismiss: (id: number) => void }) {
  useEffect(() => {
    const timer = setTimeout(() => onDismiss(toast.id), toast.tone === "error" ? TOAST_MS * 2 : TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast.id, toast.tone, onDismiss]);

  const Icon = toast.tone === "error" ? AlertCircle : Check;
  return (
    <div
      role={toast.tone === "error" ? "alert" : "status"}
      className="pointer-events-auto flex max-w-[420px] items-center gap-2 rounded-md bg-ink px-3 py-2 text-[13px] text-white shadow-sm"
    >
      <Icon size={14} strokeWidth={2} aria-hidden className="shrink-0" />
      <span className="tabular-nums">{toast.message}</span>
    </div>
  );
}

export function ToastViewport() {
  const { state, dismissToast } = useDemo();
  return (
    <div
      data-print="hide"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-5 z-50 flex flex-col items-center gap-2"
    >
      {state.toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} onDismiss={dismissToast} />
      ))}
    </div>
  );
}
