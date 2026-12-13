/**
 * The visitor's session: the pushes this browser has made, the names it has
 * confirmed, and the changes it has proposed. Kept in the browser, sent with every
 * request, and moved along by these pure functions, so the rules of the flow (what
 * counts as done, what a rollback puts back, which channel said yes and changed
 * nothing) are tested here rather than in a component.
 *
 * Nothing here reads a clock or a random source: times and ids are passed in.
 */
import { CHANNEL_ORDER } from "./catalog.js";
import type { Preview, PreviewRow, Warning } from "./rule.js";
import type {
  ChannelId,
  MenuItemId,
  PlannedOp,
  PublishResult,
  Push,
  PushMode,
  VerifyCheck,
  VerifyResult,
} from "./types.js";

export type ChangeStatus = "pending" | "running" | "done" | "partly" | "rejected" | "replaced";

/** One send to one channel and the look that followed it. */
export interface Attempt {
  readonly mode: PushMode;
  readonly said: PublishResult;
  readonly saw: VerifyResult;
}

export interface Change {
  readonly id: string;
  readonly createdAt: string;
  readonly summary: string;
  readonly ops: Record<ChannelId, PlannedOp[]>;
  readonly rows: PreviewRow[];
  readonly warnings: Warning[];
  readonly weeklyCents: number;
  readonly status: ChangeStatus;
  readonly runs: Partial<Record<ChannelId, { readonly attempts: Attempt[] }>>;
  readonly approvedAt?: string;
  readonly finishedAt?: string;
  /** Set on the change a rollback undoes. */
  readonly rolledBack?: boolean;
  /** Set on the rollback itself: the id of the change it undoes. */
  readonly rollbackOf?: string;
}

export interface Session {
  readonly history: Push[];
  readonly confirmed: string[];
  readonly changes: Change[];
}

export const blankSession = (): Session => ({ history: [], confirmed: [], changes: [] });

/** An id a person can read out: CH- and seven characters from the time and a random draw. */
export function changeId(nowMs: number, random: number): string {
  const t = nowMs.toString(36).toUpperCase().slice(-5);
  const r = Math.floor(random * 36 ** 2)
    .toString(36)
    .toUpperCase()
    .padStart(2, "0");
  return `CH-${t}${r}`;
}

export const pendingChange = (s: Session): Change | null => s.changes.find((c) => c.status === "pending") ?? null;

/** The channels a change sends anything to, in channel order. */
export const changeChannels = (c: Change): ChannelId[] => CHANNEL_ORDER.filter((ch) => (c.ops[ch]?.length ?? 0) > 0);

export const priceCount = (c: Change): number => changeChannels(c).reduce((sum, ch) => sum + c.ops[ch].length, 0);

/** The latest check for every item on a channel, across all attempts. */
export function finalChecks(c: Change, ch: ChannelId): VerifyCheck[] {
  const seen = new Map<MenuItemId, VerifyCheck>();
  for (const a of c.runs[ch]?.attempts ?? []) for (const k of a.saw.checks) seen.set(k.itemId, k);
  return [...seen.values()];
}

/** A channel is done only when every price meant for it has been seen on it. */
export function channelOk(c: Change, ch: ChannelId): boolean {
  const checks = finalChecks(c, ch);
  return checks.length === (c.ops[ch]?.length ?? 0) && checks.every((k) => k.ok);
}

/**
 * Where a channel stands for a change:
 *   waiting       nothing sent yet
 *   live          every price seen on the channel
 *   silent-no-op  the channel said yes to everything and the look found prices unchanged
 *   refused       the channel said no to some of it
 */
export type Verdict = "waiting" | "live" | "silent-no-op" | "refused";

export function verdict(c: Change, ch: ChannelId): Verdict {
  const attempts = c.runs[ch]?.attempts ?? [];
  const last = attempts.at(-1);
  if (!last) return "waiting";
  if (channelOk(c, ch)) return "live";
  return last.said.refused.length === 0 ? "silent-no-op" : "refused";
}

/** The ops still not seen on a channel, to send again. */
export function missedOps(c: Change, ch: ChannelId): PlannedOp[] {
  const missed = new Set(
    finalChecks(c, ch)
      .filter((k) => !k.ok)
      .map((k) => k.itemId),
  );
  return (c.ops[ch] ?? []).filter((o) => missed.has(o.itemId));
}

/** Once every channel has had at least one attempt, a running change is done or partly live. */
export function settle(c: Change, at: string): Change {
  if (c.status !== "running") return c;
  const chs = changeChannels(c);
  if (chs.some((ch) => !(c.runs[ch]?.attempts.length ?? 0))) return c;
  return { ...c, status: chs.every((ch) => channelOk(c, ch)) ? "done" : "partly", finishedAt: at };
}

/** Record one attempt on one channel, then settle. A retry can turn "partly" back into "done". */
export function recordAttempt(c: Change, ch: ChannelId, attempt: Attempt, at: string): Change {
  const attempts = [...(c.runs[ch]?.attempts ?? []), attempt];
  const status: ChangeStatus = c.status === "partly" ? "running" : c.status;
  return settle({ ...c, status, runs: { ...c.runs, [ch]: { attempts } } }, at);
}

/** The push that sends a set of ops for a change to one channel, carrying the names confirmed so far. */
export const pushFor = (
  c: Change,
  ch: ChannelId,
  mode: PushMode,
  ops: readonly PlannedOp[],
  confirmed: readonly string[],
): Push => ({
  channel: ch,
  mode,
  ops: ops.map(({ itemId, cents }) => ({ itemId, cents })),
  confirmed: [...confirmed],
  changeId: c.id,
});

/** Propose a change from a preview. Any change still waiting is replaced by it. */
export function propose(s: Session, p: Preview, id: string, at: string): Session {
  const change: Change = {
    id,
    createdAt: at,
    summary: p.summary,
    ops: p.ops,
    rows: p.rows,
    warnings: p.warnings,
    weeklyCents: p.weeklyCents,
    status: "pending",
    runs: {},
  };
  return { ...s, changes: [...s.changes.map(replacePending), change] };
}

const replacePending = (c: Change): Change => (c.status === "pending" ? { ...c, status: "replaced" } : c);

/** Update one change by id. */
export const updateChange = (s: Session, id: string, fn: (c: Change) => Change): Session => ({
  ...s,
  changes: s.changes.map((c) => (c.id === id ? fn(c) : c)),
});

/** A rollback is a new change, proposed and approved like any other, that puts back each `from` price. */
export function rollback(s: Session, id: string, newId: string, at: string): Session {
  const c = s.changes.find((x) => x.id === id);
  if (!c) return s;
  const ops = Object.fromEntries(
    CHANNEL_ORDER.map((ch) => [ch, (c.ops[ch] ?? []).map((o) => ({ itemId: o.itemId, cents: o.from, from: o.cents }))]),
  ) as Record<ChannelId, PlannedOp[]>;
  const rows: PreviewRow[] = c.rows.map((r) => ({
    ...r,
    channels: Object.fromEntries(
      Object.entries(r.channels).map(([ch, x]) => [
        ch,
        { ...x, from: x.to, to: x.from, leftBefore: x.leftAfter, leftAfter: x.leftBefore, leftPctAfter: null },
      ]),
    ),
  }));
  const undo: Change = {
    id: newId,
    createdAt: at,
    summary: `undo of ${c.id}: ${c.summary}`,
    ops,
    rows,
    warnings: [],
    weeklyCents: -c.weeklyCents,
    status: "pending",
    runs: {},
    rollbackOf: c.id,
  };
  return {
    ...s,
    changes: [...s.changes.map((x) => (x.id === id ? { ...x, rolledBack: true } : replacePending(x))), undo],
  };
}

/** Confirm, as a person, that a channel's listing is the item it claims to be. Once, never guessed. */
export function confirmName(s: Session, key: string): Session {
  return s.confirmed.includes(key) ? s : { ...s, confirmed: [...s.confirmed, key] };
}

/** The change to show on the approve step: the one asked for, else the pending one, else the latest run. */
export function currentChange(s: Session, wanted: string | null): Change | null {
  if (wanted) return s.changes.find((c) => c.id === wanted) ?? null;
  return (
    pendingChange(s) ??
    [...s.changes].reverse().find((c) => c.status === "done" || c.status === "partly" || c.status === "running") ??
    null
  );
}

/** For the log: when a channel was last looked at, whether all was live then, and how many tries it took. */
export function lastSeen(c: Change, ch: ChannelId): { ok: boolean; at: string; tries: number } | null {
  const attempts = c.runs[ch]?.attempts ?? [];
  const last = attempts.at(-1);
  if (!last) return null;
  return { ok: channelOk(c, ch), at: last.saw.at, tries: attempts.length };
}
