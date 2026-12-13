/** The flow's own rules: what counts as done, what a rollback puts back, which channel said yes and did nothing. */
import { describe, expect, it } from "vitest";
import { buildState, publish, verify } from "./channels.js";
import { formatCents, formatDollars, formatPct, formatSigned } from "./money.js";
import { preview } from "./rule.js";
import {
  blankSession,
  type Change,
  changeChannels,
  changeId,
  channelOk,
  confirmName,
  currentChange,
  lastSeen,
  missedOps,
  pendingChange,
  priceCount,
  propose,
  pushFor,
  recordAttempt,
  rollback,
  type Session,
  updateChange,
  verdict,
} from "./session.js";
import { AT, must, rule } from "./test-helpers.js";
import type { ChannelId, PushMode } from "./types.js";

const brunch = rule({ scope: { category: "Brunch" }, action: { type: "add-cents", value: 50 }, fixDrift: true });

/** Send one channel its part the way the approve step does: publish, record the push, verify. */
function send(s: Session, id: string, ch: ChannelId, mode: PushMode, which: "all" | "missed" = "all"): Session {
  const c = must(s.changes.find((x) => x.id === id));
  const ops = which === "all" ? c.ops[ch] : missedOps(c, ch);
  const push = pushFor(c, ch, mode, ops, s.confirmed);
  const said = publish(buildState(s.history, s.confirmed), push, AT);
  const history = [...s.history, push];
  const saw = verify(buildState(history, s.confirmed), push, AT);
  return updateChange({ ...s, history }, id, (x) => recordAttempt(x, ch, { mode, said, saw }, AT));
}

function approveAll(s: Session, id: string): Session {
  let next = updateChange(s, id, (c) => ({ ...c, status: "running", approvedAt: AT }));
  for (const ch of changeChannels(must(next.changes.find((c) => c.id === id)))) next = send(next, id, ch, "bulk");
  return next;
}

const proposed = () => {
  const s = blankSession();
  return propose(s, preview(buildState(s.history, s.confirmed), brunch), "CH-1", AT);
};
const change = (s: Session, id = "CH-1"): Change => must(s.changes.find((c) => c.id === id));

describe("proposing", () => {
  it("a proposed change waits for the owner", () => {
    const s = proposed();
    expect(pendingChange(s)?.id).toBe("CH-1");
    expect(change(s).status).toBe("pending");
  });

  it("a new proposal replaces one still waiting; only one ever waits", () => {
    let s = proposed();
    s = propose(s, preview(buildState([], []), rule({ scope: {}, fixDrift: true })), "CH-2", AT);
    expect(change(s, "CH-1").status).toBe("replaced");
    expect(s.changes.filter((c) => c.status === "pending").map((c) => c.id)).toEqual(["CH-2"]);
  });

  it("counts the prices and the channels it touches", () => {
    const c = change(proposed());
    expect(changeChannels(c)).toEqual(["square", "website", "doordash", "ubereats", "skip"]);
    expect(priceCount(c)).toBe(changeChannels(c).reduce((a, ch) => a + c.ops[ch].length, 0));
  });
});

describe("approving and sending", () => {
  const s = approveAll(proposed(), "CH-1");
  const c = change(s);

  it("ends partly live: two channels did not take everything", () => {
    expect(c.status).toBe("partly");
    expect(c.finishedAt).toBe(AT);
  });

  it("the till, the website and DoorDash are live and checked", () => {
    for (const ch of ["square", "website", "doordash"] as const) expect(verdict(c, ch)).toBe("live");
  });

  it("Uber Eats said yes and changed nothing on some items: the silent no-op", () => {
    expect(verdict(c, "ubereats")).toBe("silent-no-op");
    expect(channelOk(c, "ubereats")).toBe(false);
  });

  it("Skip refused, and says so", () => {
    expect(verdict(c, "skip")).toBe("refused");
  });

  it("the missed ops are exactly what the look did not see", () => {
    expect(
      missedOps(c, "ubereats")
        .map((o) => o.itemId)
        .sort(),
    ).toEqual(["burger", "half-chicken", "salmon-plate"]);
    expect(missedOps(c, "skip").map((o) => o.itemId)).toEqual(["avocado-toast"]);
  });

  it("re-sending Uber one item at a time and confirming Skip's name makes it done", () => {
    let next = send(s, "CH-1", "ubereats", "item", "missed");
    expect(verdict(change(next), "ubereats")).toBe("live");
    expect(change(next).status).toBe("partly");
    next = confirmName(next, "skip:avocado-toast");
    next = send(next, "CH-1", "skip", "bulk", "missed");
    expect(verdict(change(next), "skip")).toBe("live");
    expect(change(next).status).toBe("done");
  });

  it("retrying Skip without confirming the name changes nothing: the tool never guesses", () => {
    const next = send(s, "CH-1", "skip", "bulk", "missed");
    expect(verdict(change(next), "skip")).toBe("refused");
    expect(change(next).runs.skip?.attempts).toHaveLength(2);
  });

  it("the log knows when each channel was last seen and how many tries it took", () => {
    const next = send(s, "CH-1", "ubereats", "item", "missed");
    expect(lastSeen(change(next), "ubereats")).toEqual({ ok: true, at: AT, tries: 2 });
    expect(lastSeen(change(proposed()), "square")).toBeNull();
  });

  it("a waiting channel has the verdict waiting", () => {
    expect(verdict(change(proposed()), "square")).toBe("waiting");
  });

  it("a change still running is not settled until every channel has been tried", () => {
    let next = updateChange(proposed(), "CH-1", (x) => ({ ...x, status: "running" }));
    next = send(next, "CH-1", "square", "bulk");
    expect(change(next).status).toBe("running");
  });
});

describe("rolling back", () => {
  const done = (() => {
    let s = approveAll(proposed(), "CH-1");
    s = send(s, "CH-1", "ubereats", "item", "missed");
    s = confirmName(s, "skip:avocado-toast");
    return send(s, "CH-1", "skip", "bulk", "missed");
  })();
  const back = rollback(done, "CH-1", "CH-2", AT);
  const undo = change(back, "CH-2");

  it("is a new change that waits for approval like any other", () => {
    expect(undo.status).toBe("pending");
    expect(undo.rollbackOf).toBe("CH-1");
    expect(change(back, "CH-1").rolledBack).toBe(true);
    expect(undo.summary).toMatch(/^undo of CH-1: /);
  });

  it("puts back each from price, and moves the weekly figure the other way", () => {
    const orig = change(done, "CH-1");
    for (const ch of changeChannels(orig)) {
      expect(undo.ops[ch].map((o) => [o.itemId, o.cents, o.from])).toEqual(
        orig.ops[ch].map((o) => [o.itemId, o.from, o.cents]),
      );
    }
    expect(undo.weeklyCents).toBe(-orig.weeklyCents);
  });

  it("the rows show the reverse direction", () => {
    const r = must(undo.rows[0]);
    const o = must(change(done, "CH-1").rows[0]);
    expect(r.channels.square?.from).toBe(o.channels.square?.to);
    expect(r.channels.square?.to).toBe(o.channels.square?.from);
  });

  it("sent in bulk, Uber says yes to the rollback too and leaves the plates: the look catches it again", () => {
    const s = approveAll(back, "CH-2");
    expect(change(s, "CH-2").status).toBe("partly");
    expect(verdict(change(s, "CH-2"), "ubereats")).toBe("silent-no-op");
  });

  it("approved, sent and the misses re-sent, every channel reads as it started", () => {
    const s = send(approveAll(back, "CH-2"), "CH-2", "ubereats", "item", "missed");
    expect(change(s, "CH-2").status).toBe("done");
    const now = buildState(s.history, s.confirmed);
    const start = buildState([], s.confirmed);
    expect(JSON.stringify(now)).toBe(JSON.stringify(start));
  });

  it("an unknown id changes nothing", () => {
    expect(rollback(done, "CH-404", "CH-3", AT)).toBe(done);
  });
});

describe("which change the approve step shows", () => {
  it("the one asked for by id, or nothing if it does not exist", () => {
    const s = proposed();
    expect(currentChange(s, "CH-1")?.id).toBe("CH-1");
    expect(currentChange(s, "CH-9")).toBeNull();
  });
  it("else the one waiting, else the latest that ran", () => {
    const s = approveAll(proposed(), "CH-1");
    expect(currentChange(proposed(), null)?.id).toBe("CH-1");
    expect(currentChange(s, null)?.id).toBe("CH-1");
    expect(currentChange(blankSession(), null)).toBeNull();
  });
});

describe("small things", () => {
  it("confirming a name twice keeps one copy", () => {
    const s = confirmName(confirmName(blankSession(), "skip:x"), "skip:x");
    expect(s.confirmed).toEqual(["skip:x"]);
  });
  it("change ids are short, readable and differ with time and draw", () => {
    expect(changeId(1_765_000_000_000, 0.5)).toMatch(/^CH-[0-9A-Z]{7}$/);
    expect(changeId(1_765_000_000_000, 0.1)).not.toBe(changeId(1_765_000_000_000, 0.9));
  });
  it.each([
    [123456, "$1,234.56"],
    [-350, "-$3.50"],
    [0, "$0.00"],
    [-0.4, "$0.00"],
    [612.25, "$6.12"],
  ])("formatCents(%d) is %s", (c, s) => {
    expect(formatCents(c)).toBe(s);
  });
  it("formats signed, percentage and whole-dollar figures", () => {
    expect(formatSigned(1200)).toBe("+$12.00");
    expect(formatSigned(-350)).toBe("-$3.50");
    expect(formatSigned(0)).toBe("$0.00");
    expect(formatPct(0.4567)).toBe("45.7%");
    expect(formatDollars(110769)).toBe("$1,108");
    expect(formatCents(null)).toBe("");
    expect(formatCents(Number.NaN)).toBe("");
  });
});
