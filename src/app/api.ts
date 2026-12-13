/**
 * The page's side of the four functions. Every answer is checked against a schema
 * before anything is drawn from it: the page does no pricing arithmetic, so the only
 * way a wrong number reaches the screen is a wrong answer, and a wrong shape stops here.
 */
import { z } from "zod";
import type { Preview } from "../core/rule";
import type { Session } from "../core/session";
import type { Snapshot } from "../core/snapshot";
import type { PublishResult, Push, VerifyResult } from "../core/types";
import { CATEGORIES } from "../harbour/menu";

const channelId = z.enum(["square", "website", "doordash", "ubereats", "skip"]);
const itemId = z.string() as unknown as z.ZodType<Push["ops"][number]["itemId"]>;
const category = z.enum(CATEGORIES);
const byChannel = <T extends z.ZodType>(t: T) => z.object({ square: t, website: t, doordash: t, ubereats: t, skip: t });
const partialByChannel = <T extends z.ZodType>(t: T) =>
  z.object({
    square: t.optional(),
    website: t.optional(),
    doordash: t.optional(),
    ubereats: t.optional(),
    skip: t.optional(),
  });

const margin = z.object({
  priceCents: z.number(),
  foodCents: z.number(),
  packCents: z.number(),
  feeCents: z.number(),
  leftCents: z.number(),
  leftPct: z.number(),
});

const driftSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.enum(["under-policy", "over-policy"]),
    channel: channelId,
    itemId,
    name: z.string(),
    shownAs: z.string(),
    haveCents: z.number(),
    wantCents: z.number(),
    weeklyCents: z.number(),
  }),
  z.object({
    kind: z.literal("unconfirmed-name"),
    channel: channelId,
    itemId,
    name: z.string(),
    shownAs: z.string(),
    haveCents: z.number(),
  }),
  z.object({ kind: z.literal("not-listed"), channel: channelId, itemId, name: z.string() }),
]);

export const snapshotSchema = z.object({
  group: z.string(),
  channels: z.array(
    z.object({
      id: channelId,
      label: z.string(),
      kind: z.enum(["pos", "app", "display"]),
      feeRate: z.number(),
      feeLabel: z.string(),
      takesOrders: z.boolean(),
    }),
  ),
  categories: z.array(category),
  policy: z.object({ appMarkup: z.number(), appEndings: z.array(z.number()), posStepCents: z.number() }),
  matrix: z.array(
    z.object({
      itemId,
      name: z.string(),
      category,
      cells: byChannel(
        z
          .object({
            cents: z.number().int(),
            wantCents: z.number().int(),
            name: z.string(),
            mapping: z.enum(["confirmed", "suggested"]),
          })
          .nullable(),
      ),
    }),
  ),
  drift: z.array(driftSchema),
  margins: z.array(
    z.object({
      itemId,
      name: z.string(),
      category,
      foodCents: z.number(),
      cells: partialByChannel(margin.extend({ weekly: z.number() })),
    }),
  ),
  totals: z.object({
    items: z.number(),
    listings: z.number(),
    offPolicy: z.number(),
    underWeeklyCents: z.number(),
    unconfirmed: z.number(),
    notListed: z.number(),
  }),
});

const plannedOp = z.object({ itemId, cents: z.number().int(), from: z.number().int() });

export const previewSchema = z.object({
  summary: z.string(),
  rule: z.object({
    scope: z.object({ category: category.nullable(), itemIds: z.array(itemId) }),
    action: z.object({ type: z.enum(["add-cents", "add-pct", "target-food-pct"]), value: z.number() }).nullable(),
    fixDrift: z.boolean(),
  }),
  rows: z.array(
    z.object({
      itemId,
      name: z.string(),
      category,
      channels: partialByChannel(
        z.object({
          from: z.number(),
          to: z.number(),
          moves: z.boolean(),
          leftBefore: z.number().nullable(),
          leftAfter: z.number().nullable(),
          leftPctAfter: z.number().nullable(),
        }),
      ),
    }),
  ),
  ops: byChannel(z.array(plannedOp)),
  warnings: z.array(z.object({ channel: channelId, itemId, text: z.string() })),
  counts: byChannel(z.number()),
  weeklyCents: z.number(),
  monthlyCents: z.number(),
});

export const publishSchema = z.object({
  channel: channelId,
  label: z.string(),
  accepted: z.array(itemId),
  refused: z.array(z.object({ itemId, reason: z.string() })),
  at: z.string(),
});

export const verifySchema = z.object({
  channel: channelId,
  checks: z.array(
    z.object({
      itemId,
      name: z.string(),
      wantCents: z.number(),
      showsCents: z.number().nullable(),
      ok: z.boolean(),
    }),
  ),
  ok: z.boolean(),
  at: z.string(),
});

async function call<T>(path: string, schema: z.ZodType, body: unknown, signal?: AbortSignal): Promise<T> {
  const res = await fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: signal ?? null,
  });
  const json: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const error = (json as { error?: unknown } | null)?.error;
    throw new Error(typeof error === "string" ? error : `request failed (${res.status})`);
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) throw new Error("the server answered in a shape this page does not know");
  return parsed.data as T;
}

const envelope = (s: Session) => ({ history: s.history, confirmed: s.confirmed });

export const fetchState = (s: Session, signal?: AbortSignal) =>
  call<Snapshot>("/api/state", snapshotSchema, envelope(s), signal);

export const fetchPreview = (s: Session, rule: unknown, signal?: AbortSignal) =>
  call<Preview>("/api/preview", previewSchema, { ...envelope(s), rule }, signal);

export const sendPush = (s: Session, push: Push) =>
  call<PublishResult>("/api/publish", publishSchema, { ...envelope(s), push });

/** Look at the channel the last push in this session went to. */
export const lookAgain = (s: Session) => call<VerifyResult>("/api/verify", verifySchema, envelope(s));
