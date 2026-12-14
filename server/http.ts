/**
 * The plumbing every endpoint shares: POST only, a JSON body read with a size cap
 * and checked against a schema, a JSON answer that is never cached. A bad body is a
 * 400 with a reason in words, never a crash and never a stack trace.
 */
import type { z } from "zod";

/** Bodies are small (a list of pushes), so 64 KB is generous. */
export const MAX_BODY_BYTES = 64 * 1024;

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

/** The body as text, stopped at the cap while it streams so an oversized body is never held whole. */
export async function readText(request: Request, max = MAX_BODY_BYTES): Promise<string | { tooBig: true }> {
  const declared = Number(request.headers.get("content-length"));
  if (declared > max) return { tooBig: true };
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return { tooBig: true };
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.byteLength;
  }
  return new TextDecoder().decode(out);
}

/**
 * Wrap a handler: POST only, JSON in and checked by `schema`, JSON out. The handler
 * returns either a value (200) or `{ error }` (400).
 */
export function endpoint<S extends z.ZodType>(
  schema: S,
  fn: (body: z.output<S>) => unknown,
): (request: Request) => Promise<Response> {
  return async (request) => {
    if (request.method !== "POST") {
      const res = json({ error: "POST only" }, 405);
      res.headers.set("allow", "POST");
      return res;
    }
    const text = await readText(request);
    if (typeof text !== "string") return json({ error: "that request is too large" }, 413);
    let raw: unknown;
    try {
      raw = text ? JSON.parse(text) : {};
    } catch {
      return json({ error: "could not read the request" }, 400);
    }
    const parsed = schema.safeParse(raw);
    if (!parsed.success) return json({ error: "could not read the request" }, 400);
    const out = fn(parsed.data);
    const isError = typeof out === "object" && out !== null && "error" in out;
    return json(out, isError ? 400 : 200);
  };
}
