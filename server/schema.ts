/**
 * The envelope every request body must fit before the core sees it. zod checks the
 * shape; the core's own checks (checkHistory, checkRule) then decide whether what is
 * inside makes sense for Harbour & Co, and refuse it whole if not.
 */
import { z } from "zod";
import { LIMITS } from "../src/core/channels.js";

/** The visitor's session as the browser sends it: the pushes so far and the names confirmed. */
export const sessionBody = z.object({
  history: z
    .array(z.unknown())
    .max(LIMITS.maxPushes + 1)
    .optional(),
  confirmed: z
    .array(z.unknown())
    .max(LIMITS.maxConfirmed * 2)
    .optional(),
});

export const stateBody = sessionBody;
export const verifyBody = sessionBody;
export const previewBody = sessionBody.extend({ rule: z.unknown() });
export const publishBody = sessionBody.extend({ push: z.unknown() });

/** What every function is given from outside: only a clock. */
export interface Deps {
  now: () => Date;
}

export const realDeps: Deps = { now: () => new Date() };
