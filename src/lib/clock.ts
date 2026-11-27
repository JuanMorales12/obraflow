import { useSyncExternalStore } from "react";

/**
 * Demo clock. The demo is anchored to 27 Nov 2026, 14:06 (Buenos Aires) so
 * seed data reads naturally ("14 min ago") on any date. Time advances with the
 * real session: new events are stamped DEMO_NOW + time since page load.
 */

export const DEMO_NOW_ISO = "2026-11-27T14:06:00-03:00";
export const DEMO_NOW_MS = Date.parse(DEMO_NOW_ISO);

export function demoNowMs(): number {
  const elapsed = typeof performance !== "undefined" ? performance.now() : 0;
  return DEMO_NOW_MS + Math.round(elapsed);
}

export function demoNowIso(): string {
  return new Date(demoNowMs()).toISOString();
}

let snapshot = DEMO_NOW_MS;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;

function tick() {
  snapshot = demoNowMs();
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (timer === null) {
    snapshot = demoNowMs();
    timer = setInterval(tick, 30_000);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  };
}

/** Current demo time in ms, refreshed every 30 s. Server render uses DEMO_NOW. */
export function useDemoNow(): number {
  return useSyncExternalStore(
    subscribe,
    () => snapshot,
    () => DEMO_NOW_MS,
  );
}
