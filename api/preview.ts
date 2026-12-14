/**
 * POST /api/preview
 *
 * A rule in, the concrete change it would make out: per channel, which items go
 * from what to what, which will be refused, and what it moves a week if volume
 * holds. Nothing is changed and nothing is sent.
 */
import { endpoint } from "../server/http.js";
import { type Deps, previewBody, realDeps } from "../server/schema.js";
import { buildState, checkHistory } from "../src/core/channels.js";
import { checkRule, preview } from "../src/core/rule.js";

export function createHandler(_deps: Deps) {
  return endpoint(previewBody, (body) => {
    const h = checkHistory(body.history, body.confirmed);
    if (!h.ok) return { error: h.error };
    const r = checkRule(body.rule);
    if (!r.ok) return { error: r.error };
    return preview(buildState(h.value.history, h.value.confirmed), r.value);
  });
}

const handle = createHandler(realDeps);

export function POST(request: Request): Promise<Response> {
  return handle(request);
}
