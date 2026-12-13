/**
 * Lookups over the vendored Harbour & Co data that may not miss. The dataset's own
 * lookups return `null` for an unknown id; inside the core every id has already been
 * checked, so a miss here is a programming error and throws.
 */
import {
  CHANNELS,
  type Channel,
  type ChannelId,
  ingredient as findIngredient,
  menuItem as findMenuItem,
  type Ingredient,
  type MenuItem,
} from "../harbour/index.js";

/** The order channels appear in, everywhere: the till first, the apps last. */
export const CHANNEL_ORDER = [
  "square",
  "website",
  "doordash",
  "ubereats",
  "skip",
] as const satisfies readonly ChannelId[];
export const APP_CHANNELS = ["doordash", "ubereats", "skip"] as const satisfies readonly ChannelId[];
/** The channels that take orders, so a sale leaves something on them. The website only shows prices. */
export const SELLING_CHANNELS = ["square", "doordash", "ubereats", "skip"] as const satisfies readonly ChannelId[];

export const isChannelId = (id: unknown): id is ChannelId =>
  typeof id === "string" && (CHANNEL_ORDER as readonly string[]).includes(id);

export function channel(id: ChannelId): Channel {
  const c = CHANNELS.find((x) => x.id === id);
  if (!c) throw new Error(`unknown channel ${id}`);
  return c;
}

export function item(id: string): MenuItem {
  const m = findMenuItem(id);
  if (!m) throw new Error(`unknown menu item ${id}`);
  return m;
}

export function ingredient(id: string): Ingredient {
  const i = findIngredient(id);
  if (!i) throw new Error(`unknown ingredient ${id}`);
  return i;
}
