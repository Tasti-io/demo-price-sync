/**
 * POST /api/verify
 *
 * Look at a channel after a push, independently of what it said when it received
 * it, and compare every intended price with what it now shows. The push looked at
 * is the last one in the history the browser sends.
 */
import { endpoint } from "../server/http.js";
import { type Deps, realDeps, verifyBody } from "../server/schema.js";
import { buildState, checkHistory, verify } from "../src/core/channels.js";

export function createHandler(deps: Deps) {
  return endpoint(verifyBody, (body) => {
    const h = checkHistory(body.history, body.confirmed);
    if (!h.ok) return { error: h.error };
    const push = h.value.history.at(-1);
    if (!push) return { error: "nothing to verify" };
    return verify(buildState(h.value.history, h.value.confirmed), push, deps.now().toISOString());
  });
}

const handle = createHandler(realDeps);

export function POST(request: Request): Promise<Response> {
  return handle(request);
}
