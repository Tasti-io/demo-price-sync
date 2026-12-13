/**
 * The visitor's session, kept in this browser only: the pushes made, the names
 * confirmed, the changes proposed. Every request sends it; the server rebuilds the
 * channels from it and keeps nothing. "Reset the demo" puts everything back.
 *
 * A tiny external store (useSyncExternalStore), so the long approve run can always
 * read the latest session between awaits without stale closures.
 */
import { useSyncExternalStore } from "react";
import { z } from "zod";
import { blankSession, type Session } from "../core/session";

const KEY = "tasti-price-sync.v2";

// Loose on purpose: the server checks every push again on every request, so this
// only has to keep a corrupted or older store from crashing the page.
const stored = z.object({
  history: z.array(z.unknown()),
  confirmed: z.array(z.string()),
  changes: z.array(z.object({ id: z.string(), status: z.string(), ops: z.record(z.string(), z.unknown()) }).loose()),
});

function load(): Session {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (stored.safeParse(raw).success) return raw as Session;
  } catch {
    // Private window or blocked storage: the demo still runs, it just forgets.
  }
  return blankSession();
}

let current: Session = typeof localStorage === "undefined" ? blankSession() : load();
const listeners = new Set<() => void>();

export const sessionStore = {
  get: (): Session => current,
  set(next: Session | ((s: Session) => Session)) {
    current = typeof next === "function" ? next(current) : next;
    try {
      localStorage.setItem(KEY, JSON.stringify(current));
    } catch {
      // See load().
    }
    for (const l of listeners) l();
  },
  reset() {
    sessionStore.set(blankSession());
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

export function useSession(): Session {
  return useSyncExternalStore(sessionStore.subscribe, sessionStore.get, sessionStore.get);
}
