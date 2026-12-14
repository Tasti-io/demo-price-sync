/**
 * The four functions, called the way Vercel calls them: a Web Request in, a Web
 * Response out. The clock is injected, so answers are exact.
 */
import { describe, expect, it } from "vitest";
import type { Deps } from "../server/schema.js";
import { buildState } from "../src/core/channels.js";
import type { Preview } from "../src/core/rule.js";
import type { Snapshot } from "../src/core/snapshot.js";
import type { PublishResult, Push, VerifyResult } from "../src/core/types.js";
import { createHandler as previewHandler } from "./preview.js";
import { createHandler as publishHandler } from "./publish.js";
import { createHandler as stateHandler } from "./state.js";
import { createHandler as verifyHandler } from "./verify.js";

const NOW = new Date("2026-12-13T18:30:00.000Z");
const deps: Deps = { now: () => NOW };
const state = stateHandler(deps);
const previewApi = previewHandler(deps);
const publishApi = publishHandler(deps);
const verifyApi = verifyHandler(deps);

type Handle = (r: Request) => Promise<Response>;

async function post<T>(handle: Handle, body: unknown, init: RequestInit = {}) {
  const res = await handle(
    new Request("http://localhost/api/x", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
      ...init,
    }),
  );
  return { status: res.status, headers: res.headers, body: (await res.json()) as T & { error?: string } };
}

describe("every endpoint", () => {
  const all: [string, Handle][] = [
    ["state", state],
    ["preview", previewApi],
    ["publish", publishApi],
    ["verify", verifyApi],
  ];

  it.each(all)("%s answers GET with 405 and says POST", async (_n, handle) => {
    const res = await handle(new Request("http://localhost/api/x"));
    expect(res.status).toBe(405);
    expect(res.headers.get("allow")).toBe("POST");
  });

  it.each(all)("%s answers a body that is not JSON with 400, not a crash", async (_n, handle) => {
    const r = await post(handle, "{not json");
    expect(r.status).toBe(400);
    expect(r.body.error).toBe("could not read the request");
  });

  it.each(all)("%s answers a body that is not an object with 400", async (_n, handle) => {
    const r = await post(handle, "[1,2,3]");
    expect(r.status).toBe(400);
  });

  it.each(all)("%s refuses a body over 64 KB with 413", async (_n, handle) => {
    const r = await post(handle, { history: [], pad: "x".repeat(70 * 1024) });
    expect(r.status).toBe(413);
  });

  it.each(all)("%s is never cached", async (_n, handle) => {
    const r = await post(handle, {});
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(r.headers.get("content-type")).toContain("application/json");
  });

  it.each(all)("%s refuses a tampered history with 400 and the reason", async (_n, handle) => {
    const r = await post(handle, {
      history: [{ channel: "grubhub", mode: "bulk", ops: [] }],
      push: { channel: "square", mode: "bulk", ops: [] },
      rule: { scope: {}, fixDrift: true },
    });
    expect(r.status).toBe(400);
    expect(r.body.error).toBe("unknown channel in history");
  });
});

describe("/api/state", () => {
  it("an empty body is Harbour & Co as it starts", async () => {
    const r = await post<Snapshot>(state, {});
    expect(r.status).toBe(200);
    expect(r.body.group).toBe("Harbour & Co");
    expect(r.body.matrix).toHaveLength(19);
    expect(r.body.channels.map((c) => c.id)).toEqual(["square", "website", "doordash", "ubereats", "skip"]);
    expect(r.body.totals.offPolicy).toBe(6);
  });

  it("the same history always gives the same state", async () => {
    const body = { history: [{ channel: "square", mode: "bulk", ops: [{ itemId: "latte", cents: 600 }] }] };
    const a = await post(state, body);
    const b = await post(state, body);
    expect(JSON.stringify(a.body)).toBe(JSON.stringify(b.body));
    expect(JSON.stringify(a.body)).toContain('"cents":600');
  });
});

describe("/api/preview", () => {
  it("a rule in, the concrete change out", async () => {
    const r = await post<Preview>(previewApi, {
      rule: { scope: { category: "Bowls" }, action: { type: "add-cents", value: 100 } },
    });
    expect(r.status).toBe(200);
    expect(r.body.summary).toBe("all bowls +$1.00");
    expect(r.body.ops.square).toHaveLength(3);
  });

  it("a rule outside the limits is a 400 with the reason in words", async () => {
    const r = await post(previewApi, {
      rule: { scope: { category: "Pizza" }, action: { type: "add-pct", value: 400 } },
    });
    expect(r.status).toBe(400);
    expect(r.body.error).toBe("between -20% and +30%");
  });

  it("a rule with nothing in it is a 400", async () => {
    const r = await post(previewApi, { rule: {} });
    expect(r.status).toBe(400);
  });
});

describe("/api/publish then /api/verify", () => {
  const push: Push = { channel: "ubereats", mode: "bulk", ops: [{ itemId: "burger", cents: 2999 }] };

  it("publish reports what the channel said, at the injected time", async () => {
    const r = await post<PublishResult>(publishApi, { history: [], push });
    expect(r.status).toBe(200);
    expect(r.body.accepted).toEqual(["burger"]);
    expect(r.body.at).toBe(NOW.toISOString());
  });

  it("verify, looking separately, finds the price unchanged", async () => {
    const r = await post<VerifyResult>(verifyApi, { history: [push] });
    expect(r.body.ok).toBe(false);
    expect(r.body.checks[0]?.showsCents).toBe(
      buildState([], []).listings.ubereats.find((l) => l.itemId === "burger")?.cents,
    );
  });

  it("the publish endpoint answers a bad push with 400, not a crash", async () => {
    const r = await post(publishApi, {
      history: [],
      push: { channel: "square", mode: "bulk", ops: [{ itemId: "latte", cents: 99999 }] },
    });
    expect(r.status).toBe(400);
    expect(r.body.error).toBe("price out of range in history");
  });

  it("publish with no push is a 400", async () => {
    const r = await post(publishApi, { history: [] });
    expect(r.status).toBe(400);
  });

  it("verify with nothing sent yet is a 400", async () => {
    const r = await post(verifyApi, { history: [] });
    expect(r.status).toBe(400);
    expect(r.body.error).toBe("nothing to verify");
  });

  it("publish does not apply the push; only the history the browser sends back does", async () => {
    await post(publishApi, {
      history: [],
      push: { channel: "square", mode: "bulk", ops: [{ itemId: "latte", cents: 650 }] },
    });
    const s = await post<Snapshot>(state, {});
    expect(s.body.matrix.find((m) => m.itemId === "latte")?.cells.square?.cents).toBe(575);
  });
});
