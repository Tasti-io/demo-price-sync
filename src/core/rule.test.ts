/** A rule said once, checked, and turned into a concrete change without touching anything. */
import { describe, expect, it } from "vitest";
import { appPriceFor, MENU } from "../harbour/index.js";
import { CHANNEL_ORDER, item } from "./catalog.js";
import { buildState } from "./channels.js";
import { drift, foodCents } from "./pricing.js";
import { checkRule, describe as describeRule, newTillPrice, preview } from "./rule.js";
import { rule } from "./test-helpers.js";
import { asCents } from "./types.js";

describe("checkRule: limits on what one change may do", () => {
  const cat = (type: string, value: unknown) => ({ scope: { category: "Pizza" }, action: { type, value } });
  it.each([
    ["+$5", cat("add-cents", 500), true],
    ["-$5", cat("add-cents", -500), true],
    ["+$5.01", cat("add-cents", 501), false],
    ["-$5.01", cat("add-cents", -501), false],
    ["half a cent", cat("add-cents", 12.5), false],
    ["+30%", cat("add-pct", 30), true],
    ["+30.1%", cat("add-pct", 30.1), false],
    ["-20%", cat("add-pct", -20), true],
    ["-21%", cat("add-pct", -21), false],
    ["+400%", cat("add-pct", 400), false],
    ["a percentage typed as text", cat("add-pct", "4"), true],
    ["not a number", cat("add-pct", "four"), false],
    ["food cost 15%", cat("target-food-pct", 15), true],
    ["food cost 45%", cat("target-food-pct", 45), true],
    ["food cost 14%", cat("target-food-pct", 14), false],
    ["food cost 46%", cat("target-food-pct", 46), false],
    ["an unknown kind of change", cat("halve", 50), false],
    ["no action at all", { scope: { category: "Pizza" } }, false],
    ["nothing in it", { scope: {}, action: {}, fixDrift: false }, false],
    ["nothing at all", null, false],
    [
      "an unknown category and nothing else",
      { scope: { category: "Sushi" }, action: { type: "add-pct", value: 4 } },
      false,
    ],
    ["only fix drift", { scope: {}, fixDrift: true }, true],
    ["fix drift said as a string", { scope: {}, fixDrift: "yes" }, false],
    ["two items", { scope: { itemIds: ["latte", "burger"] }, action: { type: "add-cents", value: 25 } }, true],
    ["only unknown items", { scope: { itemIds: ["lobster"] }, action: { type: "add-cents", value: 25 } }, false],
  ])("%s: allowed is %s", (_name, raw, ok) => {
    expect(checkRule(raw).ok).toBe(ok);
  });

  it("unknown items are dropped, known ones kept", () => {
    expect(
      rule({ scope: { itemIds: ["latte", "lobster"] }, action: { type: "add-cents", value: 25 } }).scope.itemIds,
    ).toEqual(["latte"]);
  });

  it("a fix-drift-only rule has no action", () => {
    expect(rule({ scope: {}, fixDrift: true }).action).toBeNull();
  });
});

describe("describe: the rule in words", () => {
  it.each([
    [{ scope: { category: "Bowls" }, action: { type: "add-cents", value: 100 } }, "all bowls +$1.00"],
    [{ scope: { category: "Bowls" }, action: { type: "add-cents", value: -50 } }, "all bowls -$0.50"],
    [{ scope: { category: "Pizza" }, action: { type: "add-pct", value: 4 } }, "all pizza +4%"],
    [{ scope: { category: "Pizza" }, action: { type: "add-pct", value: -5 } }, "all pizza -5%"],
    [
      { scope: { category: "Plates" }, action: { type: "target-food-pct", value: 30 } },
      "all plates priced to 30% food cost",
    ],
    [{ scope: { itemIds: ["latte"] }, action: { type: "add-cents", value: 25 } }, "1 item +$0.25"],
    [{ scope: { itemIds: ["latte", "burger"] }, action: { type: "add-cents", value: 25 } }, "2 items +$0.25"],
    [{ scope: {}, fixDrift: true }, "every app price brought back to policy"],
    [
      { scope: { category: "Brunch" }, action: { type: "add-cents", value: 50 }, fixDrift: true },
      "all brunch +$0.50, and every app price brought back to policy",
    ],
  ])("%j reads as %s", (raw, words) => {
    expect(describeRule(rule(raw))).toBe(words);
  });
});

describe("preview", () => {
  const start = () => buildState([], []);

  it("changes nothing in the state it is given", () => {
    const s = start();
    const before = JSON.stringify(s);
    preview(s, rule({ scope: { category: "Brunch" }, action: { type: "add-cents", value: 50 }, fixDrift: true }));
    expect(JSON.stringify(s)).toBe(before);
  });

  describe("+$1 on bowls", () => {
    const p = preview(start(), rule({ scope: { category: "Bowls" }, action: { type: "add-cents", value: 100 } }));
    it("moves the till by exactly $1", () => {
      expect(p.ops.square.length).toBe(3);
      expect(p.ops.square.every((o) => o.cents - o.from === 100)).toBe(true);
    });
    it("and each app to the rule for the new till price", () => {
      for (const c of ["doordash", "ubereats", "skip"] as const) {
        expect(p.ops[c].every((o) => o.cents === appPriceFor(asCents(item(o.itemId).posCents + 100)))).toBe(true);
      }
    });
    it("the website follows the till", () => {
      expect(p.ops.website.every((o) => o.cents === item(o.itemId).posCents + 100)).toBe(true);
    });
    it("Skip's missing tofu bowl is a warning, not an invented listing", () => {
      expect(p.ops.skip.some((o) => o.itemId === "tofu-bowl")).toBe(false);
      expect(p.warnings.some((w) => w.itemId === "tofu-bowl" && w.channel === "skip")).toBe(true);
    });
    it("the monthly figure is the weekly one times 52 over 12", () => {
      expect(p.monthlyCents).toBeCloseTo((p.weeklyCents * 52) / 12, 9);
    });
    it("a price rise moves money the right way", () => {
      expect(p.weeklyCents).toBeGreaterThan(0);
    });
    it("the counts match the ops", () => {
      for (const c of CHANNEL_ORDER) expect(p.counts[c]).toBe(p.ops[c].length);
    });
    it("only items it touches appear as rows", () => {
      expect(p.rows.map((r) => r.itemId).sort()).toEqual(["chicken-bowl", "salmon-bowl", "tofu-bowl"]);
    });
  });

  it("pricing to a food cost target lands at or under the target", () => {
    const p = preview(start(), rule({ scope: { category: "Plates" }, action: { type: "target-food-pct", value: 30 } }));
    expect(p.ops.square.length).toBeGreaterThan(0);
    expect(p.ops.square.every((o) => foodCents(item(o.itemId)) / o.cents <= 0.3 + 1e-9)).toBe(true);
  });

  it("+4% on pizza rounds each till price up to a quarter", () => {
    const p = preview(start(), rule({ scope: { category: "Pizza" }, action: { type: "add-pct", value: 4 } }));
    for (const o of p.ops.square) {
      expect(o.cents % 25).toBe(0);
      expect(o.cents).toBeGreaterThanOrEqual(o.from * 1.04);
    }
  });

  it("a cut lowers prices and the weekly figure goes negative", () => {
    const p = preview(start(), rule({ scope: { category: "Coffee" }, action: { type: "add-cents", value: -25 } }));
    expect(p.ops.square.every((o) => o.cents < o.from)).toBe(true);
    expect(p.weeklyCents).toBeLessThan(0);
  });

  it("fix drift alone touches every off-rule app and website price, and never the till", () => {
    const s = start();
    const p = preview(s, rule({ scope: {}, fixDrift: true }));
    expect(p.ops.square).toEqual([]);
    const fixed = CHANNEL_ORDER.flatMap((c) => p.ops[c].map((o) => `${c}:${o.itemId}`)).sort();
    const off = drift(s)
      .filter((x) => x.kind === "under-policy" || x.kind === "over-policy")
      .map((x) => `${x.channel}:${x.itemId}`)
      .sort();
    expect(fixed).toEqual(off);
  });

  it("warns in advance about a name that will be refused", () => {
    const p = preview(start(), rule({ scope: { category: "Brunch" }, action: { type: "add-cents", value: 50 } }));
    expect(
      p.warnings.some((w) => w.channel === "skip" && w.itemId === "avocado-toast" && /Avo Toast/.test(w.text)),
    ).toBe(true);
  });

  it("no warning once that name is confirmed", () => {
    const p = preview(
      buildState([], ["skip:avocado-toast"]),
      rule({ scope: { category: "Brunch" }, action: { type: "add-cents", value: 50 } }),
    );
    expect(p.warnings.some((w) => w.itemId === "avocado-toast")).toBe(false);
  });

  it("a change that lands nowhere has no rows and moves nothing", () => {
    const s = start();
    const once = preview(s, rule({ scope: {}, fixDrift: true }));
    // Apply the fix to the state directly, then ask again.
    for (const c of CHANNEL_ORDER) {
      for (const o of once.ops[c]) {
        const l = s.listings[c].find((x) => x.itemId === o.itemId);
        if (l) l.cents = o.cents;
      }
    }
    const twice = preview(s, rule({ scope: {}, fixDrift: true }));
    expect(twice.rows).toEqual([]);
    expect(twice.weeklyCents).toBe(0);
  });

  it("margins after the change are computed at the new price", () => {
    const p = preview(start(), rule({ scope: { itemIds: ["margherita"] }, action: { type: "add-cents", value: 100 } }));
    const cell = p.rows[0]?.channels.square;
    expect(cell?.to).toBe(2200);
    expect(cell?.leftAfter ?? 0).toBeGreaterThan(cell?.leftBefore ?? 0);
  });

  it("the website has no margin: it takes no orders", () => {
    const p = preview(start(), rule({ scope: { itemIds: ["margherita"] }, action: { type: "add-cents", value: 100 } }));
    expect(p.rows[0]?.channels.website?.leftAfter).toBeNull();
  });

  it("every till price a rule can produce, for every item, is a quarter", () => {
    for (const it of MENU) {
      for (const v of [-500, -25, 0, 25, 100, 500]) {
        expect(newTillPrice(it, it.posCents, { type: "add-cents", value: v }) % 25 === 0).toBe(true);
      }
    }
  });
});
