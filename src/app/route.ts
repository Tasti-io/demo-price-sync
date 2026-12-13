/**
 * Each step has its own link: #/menu, #/margins, #/change, #/approve, #/log, with an
 * optional query (#/change?fix=1, #/approve?id=CH-...). A hash that does not start
 * with "#/" is an ordinary in-page anchor (#how, #tool) and leaves the step alone.
 */
import { useEffect, useState } from "react";

export const STEPS = [
  { id: "menu", n: 1, label: "Menu everywhere", short: "Menu" },
  { id: "margins", n: 2, label: "What each sale leaves", short: "Margins" },
  { id: "change", n: 3, label: "Make a change", short: "Change" },
  { id: "approve", n: 4, label: "Approve", short: "Approve" },
  { id: "log", n: 5, label: "Log", short: "Log" },
] as const;

export type StepId = (typeof STEPS)[number]["id"];

export interface Route {
  step: StepId;
  params: URLSearchParams;
}

export function parseHash(hash: string, fallback: Route = { step: "menu", params: new URLSearchParams() }): Route {
  if (!hash.startsWith("#/")) return fallback;
  const [path = "", query = ""] = hash.slice(2).split("?");
  const step = STEPS.find((s) => s.id === path)?.id;
  return step ? { step, params: new URLSearchParams(query) } : fallback;
}

export const href = (step: StepId, params?: Record<string, string>): string => {
  const q = params ? new URLSearchParams(params).toString() : "";
  return `#/${step}${q ? `?${q}` : ""}`;
};

/** Go to a step, and bring the tool into view if the visitor has scrolled away from it. */
export function go(step: StepId, params?: Record<string, string>): void {
  window.location.hash = href(step, params);
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => {
    const r = parseHash(window.location.hash);
    // Old links (/change?fix=1) arrive with the query outside the hash.
    if (r.step === "change" && new URLSearchParams(window.location.search).get("fix") === "1") r.params.set("fix", "1");
    return r;
  });
  useEffect(() => {
    const onHash = () => setRoute((prev) => parseHash(window.location.hash, prev));
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  return route;
}
