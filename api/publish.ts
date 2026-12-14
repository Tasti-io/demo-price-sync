/**
 * POST /api/publish
 *
 * Send one channel its part of an approved change, and report what the channel
 * said. Saying is not doing: /api/verify is the separate look afterwards.
 */
import { endpoint } from "../server/http.js";
import { type Deps, publishBody, realDeps } from "../server/schema.js";
import { buildState, checkHistory, publish } from "../src/core/channels.js";

export function createHandler(deps: Deps) {
  return endpoint(publishBody, (body) => {
    const h = checkHistory([...(body.history ?? []), body.push], body.confirmed);
    if (!h.ok) return { error: h.error };
    const push = h.value.history.at(-1);
    if (!push) return { error: "nothing to publish" };
    const before = buildState(h.value.history.slice(0, -1), h.value.confirmed);
    return publish(before, push, deps.now().toISOString());
  });
}

const handle = createHandler(realDeps);

export function POST(request: Request): Promise<Response> {
  return handle(request);
}
