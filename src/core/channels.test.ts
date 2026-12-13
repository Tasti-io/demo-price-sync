/**
 * The central claim: a price change is not reported as done until it has been seen.
 * So these come first: a channel that says yes and does not change, a channel that
 * refuses, a look that could not possibly pass, a history a browser tampered with.
 */
import { describe, expect, it } from "vitest";
import { CHANNEL_ORDER, item } from "./catalog.js";
import { applied, buildState, checkHistory, LIMITS, nameKey, publish, verify } from "./channels.js";
import { drift } from "./pricing.js";
import { preview } from "./rule.js";
import { AT, must, rule, run } from "./test-helpers.js";
import type { Push } from "./types.js";

const brunch = rule({ scope: { category: "Brunch" }, action: { type: "add-cents", value: 50 }, fixDrift: true });

describe("saying is not doing", () => {
  const history: Push[] = [];
  const p = preview(buildState(history, []), brunch);
  const r = run(history, [], p.ops);
  const uber = must(r.ubereats);
  const skip = must(r.skip);

  it("Uber says it accepted everything", () => {
    expect(uber.said.refused).toHaveLength(0);
    expect(uber.said.accepted).toHaveLength(p.ops.ubereats.length);
  });

  it("and the second look finds the plates with modifiers unchanged", () => {
    const missed = uber.saw.checks.filter((c) => !c.ok);
    expect(uber.saw.ok).toBe(false);
    expect(missed.length).toBeGreaterThan(0);
    expect(missed.every((c) => item(c.itemId).modifiers)).toBe(true);
  });

  it("the plates Uber missed are exactly the three with modifier groups", () => {
    expect(
      uber.saw.checks
        .filter((c) => !c.ok)
        .map((c) => c.itemId)
        .sort(),
    ).toEqual(["burger", "half-chicken", "salmon-plate"]);
  });

  it("Skip refuses the toast whose name nobody confirmed", () => {
    const refusal = skip.said.refused.find((x) => x.itemId === "avocado-toast");
    expect(refusal?.reason).toMatch(/not found/);
    expect(refusal?.reason).toContain("Avo Toast (V)");
  });

  it("and the second look agrees it did not change", () => {
    expect(skip.saw.checks.find((c) => c.itemId === "avocado-toast")?.ok).toBe(false);
  });

  it("the channels that work are seen working", () => {
    expect(r.square?.saw.ok).toBe(true);
    expect(r.website?.saw.ok).toBe(true);
    expect(r.doordash?.saw.ok).toBe(true);
  });

  const uberMissed = uber.saw.checks
    .filter((c) => !c.ok)
    .map((c) => must(p.ops.ubereats.find((o) => o.itemId === c.itemId)));
  const again = run(history, [], { ubereats: uberMissed }, "item");
  it("re-sent one at a time, Uber's plates move", () => {
    expect(again.ubereats?.saw.ok).toBe(true);
  });

  const confirmed = [nameKey("skip", "avocado-toast")];
  const skipMissed = skip.saw.checks
    .filter((c) => !c.ok)
    .map((c) => must(p.ops.skip.find((o) => o.itemId === c.itemId)));
  const skipAgain = run(history, confirmed, { skip: skipMissed });
  it("once a person confirms the name, Skip takes it", () => {
    expect(skipAgain.skip?.said.refused).toHaveLength(0);
    expect(skipAgain.skip?.saw.ok).toBe(true);
  });

  const after = buildState(history, confirmed);
  it("every intended price is now what every channel shows", () => {
    for (const ch of CHANNEL_ORDER) {
      for (const o of p.ops[ch]) expect(after.listings[ch].find((l) => l.itemId === o.itemId)?.cents).toBe(o.cents);
    }
  });

  it("and nothing on any channel breaks the rule any more", () => {
    expect(drift(after).filter((x) => x.kind === "under-policy" || x.kind === "over-policy")).toEqual([]);
  });

  it("the item that was never listed is still reported missing, not invented", () => {
    expect(drift(after).some((x) => x.kind === "not-listed" && x.itemId === "tofu-bowl")).toBe(true);
  });

  describe("rolling back puts back exactly what was there", () => {
    const back = Object.fromEntries(
      CHANNEL_ORDER.map((ch) => [ch, p.ops[ch].map((o) => ({ itemId: o.itemId, cents: o.from }))]),
    );
    const rb = run(history, confirmed, back, "item");
    const restored = buildState(history, confirmed);
    const start = buildState([], confirmed);

    it("every channel reads as it did before the change", () => {
      for (const ch of CHANNEL_ORDER) {
        for (const o of p.ops[ch]) {
          const now = restored.listings[ch].find((l) => l.itemId === o.itemId)?.cents;
          const then = start.listings[ch].find((l) => l.itemId === o.itemId)?.cents;
          expect(now).toBe(then);
        }
      }
    });

    it("and the rollback was itself checked", () => {
      expect(Object.values(rb).every((x) => x.saw.ok)).toBe(true);
    });
  });
});

describe("a verify that cannot fail is theatre", () => {
  it("a price that never landed fails the check", () => {
    const push: Push = { channel: "doordash", mode: "bulk", ops: [{ itemId: "latte", cents: 799 }] };
    const v = verify(buildState([], []), push, AT); // looked without the push ever landing
    expect(v.ok).toBe(false);
    expect(v.checks[0]?.showsCents).not.toBe(799);
  });

  it("an item that is not on the channel fails the check, and shows nothing", () => {
    const v = verify(
      buildState([], []),
      { channel: "skip", mode: "bulk", ops: [{ itemId: "tofu-bowl", cents: 2000 }] },
      AT,
    );
    expect(v.ok).toBe(false);
    expect(v.checks[0]?.showsCents).toBeNull();
  });

  it("publishing to an item not on the channel is refused, not accepted", () => {
    const said = publish(
      buildState([], []),
      { channel: "skip", mode: "bulk", ops: [{ itemId: "tofu-bowl", cents: 2000 }] },
      AT,
    );
    expect(said.accepted).toEqual([]);
    expect(said.refused[0]?.reason).toBe("item not on this channel");
  });

  it("the time a channel answered is the one passed in", () => {
    const push: Push = { channel: "square", mode: "bulk", ops: [{ itemId: "latte", cents: 600 }] };
    expect(publish(buildState([], []), push, AT).at).toBe(AT);
    expect(verify(buildState([push], []), push, AT).at).toBe(AT);
  });
});

describe("the two planted failures, and only those", () => {
  const cases: [string, Push, string[]][] = [
    [
      "Uber bulk drops modifier items",
      {
        channel: "ubereats",
        mode: "bulk",
        ops: [
          { itemId: "burger", cents: 2999 },
          { itemId: "latte", cents: 699 },
        ],
      },
      ["latte"],
    ],
    [
      "Uber one at a time takes them",
      { channel: "ubereats", mode: "item", ops: [{ itemId: "burger", cents: 2999 }] },
      ["burger"],
    ],
    [
      "DoorDash bulk takes modifier items",
      { channel: "doordash", mode: "bulk", ops: [{ itemId: "burger", cents: 2999 }] },
      ["burger"],
    ],
    [
      "Skip drops an unconfirmed name",
      { channel: "skip", mode: "bulk", ops: [{ itemId: "avocado-toast", cents: 1999 }] },
      [],
    ],
    [
      "Skip takes a name confirmed with the push",
      {
        channel: "skip",
        mode: "bulk",
        ops: [{ itemId: "avocado-toast", cents: 1999 }],
        confirmed: ["skip:avocado-toast"],
      },
      ["avocado-toast"],
    ],
    [
      "Skip takes a confirmed listing",
      { channel: "skip", mode: "bulk", ops: [{ itemId: "burger", cents: 2999 }] },
      ["burger"],
    ],
    [
      "Uber takes an unconfirmed name: only Skip checks",
      { channel: "ubereats", mode: "bulk", ops: [{ itemId: "pain-au-chocolat", cents: 699 }] },
      ["pain-au-chocolat"],
    ],
    [
      "the till takes everything",
      {
        channel: "square",
        mode: "bulk",
        ops: [
          { itemId: "burger", cents: 2300 },
          { itemId: "latte", cents: 600 },
        ],
      },
      ["burger", "latte"],
    ],
    [
      "nothing lands where it is not listed",
      { channel: "skip", mode: "item", ops: [{ itemId: "tofu-bowl", cents: 1999 }] },
      [],
    ],
  ];
  it.each(cases)("%s", (_name, push, lands) => {
    const listing = buildState([], []).listings[push.channel];
    expect(applied(push, listing).map((o) => o.itemId)).toEqual(lands);
  });
});

describe("replaying the history", () => {
  it("the same history always gives the same state", () => {
    const h: Push[] = [{ channel: "square", mode: "bulk", ops: [{ itemId: "latte", cents: 600 }] }];
    expect(JSON.stringify(buildState(h, []))).toBe(JSON.stringify(buildState(h, [])));
  });

  it("each build is a fresh object, so one visitor's state cannot leak into the next", () => {
    const a = buildState([{ channel: "square", mode: "bulk", ops: [{ itemId: "latte", cents: 600 }] }], []);
    const b = buildState([], []);
    expect(a.listings.square.find((l) => l.itemId === "latte")?.cents).toBe(600);
    expect(b.listings.square.find((l) => l.itemId === "latte")?.cents).toBe(575);
  });

  it("a confirmed name counts as confirmed from then on", () => {
    const s = buildState([], ["ubereats:pain-au-chocolat"]);
    expect(s.listings.ubereats.find((l) => l.itemId === "pain-au-chocolat")?.mapping).toBe("confirmed");
  });

  it("later pushes win over earlier ones", () => {
    const s = buildState(
      [
        { channel: "website", mode: "bulk", ops: [{ itemId: "latte", cents: 600 }] },
        { channel: "website", mode: "bulk", ops: [{ itemId: "latte", cents: 625 }] },
      ],
      [],
    );
    expect(s.listings.website.find((l) => l.itemId === "latte")?.cents).toBe(625);
  });
});

describe("what a browser sends is not trusted", () => {
  const op = (o: Record<string, unknown>) => [{ channel: "square", mode: "bulk", ops: [o] }];
  const refused: [string, unknown, unknown?][] = [
    ["an unknown channel", [{ channel: "grubhub", mode: "bulk", ops: [] }]],
    ["an unknown push mode", [{ channel: "square", mode: "sometimes", ops: [] }]],
    ["ops that are not a list", [{ channel: "square", mode: "bulk", ops: "all" }]],
    [
      "too many ops in one push",
      [
        {
          channel: "square",
          mode: "bulk",
          ops: Array.from({ length: LIMITS.maxOps + 1 }, () => ({ itemId: "latte", cents: 600 })),
        },
      ],
    ],
    ["an unknown item", op({ itemId: "lobster", cents: 5000 })],
    ["an item id that is not a string", op({ itemId: 7, cents: 5000 })],
    ["a price of a cent", op({ itemId: "latte", cents: 1 })],
    ["a price just under a dollar", op({ itemId: "latte", cents: 99 })],
    ["a price just over $100", op({ itemId: "latte", cents: 10_001 })],
    ["a fractional price", op({ itemId: "latte", cents: 575.5 })],
    ["a price as a string", op({ itemId: "latte", cents: "575" })],
    ["a negative price", op({ itemId: "latte", cents: -575 })],
    ["a history that is not a list", { a: 1 }],
    ["a push that is not an object", ["square"]],
    ["confirmations that are not a list", [{ channel: "square", mode: "bulk", ops: [], confirmed: "all" }]],
    [
      "an endless history",
      Array.from({ length: LIMITS.maxPushes + 1 }, () => ({ channel: "square", mode: "bulk", ops: [] })),
    ],
  ];
  it.each(refused)("refuses %s, whole", (_name, history, confirmed) => {
    const h = checkHistory(history, confirmed);
    expect(h.ok).toBe(false);
    if (!h.ok) expect(h.error.length).toBeGreaterThan(5);
  });

  const accepted: [string, unknown][] = [
    ["no history at all", undefined],
    ["an empty history", []],
    [
      "the price limits themselves",
      op({ itemId: "latte", cents: LIMITS.minCents }).concat(op({ itemId: "latte", cents: LIMITS.maxCents })),
    ],
    [
      "exactly the longest session",
      Array.from({ length: LIMITS.maxPushes }, () => ({ channel: "square", mode: "bulk", ops: [] })),
    ],
  ];
  it.each(accepted)("accepts %s", (_name, history) => {
    expect(checkHistory(history, []).ok).toBe(true);
  });

  it("drops confirmations that are not short strings instead of trusting them", () => {
    const h = checkHistory([], ["skip:avocado-toast", 42, "x".repeat(80), null]);
    expect(h.ok && h.value.confirmed).toEqual(["skip:avocado-toast"]);
  });

  it("keeps only what it checked: extra fields on a push are not carried through", () => {
    const h = checkHistory([
      { channel: "square", mode: "bulk", ops: [{ itemId: "latte", cents: 600, evil: true }], admin: true },
    ]);
    expect(h.ok && h.value.history).toEqual([
      { channel: "square", mode: "bulk", ops: [{ itemId: "latte", cents: 600 }] },
    ]);
  });
});
