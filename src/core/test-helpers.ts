/**
 * Shared by the tests: run an approved change the way the approve step does, one
 * channel at a time, send then record then look. Not imported by the app.
 */

import { CHANNEL_ORDER } from "./catalog.js";
import { buildState, publish, verify } from "./channels.js";
import { checkRule, type Rule } from "./rule.js";
import type { ChannelId, Op, PublishResult, Push, PushMode, VerifyResult } from "./types.js";

export const AT = "2026-12-13T18:00:00.000Z";

export function rule(raw: unknown): Rule {
  const r = checkRule(raw);
  if (!r.ok) throw new Error(r.error);
  return r.value;
}

export function run(
  history: Push[],
  confirmed: readonly string[],
  ops: Partial<Record<ChannelId, readonly Op[]>>,
  mode: PushMode = "bulk",
): Partial<Record<ChannelId, { said: PublishResult; saw: VerifyResult }>> {
  const results: Partial<Record<ChannelId, { said: PublishResult; saw: VerifyResult }>> = {};
  for (const ch of CHANNEL_ORDER) {
    const list = ops[ch];
    if (!list?.length) continue;
    const push: Push = {
      channel: ch,
      mode,
      ops: list.map(({ itemId, cents }) => ({ itemId, cents })),
      confirmed: [...confirmed],
    };
    const said = publish(buildState(history, confirmed), push, AT);
    history.push(push);
    const saw = verify(buildState(history, confirmed), push, AT);
    results[ch] = { said, saw };
  }
  return results;
}

/** Unwrap a value the test knows is there. */
export function must<T>(v: T | null | undefined, what = "value"): T {
  if (v == null) throw new Error(`expected a ${what}`);
  return v;
}
