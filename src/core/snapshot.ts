/**
 * Everything the menu and margins steps draw, from one state: the channel matrix,
 * the drift against the rule, the margin grid and the headline counts. Pure, so the
 * same history always gives the same answer.
 */
import { CATEGORIES, type Category, GROUP, type MappingState, MENU, POLICY } from "../harbour/index.js";
import { CHANNEL_ORDER, channel } from "./catalog.js";
import { type Drift, drift, type MarginRow, margins, tillPrice, wantedPrice } from "./pricing.js";
import type { ChannelId, ChannelState, MenuItemId } from "./types.js";

export interface MatrixCell {
  readonly cents: number;
  /** What Harbour's rule says this channel should show. */
  readonly wantCents: number;
  /** The name the channel shows. */
  readonly name: string;
  readonly mapping: MappingState;
}

export interface MatrixRow {
  readonly itemId: MenuItemId;
  readonly name: string;
  readonly category: Category;
  /** `null` where the item is not listed on that channel. */
  readonly cells: Record<ChannelId, MatrixCell | null>;
}

export interface ChannelInfo {
  readonly id: ChannelId;
  readonly label: string;
  readonly kind: "pos" | "app" | "display";
  readonly feeRate: number;
  readonly feeLabel: string;
  readonly takesOrders: boolean;
}

export interface Snapshot {
  readonly group: string;
  readonly channels: ChannelInfo[];
  readonly categories: Category[];
  readonly policy: { readonly appMarkup: number; readonly appEndings: number[]; readonly posStepCents: number };
  readonly matrix: MatrixRow[];
  readonly drift: Drift[];
  readonly margins: MarginRow[];
  readonly totals: {
    readonly items: number;
    readonly listings: number;
    readonly offPolicy: number;
    /** What the under-policy app prices are short a week, if volume holds. */
    readonly underWeeklyCents: number;
    readonly unconfirmed: number;
    readonly notListed: number;
  };
}

export function snapshot(state: ChannelState): Snapshot {
  const d = drift(state);
  const matrix: MatrixRow[] = MENU.map((m) => {
    const till = tillPrice(state, m.id);
    const cells = Object.fromEntries(
      CHANNEL_ORDER.map((c) => {
        const l = state.listings[c].find((x) => x.itemId === m.id);
        return [c, l ? { cents: l.cents, wantCents: wantedPrice(c, till), name: l.name, mapping: l.mapping } : null];
      }),
    ) as Record<ChannelId, MatrixCell | null>;
    return { itemId: m.id, name: m.name, category: m.category, cells };
  });

  return {
    group: GROUP.name,
    channels: CHANNEL_ORDER.map((id) => ({ ...channel(id) })),
    categories: [...CATEGORIES],
    policy: { appMarkup: POLICY.appMarkup, appEndings: [...POLICY.appEndings], posStepCents: POLICY.posStepCents },
    matrix,
    drift: d,
    margins: margins(state),
    totals: {
      items: MENU.length,
      listings: CHANNEL_ORDER.reduce((sum, c) => sum + state.listings[c].length, 0),
      offPolicy: d.filter((x) => x.kind === "under-policy" || x.kind === "over-policy").length,
      underWeeklyCents: d.reduce((sum, x) => sum + (x.kind === "under-policy" ? x.weeklyCents : 0), 0),
      unconfirmed: d.filter((x) => x.kind === "unconfirmed-name").length,
      notListed: d.filter((x) => x.kind === "not-listed").length,
    },
  };
}
