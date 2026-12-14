/** The arithmetic: rounding, food cost, what a sale leaves, the planted drift. */
import { describe, expect, it } from "vitest";
import { appPriceFor, CHANNEL_SHARE, MENU, roundUpToEnding } from "../harbour/index.js";
import { item } from "./catalog.js";
import { buildState } from "./channels.js";
import {
  drift,
  expectedOnApp,
  foodCents,
  lagCents,
  margin,
  margins,
  packCents,
  posRound,
  wantedPrice,
  weakestApp,
  weeklyUnits,
} from "./pricing.js";
import { snapshot } from "./snapshot.js";
import { asCents, type ChannelId } from "./types.js";

const m = item("margherita");

describe("app prices: the till plus 15%, rounded up to .49 or .99", () => {
  it.each([
    [2100, 2449],
    [2650, 3049],
    [1000, 1199],
    [1300, 1499],
    [500, 599],
    [575, 699],
    [425, 499],
    [1650, 1899],
    [3100, 3599],
  ])("till %i gives app %i", (pos, app) => {
    expect(appPriceFor(asCents(pos))).toBe(app);
  });

  it.each([
    [1149, 1149],
    [1150, 1199],
    [1199, 1199],
    [1200, 1249],
    [1100, 1149],
    [1099, 1099],
    [1050, 1099],
    [1000, 1049],
    [999, 999],
    [950, 999],
    [949, 949],
    [1, 49],
    [0, 49],
  ])("%i rounds up to %i, never down", (amount, rounded) => {
    expect(roundUpToEnding(asCents(amount))).toBe(rounded);
  });

  it("every rounded price ends in 49 or 99 and is never below what it rounds", () => {
    for (let c = 100; c <= 10_000; c += 7) {
      const r = roundUpToEnding(asCents(c));
      expect([49, 99]).toContain(r % 100);
      expect(r).toBeGreaterThanOrEqual(c);
      expect(r - c).toBeLessThan(50);
    }
  });

  it("the website and the till follow the till; only apps take the markup", () => {
    expect(wantedPrice("square", 2100)).toBe(2100);
    expect(wantedPrice("website", 2100)).toBe(2100);
    for (const c of ["doordash", "ubereats", "skip"] as const) expect(wantedPrice(c, 2100)).toBe(2449);
  });
});

describe("till prices move in quarters and never round down", () => {
  it.each([
    [1851, 1875],
    [1850, 1850],
    [1826, 1850],
    [1825, 1825],
    [1800, 1800],
    [1800.4, 1800],
    [1800.6, 1825],
    [1, 25],
    [0, 0],
  ])("%d becomes %i", (raw, rounded) => {
    expect(posRound(raw)).toBe(rounded);
  });

  it("every result is a whole quarter at or above the input", () => {
    for (let c = 100; c < 5000; c += 3) {
      const r = posRound(c);
      expect(r % 25).toBe(0);
      expect(r).toBeGreaterThanOrEqual(c);
      expect(r - c).toBeLessThan(25);
    }
  });
});

describe("food cost and what a sale leaves", () => {
  it("food cost is the recipe plus the stated pantry allowance", () => {
    const expected = m.pantryCents + 0.16 * 945 + 0.22 * 190 + 0.11 * 307 + 0.004 * 3800 + 0.012 * 218;
    expect(foodCents(m)).toBeCloseTo(expected, 9);
  });

  it("left after = price - food - packaging - commission", () => {
    const dd = margin(m, "doordash", 2449);
    expect(dd.packCents).toBe(74); // pizza box and bag
    expect(dd.feeCents).toBeCloseTo(2449 * 0.25, 9);
    expect(dd.leftCents).toBeCloseTo(2449 - foodCents(m) - 74 - 2449 * 0.25, 9);
    expect(dd.leftPct).toBeCloseTo(dd.leftCents / 2449, 9);
  });

  it("no packaging on a plate in the room, and card fees instead of commission", () => {
    const sq = margin(m, "square", 2100);
    expect(sq.packCents).toBe(0);
    expect(sq.feeCents).toBeCloseTo(2100 * 0.025, 9);
  });

  it("packaging is only for orders that leave the building", () => {
    expect(packCents(m, "square")).toBe(0);
    expect(packCents(m, "website")).toBe(0);
    expect(packCents(m, "ubereats")).toBe(74);
  });

  it.each(["doordash", "ubereats", "skip"] as const)("on %s the slices add back up to the price", (c) => {
    for (const it of MENU) {
      const x = margin(it, c, appPriceFor(it.posCents));
      expect(x.foodCents + x.packCents + x.feeCents + x.leftCents).toBeCloseTo(x.priceCents, 9);
    }
  });

  it("a zero price leaves a zero share, not NaN", () => {
    expect(margin(m, "square", 0).leftPct).toBe(0);
  });

  it("the same pizza leaves less on Uber Eats than on the till, at the app price", () => {
    expect(margin(m, "ubereats", 2449).leftCents).toBeLessThan(margin(m, "square", 2100).leftCents);
  });

  it("the margin grid has every item, and only channels that take orders", () => {
    const rows = margins(buildState([], []));
    expect(rows).toHaveLength(MENU.length);
    for (const r of rows) expect(r.cells.website).toBeUndefined();
    expect(rows.find((r) => r.itemId === "sourdough-loaf")?.cells.doordash).toBeUndefined();
  });

  it("the weakest app for an item is the one leaving the smallest share", () => {
    const row = margins(buildState([], [])).find((r) => r.itemId === "margherita");
    expect(
      weakestApp(row ?? { itemId: "margherita", name: "", category: "Pizza", foodCents: 0, cells: {} })?.channel,
    ).toBe("ubereats");
  });
});

describe("serves a week, if volume holds", () => {
  const all = new Set<ChannelId>(["square", "website", "doordash", "ubereats", "skip"]);
  it("the room takes what the apps do not", () => {
    expect(weeklyUnits(m, "square", all)).toBeCloseTo(m.weekly * CHANNEL_SHARE.square, 9);
    expect(weeklyUnits(m, "doordash", all)).toBeCloseTo(m.weekly * 0.14, 9);
  });
  it("the website sells nothing; it only shows prices", () => {
    expect(weeklyUnits(m, "website", all)).toBe(0);
  });
  it("an app the item is not on sells none of it, and the room keeps that share", () => {
    const noSkip = new Set<ChannelId>(["square", "website", "doordash", "ubereats"]);
    expect(weeklyUnits(m, "skip", noSkip)).toBe(0);
    expect(weeklyUnits(m, "square", noSkip)).toBeCloseTo(m.weekly * (1 - 0.14 - 0.1), 9);
  });
  it("across channels, the serves add up to the item's weekly total", () => {
    const sum = (["square", "doordash", "ubereats", "skip"] as const).reduce((a, c) => a + weeklyUnits(m, c, all), 0);
    expect(sum).toBeCloseTo(m.weekly, 9);
  });
});

describe("the drift Harbour & Co starts with", () => {
  const d = drift(buildState([], []));
  const of = (kind: string) =>
    d
      .filter((x) => x.kind === kind)
      .map((x) => `${x.channel}:${x.itemId}`)
      .sort();

  it("under the rule: Uber's three plates from before August, DoorDash's toast at the till price, the website's old latte", () => {
    expect(of("under-policy")).toEqual([
      "doordash:avocado-toast",
      "ubereats:burger",
      "ubereats:half-chicken",
      "ubereats:salmon-plate",
      "website:latte",
    ]);
  });

  it("over the rule: Skip's margherita, $2 above", () => {
    expect(of("over-policy")).toEqual(["skip:margherita"]);
    const x = d.find((y) => y.kind === "over-policy");
    expect(x && "wantCents" in x ? x.haveCents - x.wantCents : 0).toBe(200);
  });

  it("an over-policy price is listed but not counted as a loss", () => {
    const x = d.find((y) => y.kind === "over-policy");
    expect(x && "weeklyCents" in x ? x.weeklyCents : -1).toBe(0);
  });

  it("not listed: only the tofu bowl on Skip", () => {
    expect(of("not-listed")).toEqual(["skip:tofu-bowl"]);
  });

  it("names nobody has confirmed: the pain au chocolat on Uber and the toast on Skip", () => {
    expect(of("unconfirmed-name")).toEqual(["skip:avocado-toast", "ubereats:pain-au-chocolat"]);
  });

  it("what the gaps are worth a week is the gap times the serves on that channel", () => {
    const x = d.find((y) => y.kind === "under-policy" && y.channel === "doordash");
    const toast = item("avocado-toast");
    const all = new Set<ChannelId>(["square", "website", "doordash", "ubereats", "skip"]);
    expect(x && "weeklyCents" in x ? x.weeklyCents : 0).toBeCloseTo(
      (appPriceFor(toast.posCents) - toast.posCents) * weeklyUnits(toast, "doordash", all),
      9,
    );
  });

  it("the headline counts agree with the list", () => {
    const t = snapshot(buildState([], [])).totals;
    expect(t.items).toBe(19);
    expect(t.offPolicy).toBe(6);
    expect(t.notListed).toBe(1);
    expect(t.unconfirmed).toBe(2);
    expect(t.listings).toBe(19 + 19 + 17 + 17 + 13);
    expect(t.underWeeklyCents).toBeCloseTo(
      d.reduce((a, x) => a + (x.kind === "under-policy" ? x.weeklyCents : 0), 0),
      9,
    );
  });

  it("which apps expect which items: no room-only bread, no americano, no coffee on Skip", () => {
    expect(expectedOnApp(item("sourdough-loaf"), "doordash")).toBe(false);
    expect(expectedOnApp(item("americano"), "ubereats")).toBe(false);
    expect(expectedOnApp(item("latte"), "skip")).toBe(false);
    expect(expectedOnApp(item("latte"), "doordash")).toBe(true);
  });
});

describe("what a price lag costs, for the README's headline", () => {
  it("three weeks of apps lagging a 4% increase on $40,000 a month is about $1,108", () => {
    const c = lagCents({ monthlyCents: 4_000_000, increasePct: 4, weeks: 3 });
    expect(c).toBeCloseTo(((4_000_000 * 12) / 52) * 0.04 * 3, 6);
    expect(Math.round(c / 100)).toBe(1108);
  });
  it("a month is 52 weeks over 12, so 52/12 weeks of lag is the whole monthly increase", () => {
    expect(lagCents({ monthlyCents: 4_000_000, increasePct: 4, weeks: 52 / 12 })).toBeCloseTo(160_000, 6);
  });
  it("no lag costs nothing", () => {
    expect(lagCents({ monthlyCents: 4_000_000, increasePct: 4, weeks: 0 })).toBe(0);
  });
});
