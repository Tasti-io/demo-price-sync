/**
 * The five channels, simulated, and the two ways a handoff to them fails.
 *
 * There is no database. The visitor's browser keeps a list of every push it has
 * made; each request sends that list back, and the state of every channel is
 * rebuilt from Harbour's starting menu by replaying it. Nothing a visitor does is
 * seen by anybody else.
 *
 * Each channel has two faces, kept apart on purpose:
 *
 *   publish()  what the channel SAYS when you send it a change
 *   verify()   what the channel actually SHOWS when you look afterwards
 *
 * For three channels they agree. For two they do not, in the two ways that make
 * menu syncing a job rather than a button:
 *
 *   Uber Eats  a bulk update returns success, and items that carry modifier groups
 *              quietly keep their old price. Re-sent one item at a time, they move.
 *   Skip       an item whose name nobody has confirmed is refused as not found.
 *
 * These are illustrations of failure modes, not a description of how either app's
 * real API behaves. The point is the re-read: a tool that trusts publish() reports
 * a clean run on both of them.
 *
 * No clock in here: the time a channel answered is passed in by the caller.
 */
import { listings as startingListings } from "../harbour/index.js";
import { CHANNEL_ORDER, channel, isChannelId, item } from "./catalog.js";
import type {
  ChannelState,
  Checked,
  Listing,
  MenuItemId,
  Op,
  PublishResult,
  Push,
  PushMode,
  VerifyResult,
} from "./types.js";

/** Bounds on what a browser may send. A real session is a handful of pushes. */
export const LIMITS = {
  maxPushes: 80,
  maxOps: 60,
  minCents: 100,
  maxCents: 10_000,
  maxConfirmed: 100,
} as const;

/** "channel:itemId", the key a confirmed name is stored under. */
export const nameKey = (channelId: string, itemId: string) => `${channelId}:${itemId}`;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * Check the history a browser sent. Anything malformed is refused whole rather
 * than partly applied, because a half-trusted history is a state nobody can
 * reason about.
 */
export function checkHistory(raw: unknown, confirmedRaw?: unknown): Checked<{ history: Push[]; confirmed: string[] }> {
  if (raw != null && !Array.isArray(raw)) return { ok: false, error: "history must be a list" };
  const list: unknown[] = raw ?? [];
  if (list.length > LIMITS.maxPushes)
    return { ok: false, error: "that is a long session; reset the demo to start again" };
  const history: Push[] = [];
  for (const p of list) {
    if (!isRecord(p) || !isChannelId(p.channel)) return { ok: false, error: "unknown channel in history" };
    if (p.mode !== "bulk" && p.mode !== "item") return { ok: false, error: "unknown push mode in history" };
    if (!Array.isArray(p.ops) || p.ops.length > LIMITS.maxOps) return { ok: false, error: "bad push in history" };
    const ops: Op[] = [];
    for (const op of p.ops as unknown[]) {
      if (!isRecord(op) || typeof op.itemId !== "string" || !isMenuItemId(op.itemId)) {
        return { ok: false, error: "unknown item in history" };
      }
      const c = op.cents;
      if (typeof c !== "number" || !Number.isInteger(c) || c < LIMITS.minCents || c > LIMITS.maxCents) {
        return { ok: false, error: "price out of range in history" };
      }
      ops.push({ itemId: op.itemId, cents: c });
    }
    if (p.confirmed != null && !Array.isArray(p.confirmed)) return { ok: false, error: "bad confirmations in history" };
    const confirmed = cleanConfirmed(p.confirmed);
    history.push({ channel: p.channel, mode: p.mode as PushMode, ops, ...(confirmed.length ? { confirmed } : {}) });
  }
  return { ok: true, value: { history, confirmed: cleanConfirmed(confirmedRaw) } };
}

/** Confirmed names are short strings; anything else is dropped, not trusted. */
function cleanConfirmed(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((k): k is string => typeof k === "string" && k.length < 64).slice(0, LIMITS.maxConfirmed);
}

function isMenuItemId(id: string): id is MenuItemId {
  try {
    item(id);
    return true;
  } catch {
    return false;
  }
}

const find = (listing: readonly Listing[], itemId: MenuItemId) => listing.find((l) => l.itemId === itemId);

/** Whether a Skip listing is matched, either before this push or by a name confirmed with it. */
const skipMatched = (l: Listing, push: Push) =>
  l.mapping === "confirmed" || (push.confirmed ?? []).includes(nameKey("skip", l.itemId));

/** What a push actually changes on the channel, which is not always what was sent. */
export function applied(push: Push, listing: readonly Listing[]): Op[] {
  return push.ops.filter((op) => {
    const l = find(listing, op.itemId);
    if (!l) return false;
    if (push.channel === "skip" && !skipMatched(l, push)) return false;
    if (push.channel === "ubereats" && push.mode === "bulk" && item(op.itemId).modifiers) return false;
    return true;
  });
}

/** Every channel's menu as it stands after replaying the history. A fresh object every call. */
export function buildState(history: readonly Push[], confirmed: readonly string[]): ChannelState {
  const listings = startingListings() as unknown as ChannelState["listings"];
  for (const push of history) {
    const listing = listings[push.channel];
    for (const op of applied(push, listing)) {
      const l = find(listing, op.itemId);
      if (l) l.cents = op.cents;
    }
  }
  // Names a person has confirmed on this page count as confirmed from now on.
  const ok = new Set(confirmed);
  for (const c of CHANNEL_ORDER) for (const l of listings[c]) if (ok.has(nameKey(c, l.itemId))) l.mapping = "confirmed";
  return { listings };
}

/** What the channel says when it receives a push. */
export function publish(state: ChannelState, push: Push, at: string): PublishResult {
  const listing = state.listings[push.channel];
  const accepted: MenuItemId[] = [];
  const refused: PublishResult["refused"] = [];
  for (const op of push.ops) {
    const l = find(listing, op.itemId);
    if (!l) refused.push({ itemId: op.itemId, reason: "item not on this channel" });
    else if (push.channel === "skip" && !skipMatched(l, push)) {
      refused.push({ itemId: op.itemId, reason: `item not found: "${l.name}" is not matched to anything on our side` });
    } else accepted.push(op.itemId); // Uber's bulk call lands here too: it says yes
  }
  return { channel: push.channel, label: channel(push.channel).label, accepted, refused, at };
}

/**
 * Look at the channel afterwards, independently of what publish() said, and
 * compare every price we meant to set with the price it now shows.
 */
export function verify(stateAfter: ChannelState, push: Push, at: string): VerifyResult {
  const listing = stateAfter.listings[push.channel];
  const checks = push.ops.map((op) => {
    const shows = find(listing, op.itemId)?.cents ?? null;
    return {
      itemId: op.itemId,
      name: item(op.itemId).name,
      wantCents: op.cents,
      showsCents: shows,
      ok: shows === op.cents,
    };
  });
  return { channel: push.channel, checks, ok: checks.every((c) => c.ok), at };
}
