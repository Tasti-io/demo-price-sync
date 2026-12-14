/**
 * The shapes the price sync works in. Prices here are plain integer cents (`number`):
 * the vendored Harbour types brand them, and the brand is applied at the one place a
 * number becomes a Harbour price (`asCents`).
 */
import type { Cents, ChannelId, MappingState, MenuItemId } from "../harbour/index.js";

export type { ChannelId, MenuItemId };

/** How a push is sent: the whole change in one call, or one item per call. */
export type PushMode = "bulk" | "item";

/** One price to set on one channel. */
export interface Op {
  readonly itemId: MenuItemId;
  readonly cents: number;
}

/** A proposed op also remembers what the channel showed before, so it can be rolled back. */
export interface PlannedOp extends Op {
  readonly from: number;
}

/** Everything sent to one channel in one call. The browser keeps the list of these. */
export interface Push {
  readonly channel: ChannelId;
  readonly mode: PushMode;
  readonly ops: readonly Op[];
  /** Names a person had confirmed when this push was sent, as "channel:itemId". */
  readonly confirmed?: readonly string[];
  readonly changeId?: string;
}

/** One item as a channel shows it right now. Mutable: replaying the history moves it. */
export interface Listing {
  readonly externalId: string;
  readonly name: string;
  readonly itemId: MenuItemId;
  mapping: MappingState;
  cents: number;
}

/** Every channel's menu as it stands. */
export interface ChannelState {
  readonly listings: Record<ChannelId, Listing[]>;
}

/** What a channel says when it is sent a push. */
export interface PublishResult {
  readonly channel: ChannelId;
  readonly label: string;
  readonly accepted: MenuItemId[];
  readonly refused: { readonly itemId: MenuItemId; readonly reason: string }[];
  readonly at: string;
}

/** One intended price compared with what the channel shows when looked at again. */
export interface VerifyCheck {
  readonly itemId: MenuItemId;
  readonly name: string;
  readonly wantCents: number;
  readonly showsCents: number | null;
  readonly ok: boolean;
}

/** The second look: every intended price against what the channel now shows. */
export interface VerifyResult {
  readonly channel: ChannelId;
  readonly checks: VerifyCheck[];
  readonly ok: boolean;
  readonly at: string;
}

/** Either a value or a reason in words. Nothing is half-applied. */
export type Checked<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: string };

/** Give a whole number of cents the Harbour brand. Only for values already known to be integers. */
export const asCents = (n: number): Cents => n as Cents;
