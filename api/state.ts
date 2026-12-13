/**
 * POST /api/state
 *
 * Every channel's menu as it stands, where it breaks Harbour's rule, and what each
 * item is left with on each channel. Rebuilt from the history the browser sends;
 * nothing is stored here.
 */
import { endpoint } from "../server/http.js";
import { type Deps, realDeps, stateBody } from "../server/schema.js";
import { buildState, checkHistory } from "../src/core/channels.js";
import { snapshot } from "../src/core/snapshot.js";

export function createHandler(_deps: Deps) {
  return endpoint(stateBody, (body) => {
    const h = checkHistory(body.history, body.confirmed);
    if (!h.ok) return { error: h.error };
    return snapshot(buildState(h.value.history, h.value.confirmed));
  });
}

const handle = createHandler(realDeps);

export function POST(request: Request): Promise<Response> {
  return handle(request);
}
