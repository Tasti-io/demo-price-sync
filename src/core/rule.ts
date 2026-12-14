/**
 * A change, said once as a rule, and what it does everywhere.
 *
 * The person proposing writes a rule ("+$1 on bowls", "plates to 30% food cost").
 * preview() turns it into concrete prices per channel, applying Harbour's app rule
 * and its rounding, says in advance which will be refused, and what the change moves
 * a week if volume holds. It never touches the state it is given.
 */
import { CATEGORIES, type Category, MENU, type MenuItem, type MenuItemId } from "../harbour/index.js";
import { CHANNEL_ORDER, channel, item as menuItem } from "./catalog.js";
import { foodCents, listedOnFor, listingOf, margin, posRound, tillPrice, wantedPrice, weeklyUnits } from "./pricing.js";
import type { ChannelId, ChannelState, Checked, PlannedOp } from "./types.js";

export type ActionType = "add-cents" | "add-pct" | "target-food-pct";

export interface Rule {
  readonly scope: { readonly category: Category | null; readonly itemIds: readonly MenuItemId[] };
  /** Absent when the rule only brings drifted prices back in line. */
  readonly action: { readonly type: ActionType; readonly value: number } | null;
  readonly fixDrift: boolean;
}

/** How far one rule may move a price. Outside these, it is refused before anything is computed. */
export const RULE_LIMITS = {
  addCents: [-500, 500],
  addPct: [-20, 30],
  targetPct: [15, 45],
} as const satisfies Record<string, readonly [number, number]>;

const ACTIONS: readonly ActionType[] = ["add-cents", "add-pct", "target-food-pct"];
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Validate a rule from the page. Returns the rule, or the reason in words. */
export function checkRule(raw: unknown): Checked<Rule> {
  const r = isRecord(raw) ? raw : {};
  const scope = isRecord(r.scope) ? r.scope : {};
  const itemIds = Array.isArray(scope.itemIds)
    ? (scope.itemIds.filter((id) => typeof id === "string" && MENU.some((m) => m.id === id)) as MenuItemId[])
    : [];
  const category = (CATEGORIES as readonly unknown[]).includes(scope.category) ? (scope.category as Category) : null;
  const fixDrift = r.fixDrift === true;
  if (!category && !itemIds.length && !fixDrift)
    return { ok: false, error: "pick a category or some items, or tick fix drift" };
  if (!category && !itemIds.length)
    return { ok: true, value: { scope: { category, itemIds }, action: null, fixDrift } };

  const action = isRecord(r.action) ? r.action : {};
  const type = action.type;
  const value = typeof action.value === "number" ? action.value : Number(action.value);
  const within = ([lo, hi]: readonly [number, number]) => Number.isFinite(value) && value >= lo && value <= hi;
  if (!ACTIONS.includes(type as ActionType)) return { ok: false, error: "unknown kind of change" };
  if (type === "add-cents" && !(within(RULE_LIMITS.addCents) && Number.isInteger(value))) {
    return { ok: false, error: "a change of up to $5 either way, in whole cents" };
  }
  if (type === "add-pct" && !within(RULE_LIMITS.addPct)) return { ok: false, error: "between -20% and +30%" };
  if (type === "target-food-pct" && !within(RULE_LIMITS.targetPct)) {
    return { ok: false, error: "a food cost target between 15% and 45%" };
  }
  return { ok: true, value: { scope: { category, itemIds }, action: { type: type as ActionType, value }, fixDrift } };
}

/** The new till price for an item under a rule's action. */
export function newTillPrice(item: MenuItem, current: number, action: NonNullable<Rule["action"]>): number {
  if (action.type === "add-cents") return posRound(current + action.value);
  if (action.type === "add-pct") return posRound(current * (1 + action.value / 100));
  return posRound(foodCents(item) / (action.value / 100)); // target-food-pct
}

/** The rule in words, lower case, as it appears in a sentence. */
export function describe(rule: Rule): string {
  const n = rule.scope.itemIds.length;
  const what = rule.scope.category
    ? `all ${rule.scope.category.toLowerCase()}`
    : n
      ? `${n} item${n === 1 ? "" : "s"}`
      : null;
  const a = rule.action;
  const how = !a
    ? ""
    : a.type === "add-cents"
      ? `${a.value >= 0 ? "+" : "-"}$${(Math.abs(a.value) / 100).toFixed(2)}`
      : a.type === "add-pct"
        ? `${a.value >= 0 ? "+" : ""}${a.value}%`
        : `priced to ${a.value}% food cost`;
  const parts: string[] = [];
  if (what && how) parts.push(`${what} ${how}`);
  if (rule.fixDrift) parts.push("every app price brought back to policy");
  return parts.join(", and ");
}

export interface PreviewCell {
  readonly from: number;
  readonly to: number;
  readonly moves: boolean;
  /** What a sale leaves before and after, on channels that take orders. */
  readonly leftBefore: number | null;
  readonly leftAfter: number | null;
  readonly leftPctAfter: number | null;
}

export interface PreviewRow {
  readonly itemId: MenuItemId;
  readonly name: string;
  readonly category: Category;
  readonly channels: Partial<Record<ChannelId, PreviewCell>>;
}

export interface Warning {
  readonly channel: ChannelId;
  readonly itemId: MenuItemId;
  readonly text: string;
}

export interface Preview {
  readonly summary: string;
  readonly rule: Rule;
  readonly rows: PreviewRow[];
  readonly ops: Record<ChannelId, PlannedOp[]>;
  readonly warnings: Warning[];
  readonly counts: Record<ChannelId, number>;
  /** Units a week times the change in price, per channel, before tax. If volume holds. */
  readonly weeklyCents: number;
  /** 52 weeks over 12 months, so a month is the average month, not four weeks. */
  readonly monthlyCents: number;
}

const emptyByChannel = <T>(make: () => T) =>
  Object.fromEntries(CHANNEL_ORDER.map((c) => [c, make()])) as Record<ChannelId, T>;

/**
 * Turn a rule into a concrete change: per channel, which items go from what to
 * what. The current state is not touched; this is a proposal.
 */
export function preview(state: ChannelState, rule: Rule): Preview {
  const hasScope = Boolean(rule.scope.category || rule.scope.itemIds.length);
  const inScope = (m: MenuItem) =>
    rule.scope.category ? m.category === rule.scope.category : rule.scope.itemIds.includes(m.id);
  const ops = emptyByChannel<PlannedOp[]>(() => []);
  const rows: PreviewRow[] = [];
  const warnings: Warning[] = [];

  for (const it of MENU) {
    const curPos = tillPrice(state, it.id);
    const scoped = hasScope && inScope(it) && rule.action !== null;
    const targetPos = scoped && rule.action ? newTillPrice(it, curPos, rule.action) : curPos;
    const cells: Partial<Record<ChannelId, PreviewCell>> = {};
    let touched = false;

    for (const c of CHANNEL_ORDER) {
      const listing = listingOf(state, c, it.id);
      if (!listing) continue;
      const want = wantedPrice(c, targetPos);
      const moves = scoped ? listing.cents !== want : rule.fixDrift && c !== "square" && listing.cents !== want;
      const to = moves ? want : listing.cents;
      const sells = channel(c).takesOrders;
      const before = sells ? margin(it, c, listing.cents) : null;
      const after = sells ? margin(it, c, to) : null;
      cells[c] = {
        from: listing.cents,
        to,
        moves,
        leftBefore: before?.leftCents ?? null,
        leftAfter: after?.leftCents ?? null,
        leftPctAfter: after?.leftPct ?? null,
      };
      if (moves) {
        touched = true;
        ops[c].push({ itemId: it.id, cents: to, from: listing.cents });
        if (listing.mapping !== "confirmed") {
          warnings.push({
            channel: c,
            itemId: it.id,
            text: `${channel(c).label} shows "${listing.name}", a name nobody has confirmed as ${it.name}. It will be refused until someone does.`,
          });
        }
      }
    }
    if (scoped && !listingOf(state, "skip", it.id) && !it.roomOnly && it.category !== "Coffee") {
      warnings.push({
        channel: "skip",
        itemId: it.id,
        text: `${it.name} is not listed on SkipTheDishes, so there is nothing there to reprice. Listing it is a separate job.`,
      });
    }
    if (touched) rows.push({ itemId: it.id, name: it.name, category: it.category, channels: cells });
  }

  let weeklyCents = 0;
  for (const c of CHANNEL_ORDER) {
    for (const op of ops[c]) {
      const it = menuItem(op.itemId);
      weeklyCents += (op.cents - op.from) * weeklyUnits(it, c, listedOnFor(state, it.id));
    }
  }

  return {
    summary: describe(rule),
    rule,
    rows,
    ops,
    warnings,
    counts: Object.fromEntries(CHANNEL_ORDER.map((c) => [c, ops[c].length])) as Record<ChannelId, number>,
    weeklyCents,
    monthlyCents: (weeklyCents * 52) / 12,
  };
}
