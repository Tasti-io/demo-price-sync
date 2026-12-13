/**
 * Prices and margins. All arithmetic, no model.
 *
 * Two questions, each answered by plain code over the Harbour & Co dataset:
 *
 *   What is each item actually left with on each channel, after the food, the
 *   packaging and the channel's own cut?                           margins()
 *   Where does what a channel shows differ from Harbour's own rule? drift()
 *
 * "Left after" is deliberately not called profit. Labour, rent and everything
 * else still come out of it, and a number that pretends otherwise is a number a
 * restaurant owner will catch in about four seconds.
 */
import { appPriceFor, CHANNEL_SHARE, MENU, type MenuItem, type MenuItemId, POLICY } from "../harbour/index.js";
import { APP_CHANNELS, CHANNEL_ORDER, channel, ingredient, item as menuItem } from "./catalog.js";
import { asCents, type ChannelId, type ChannelState } from "./types.js";

/** Food cost of one serve, in cents: listed ingredients plus the stated pantry allowance. */
export function foodCents(item: MenuItem): number {
  let total: number = item.pantryCents;
  for (const [id, quantity] of Object.entries(item.recipe)) total += (quantity ?? 0) * ingredient(id).cents;
  return total;
}

/** Packaging for an order that leaves the building. Nothing for a plate in the room. */
export function packCents(item: MenuItem, channelId: ChannelId): number {
  if (channel(channelId).kind !== "app") return 0;
  return item.pack.reduce((sum, id) => sum + ingredient(id).cents, 0);
}

/** One sale, taken apart: the price and every slice that comes out of it. */
export interface Margin {
  readonly priceCents: number;
  readonly foodCents: number;
  readonly packCents: number;
  /** Card fees on the till, commission on the apps. Fractional cents until display. */
  readonly feeCents: number;
  readonly leftCents: number;
  /** What is left as a share of the price. */
  readonly leftPct: number;
}

/** What one serve leaves behind on one channel at one price. */
export function margin(item: MenuItem, channelId: ChannelId, priceCents: number): Margin {
  const food = foodCents(item);
  const pack = packCents(item, channelId);
  const fee = priceCents * channel(channelId).feeRate;
  const left = priceCents - food - pack - fee;
  return {
    priceCents,
    foodCents: food,
    packCents: pack,
    feeCents: fee,
    leftCents: left,
    leftPct: priceCents ? left / priceCents : 0,
  };
}

/** What a channel should show for an item, given the till price, by Harbour's rule. */
export function wantedPrice(channelId: ChannelId, posCents: number): number {
  if (channel(channelId).kind === "app") return appPriceFor(asCents(posCents));
  return posCents; // the till itself, and the website, which follows it
}

/** Till prices move in quarters, and a computed price is never rounded down. */
export const posRound = (cents: number): number =>
  Math.ceil(Math.round(cents) / POLICY.posStepCents) * POLICY.posStepCents;

/** Serves per week on a channel, if the item is listed there; the room takes the rest. */
export function weeklyUnits(item: MenuItem, channelId: ChannelId, listedOn: ReadonlySet<ChannelId>): number {
  if (channel(channelId).kind === "display") return 0;
  if (channelId === "square") {
    const appShare = APP_CHANNELS.filter((c) => listedOn.has(c)).reduce((sum, c) => sum + CHANNEL_SHARE[c], 0);
    return item.weekly * (1 - appShare);
  }
  const share =
    channelId === "doordash" || channelId === "ubereats" || channelId === "skip" ? CHANNEL_SHARE[channelId] : 0;
  return listedOn.has(channelId) ? item.weekly * share : 0;
}

export const listingOf = (state: ChannelState, channelId: ChannelId, itemId: MenuItemId) =>
  state.listings[channelId].find((l) => l.itemId === itemId) ?? null;

export const priceOn = (state: ChannelState, channelId: ChannelId, itemId: MenuItemId): number | null =>
  listingOf(state, channelId, itemId)?.cents ?? null;

/** The till price. Every item is on the till; a miss is a broken state. */
export function tillPrice(state: ChannelState, itemId: MenuItemId): number {
  const p = priceOn(state, "square", itemId);
  if (p == null) throw new Error(`${itemId} is not on the till`);
  return p;
}

export const listedOnFor = (state: ChannelState, itemId: MenuItemId): Set<ChannelId> =>
  new Set(CHANNEL_ORDER.filter((c) => state.listings[c].some((l) => l.itemId === itemId)));

export interface MarginCell extends Margin {
  /** Serves a week on this channel, if volume holds. */
  readonly weekly: number;
}

export interface MarginRow {
  readonly itemId: MenuItemId;
  readonly name: string;
  readonly category: MenuItem["category"];
  readonly foodCents: number;
  readonly cells: Partial<Record<ChannelId, MarginCell>>;
}

/** The margin grid: every item, every channel that sells it. */
export function margins(state: ChannelState): MarginRow[] {
  return MENU.map((item) => {
    const listedOn = listedOnFor(state, item.id);
    const cells: Partial<Record<ChannelId, MarginCell>> = {};
    for (const c of CHANNEL_ORDER) {
      const price = priceOn(state, c, item.id);
      if (price == null || !channel(c).takesOrders) continue;
      cells[c] = { ...margin(item, c, price), weekly: weeklyUnits(item, c, listedOn) };
    }
    return { itemId: item.id, name: item.name, category: item.category, foodCents: foodCents(item), cells };
  });
}

/** The selling channel where an item leaves the smallest share: the one worth a look first. */
export function weakestApp(row: MarginRow): { channel: ChannelId; leftPct: number } | null {
  let best: { channel: ChannelId; leftPct: number } | null = null;
  for (const c of APP_CHANNELS) {
    const cell = row.cells[c];
    if (cell && (!best || cell.leftPct < best.leftPct)) best = { channel: c, leftPct: cell.leftPct };
  }
  return best;
}

export type Drift =
  | {
      readonly kind: "under-policy" | "over-policy";
      readonly channel: ChannelId;
      readonly itemId: MenuItemId;
      readonly name: string;
      readonly shownAs: string;
      readonly haveCents: number;
      readonly wantCents: number;
      /** What the gap is worth a week if volume holds. Zero for an over-policy price. */
      readonly weeklyCents: number;
    }
  | {
      readonly kind: "unconfirmed-name";
      readonly channel: ChannelId;
      readonly itemId: MenuItemId;
      readonly name: string;
      readonly shownAs: string;
      readonly haveCents: number;
    }
  | { readonly kind: "not-listed"; readonly channel: ChannelId; readonly itemId: MenuItemId; readonly name: string };

/** Whether Harbour sells an item on an app at all: never room-only items, never coffee on Skip, never americano. */
export const expectedOnApp = (item: MenuItem, channelId: ChannelId): boolean =>
  !item.roomOnly && !(channelId === "skip" && item.category === "Coffee") && item.id !== "americano";

/**
 * Where a channel disagrees with the rule. Each entry says what it shows, what the
 * rule says, and, for an app priced under the rule, what that gap is worth a week
 * if volume holds. Over-policy prices are listed but not priced as a loss: they
 * cost goodwill, not margin, and pretending otherwise would inflate the number.
 */
export function drift(state: ChannelState): Drift[] {
  const out: Drift[] = [];
  for (const c of CHANNEL_ORDER) {
    if (c === "square") continue;
    for (const l of state.listings[c]) {
      const it = menuItem(l.itemId);
      if (l.mapping !== "confirmed") {
        out.push({
          kind: "unconfirmed-name",
          channel: c,
          itemId: l.itemId,
          name: it.name,
          shownAs: l.name,
          haveCents: l.cents,
        });
      }
      const want = wantedPrice(c, tillPrice(state, l.itemId));
      if (l.cents === want) continue;
      const units = weeklyUnits(it, c, listedOnFor(state, l.itemId));
      out.push({
        kind: l.cents < want ? "under-policy" : "over-policy",
        channel: c,
        itemId: l.itemId,
        name: it.name,
        shownAs: l.name,
        haveCents: l.cents,
        wantCents: want,
        weeklyCents: l.cents < want ? (want - l.cents) * units : 0,
      });
    }
    // Sold in the room and on the other apps, absent here.
    if (channel(c).kind === "app") {
      for (const it of MENU) {
        const elsewhere = APP_CHANNELS.filter((x) => x !== c).some((x) =>
          state.listings[x].some((l) => l.itemId === it.id),
        );
        if (elsewhere && expectedOnApp(it, c) && !state.listings[c].some((l) => l.itemId === it.id)) {
          out.push({ kind: "not-listed", channel: c, itemId: it.id, name: it.name });
        }
      }
    }
  }
  return out;
}

/**
 * What a price lag costs: a share of monthly sales on the channels that lag, for
 * the weeks they lag. A month is 52 weeks over 12, not four weeks.
 */
export function lagCents({
  monthlyCents,
  increasePct,
  weeks,
}: {
  monthlyCents: number;
  increasePct: number;
  weeks: number;
}): number {
  const weeklyCents = (monthlyCents * 12) / 52;
  return weeklyCents * (increasePct / 100) * weeks;
}
