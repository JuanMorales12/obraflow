"use client";

import { I18nProvider } from "@/components/providers/i18n-provider";
import { DemoStoreProvider, useDemo } from "@/components/providers/demo-store";
import { Sidebar } from "@/components/shell/sidebar";
import { ToastViewport } from "@/components/shell/toast-viewport";
import { InboxView } from "@/components/inbox/inbox-view";
import { BoardView } from "@/components/board/board-view";
import { CertificateView } from "@/components/certificate/certificate-view";
import { AuditView } from "@/components/audit/audit-view";

function Shell() {
  const { state } = useDemo();
  return (
    <div data-print="flow" className="flex h-dvh overflow-hidden bg-white text-ink">
      <Sidebar />
      <main data-print="flow" className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {state.view === "inbox" ? <InboxView /> : null}
        {state.view === "board" ? <BoardView /> : null}
        {state.view === "certificate" ? <CertificateView /> : null}
        {state.view === "audit" ? <AuditView /> : null}
      </main>
      <ToastViewport />
    </div>
  );
}

/** Client app shell: zero-login demo mode, all state in the browser. */
export function ObraFlowApp() {
  return (
    <I18nProvider>
      <DemoStoreProvider>
        <Shell />
      </DemoStoreProvider>
    </I18nProvider>
  );
}
