import { useEffect, useState } from "react";
import type { Snapshot } from "../core/snapshot";
import { fetchState } from "./api";
import { useSession } from "./session-store";

/**
 * The current state of every channel, refetched whenever this browser's history or
 * confirmed names change. Keeps the last answer on screen while the next one loads.
 */
export function useSnapshot(): { data: Snapshot | null; error: string | null } {
  const session = useSession();
  const [data, setData] = useState<Snapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const key = `${session.history.length}:${session.confirmed.join(",")}`;

  // biome-ignore lint/correctness/useExhaustiveDependencies: refetch only when the history or names change
  useEffect(() => {
    const ctl = new AbortController();
    fetchState(session, ctl.signal)
      .then((s) => {
        setData(s);
        setError(null);
      })
      .catch((e: unknown) => {
        if (!ctl.signal.aborted) setError(e instanceof Error ? e.message : "could not load the channels");
      });
    return () => ctl.abort();
  }, [key]);

  return { data, error };
}
