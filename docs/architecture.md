# Architecture

Price sync is a static React page and four small Vercel functions. The page draws and keeps
the visitor's session; the functions replay that session and answer; a pure core does every
piece of arithmetic and every simulated channel in between.

## The dependency rule

```
src/app  ──┐
           ├──> src/core   (pure: no I/O, no clock, no randomness, no env)
api/     ──┤        └──> src/harbour  (vendored data, do not edit)
           └──> server/    (POST-only endpoint wrapper, zod request bodies)
```

- `src/core` imports nothing but its own files and `src/harbour`. Time comes in as an `at`
  argument, ids as arguments too, so every function gives the same answer for the same input.
- `server/http.ts` turns a schema and a function into a handler: POST only, the body read as
  a stream and capped at 64 KB, zod on the parsed JSON, `{ error }` from the core as a 400.
- `api/*.ts` each export `createHandler(deps)` and a `POST` built from it. The only dependency
  is the clock, so the tests run with a fixed time.
- `src/app` validates every response with zod (`src/app/api.ts`) and keeps the session in
  `localStorage` through a tiny external store (`session-store.ts`). Decisions about a change
  (propose, record an attempt, settle, roll back) live in `src/core/session.ts`, so the page
  only calls them.

## The core, file by file

| File          | What it holds                                                                              |
| ------------- | ------------------------------------------------------------------------------------------ |
| `money.ts`    | Integer cents, formatting, signed and percentage display                                   |
| `catalog.ts`  | Channel order, lookups for channels, items and ingredients that throw on a miss            |
| `pricing.ts`  | Food and packaging cost, margins, the app rule (x1.15, up to .49/.99), drift, the lag cost |
| `rule.ts`     | A change as a rule, its limits, the new till price, the preview of every price it moves    |
| `channels.ts` | History checks, replay into channel state, `publish()` and the separate `verify()`         |
| `snapshot.ts` | Everything the first two steps draw, in one object                                         |
| `session.ts`  | The browser's session: changes, attempts, verdicts, roll back, confirmed names             |

## One change, end to end

1. **Preview.** The page posts the session and the rule to `/api/preview`. The function
   checks the history, replays it, and `preview()` returns every price on every channel the
   rule moves, what each sale leaves afterwards, the weekly and monthly difference if volume
   holds, and warnings for anything that will be refused (an unconfirmed name).
2. **Propose.** `propose()` stores the change as pending in the session, with the preview it
   was approved against. Proposing again replaces it.
3. **Approve.** For each channel in turn, the page posts the push to `/api/publish`, which
   reports what the simulated channel says. The push is added to the history, and the page
   then posts to `/api/verify`, which replays the new history and reads every intended price
   back.
4. **Verdict.** `verdict()` compares the two answers: live (seen), refused (the channel said
   no), or silent no-op (the channel said yes and the price did not move). The change settles
   as done or partly.
5. **Fix.** Uber Eats' missed items are re-sent one at a time; Skip's unmatched name is
   confirmed by a person and the channel retried. Each fix is another attempt, checked the
   same way.
6. **Roll back.** Proposes the inverse as a new pending change, which goes through the same
   approval and the same second look.

## Why replay instead of storage

The server keeps nothing. A request carries the whole history, at most 80 pushes of at most
60 operations, and `buildState()` rebuilds every channel from Harbour's starting listings by
applying it in order. That makes the functions stateless and the demo private to each
visitor, at the cost of treating the history as untrusted input: `checkHistory()` refuses it
whole if anything in it is malformed, so a crafted body cannot produce a half-applied state.

## Local development

`dev/vite-api.ts` is a small Vite plugin that serves `api/*.ts` in-process, for both `vite`
(dev) and `vite preview` (the built app the end-to-end test runs against). It turns the Node
request into a Web `Request`, calls the module's exported `POST`, and streams the Web
`Response` back, which is the same contract Vercel uses.

## Import specifiers

Code that runs inside a Vercel function (`api/`, `server/`, `src/core/`, `src/harbour/`)
imports with a `.js` extension (`./pricing.js`), which TypeScript maps to `.ts` and which
still resolves after Vercel compiles each file to ESM on its own. Browser-only code
(`src/app/`, `src/ui/`) is bundled by Vite and imports without extensions. A hygiene test
enforces the first half.

## Vendored data

`src/harbour/*` and `src/ui/tokens.css` come from
[harbour-data](https://github.com/Tasti-io/harbour-data) through its `sync.mjs`, with a
`VERSION` hash over their contents. The unit tests recompute the hash; CI also checks out
harbour-data and runs `sync.mjs --check` so a drift from upstream fails the build.
