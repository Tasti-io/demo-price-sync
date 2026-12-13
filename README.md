# Price sync

One price change, seen on every channel. A rule in, every till, website and delivery-app price out, approved by a person, sent, and then looked at again, because the app that says yes is not always the app that changed.

[![Live demo](https://img.shields.io/badge/live-prices.tasti.io-0abab5)](https://prices.tasti.io)
[![CI](https://github.com/Tasti-io/demo-price-sync/actions/workflows/ci.yml/badge.svg)](https://github.com/Tasti-io/demo-price-sync/actions/workflows/ci.yml)
[![TypeScript strict](https://img.shields.io/badge/TypeScript-strict-3178c6)](tsconfig.json)
[![License: MIT](https://img.shields.io/badge/license-MIT-121615)](LICENSE)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/hero-dark.png">
  <img alt="Price sync: the headline 'One price change, seen on every channel', and below it a five-step tool, Menu everywhere, What each sale leaves, Make a change, Approve, Log" src="docs/media/hero-light.png">
</picture>

## Try it

Open **[prices.tasti.io](https://prices.tasti.io)**. The first step shows nineteen items on five channels with the six prices that break the rule marked. Press **Fix these in one change**, then **Send for approval**, then **Approve and send**, and watch Uber Eats report success while the second look finds three prices unchanged.

Each step has its own link: [menu](https://prices.tasti.io/#/menu), [what each sale leaves](https://prices.tasti.io/#/margins), [make a change](https://prices.tasti.io/#/change), [approve](https://prices.tasti.io/#/approve), [log](https://prices.tasti.io/#/log). Everything you do lives in your browser; **Reset the demo** puts it back.

The five channels are simulated. Square, DoorDash, Uber Eats and SkipTheDishes are real names; how they behave here is invented to show two ways a handoff fails quietly, and the page says so.

## What it proves

**The job.** A group raises the till price of brunch by 50 cents. The website follows the till, and each delivery app should sit 15% above it, rounded up to .49 or .99, to carry the commission. In practice someone retypes the change into three tablets, some of it does not land, and the apps keep selling at last month's price for weeks. Nobody notices, because every app said "saved".

**The number it surfaces.** What the gap costs, as arithmetic on stated assumptions, never as a forecast. A group selling **$40,000 a month** through the apps that raises prices **4%** and leaves the apps behind for **three weeks** gives up 40,000 x 12 / 52 x 4% x 3, **about $1,108**. The demo shows the same kind of figure for its own planted drift: $229.52 a week short on the apps, if volume holds.

**What it will not do.** Call a change done because a channel said so. Every send is followed by a separate read of the channel, and a lane only turns green when every intended price is seen there. It also never guesses which app listing is which item: an unmatched name waits for a person.

| Light                                                 | Dark                                                | Phone                                                               |
| ----------------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------- |
| ![The second look, light](docs/media/sweep-light.png) | ![The second look, dark](docs/media/sweep-dark.png) | ![Uber Eats said yes, at 375 px](docs/media/mobile-sweep-light.png) |

<details>
<summary>Every step, and the "How it works" section</summary>

![Menu everywhere: every price on every channel, the six off the rule marked](docs/media/menu-light.png)

![What each sale leaves: a margin waterfall for the weakest app item and a table for all nineteen](docs/media/margins-light.png)

![Make a change: presets, the rule as a form, and a preview of every price it moves](docs/media/change-light.png)

![The sweep mid-run: three lanes checked, DoorDash being looked at again, two waiting](docs/media/sweeping-light.png)

![The log: every change, its outcome, what each channel showed](docs/media/log-light.png)

![How it works: a six-step pipeline, the one rule, the guards](docs/media/how-it-works-light.png)

</details>

## Architecture

```mermaid
flowchart LR
  browser["Browser session<br/>history, confirmed names, changes<br/>(localStorage)"] -- "POST session" --> state["api/state.ts"]
  browser -- "POST session + rule" --> preview["api/preview.ts"]
  browser -- "POST session + push" --> publish["api/publish.ts"]
  browser -- "POST session + push" --> verify["api/verify.ts"]
  state --> check{"zod + checkHistory<br/>whole history or nothing"}
  preview --> check
  publish --> check
  verify --> check
  check --> replay["buildState<br/>replay from Harbour's<br/>starting listings"]
  replay --> core["src/core<br/>pricing, rule, channels,<br/>snapshot"]
  core --> res["JSON, nothing stored"]
  res --> browser
  check -. refused .-> bad["400, reason in words"]
```

```mermaid
sequenceDiagram
  autonumber
  actor O as Ops manager
  actor A as Owner
  participant P as Page (React)
  participant S as Session (browser)
  participant F as /api/*
  participant C as Simulated channel
  O->>P: "Brunch +50c and fix every app"
  P->>F: preview(session, rule)
  F-->>P: every price it moves, what it is worth a week, what will be refused
  O->>P: Send for approval
  P->>S: propose(change)
  A->>P: Approve and send
  loop each channel
    P->>F: publish(session, push)
    F->>C: send
    C-->>F: "accepted all 6"
    F-->>P: what the channel said
    P->>S: record the push
    P->>F: verify(session, push)
    F->>C: read it back, price by price
    C-->>F: 3 of 6 showing the new price
    F-->>P: said yes, did not change
  end
  P-->>A: lanes: live and checked, refused, or said yes and did not change
```

```mermaid
stateDiagram-v2
  [*] --> pending: proposed, with its preview
  pending --> replaced: a newer change is proposed
  pending --> rejected: owner rejects
  pending --> running: owner approves
  running --> done: every channel seen at the new price
  running --> partly: a channel refused, or said yes and changed nothing
  partly --> running: re-send one at a time, or confirm a name and retry
  done --> [*]
  partly --> [*]
  rejected --> [*]
  replaced --> [*]
  note right of done
    Roll back marks a sent change and
    proposes its undo as a new pending
    change, approved and checked like any other.
  end note
```

More in [docs/architecture.md](docs/architecture.md).

## The one rule

**Saying is not doing. A change is not reported as done until it has been seen.**

Each channel has two faces in `src/core/channels.ts`, kept apart on purpose: `publish()` is what the channel _says_ when it is sent a change, and `verify()` is a separate read afterwards that compares every intended price with what the channel now shows. Only `verify()` decides the colour of a lane.

The demo plants the two ways a handoff fails quietly:

- **Uber Eats** accepts a bulk update and leaves the items that carry modifier groups (half chicken, salmon plate, burger) at their old price. Re-sent one item at a time, they move.
- **SkipTheDishes** refuses an item whose listed name ("Avo Toast (V)") nobody has confirmed as a menu item. A person confirms it once; the tool never guesses, because a guessed match changes the price of the wrong thing.

A tool that trusts the first answer reports a clean run on both. These illustrate failure modes; they do not describe how either app's real API behaves.

## Guards

There is no database and no key. The browser keeps a session (the pushes it has made, the names it has confirmed, the changes it has proposed) and sends it with every request. The server rebuilds every channel by replaying that history from Harbour's starting listings, so nothing a visitor does is seen by anybody else.

Because the history comes from a browser, it is not trusted:

1. **POST only, 64 KB.** The body is read as a stream and refused past the cap (413). Anything else is a 405.
2. **zod, then `checkHistory()`.** Unknown channels or items, prices outside $1 to $100 or not in whole cents, more than 80 pushes or 60 operations a push: the whole history is refused with the reason, never applied in part.
3. **`checkRule()` bounds every change.** Dollars between -$5 and +$5, percent between -20% and +30%, target food cost between 15% and 45%. Outside that the preview says why and nothing can be proposed.
4. **Pure, clockless core.** `src/core` reads no clock and draws no random number; the time comes in as an argument. A test reads its source and fails if that changes, or if anything on the server path calls the network or writes anywhere.

## Decisions

<details>
<summary><b>A second read after every send, over trusting the answer</b></summary>

We chose to verify each channel with a separate read, over marking it done when the API said yes, because a bulk endpoint that returns success for items it skipped is the failure nobody sees. The cost is one extra request per channel; the alternative is weeks of wrong prices.
</details>

<details>
<summary><b>The session in the browser, replayed on the server, over a database</b></summary>

We chose to keep each visitor's history in `localStorage` and rebuild the channels from it on every request, over a shared store, because a public demo must not let one visitor's change appear on another's screen, and a stateless function cannot be filled up or vandalised. The price is that the history is untrusted input, which is what guard 2 is for.
</details>

<details>
<summary><b>A rule, over a list of prices</b></summary>

We chose to let the ops manager say "+$1 on bowls" or "plates to 30% food cost" and derive every price from it, over editing prices one by one, because the rule is what the owner actually approves, and the same rule gives the same five prices every time. The till moves in quarters and is never rounded down; each app follows the new till by Harbour's own markup.
</details>

<details>
<summary><b>Confirm a name once, over fuzzy matching</b></summary>

We chose to make a person confirm "Avo Toast (V)" is Avocado toast, once, over matching names by similarity, because a guessed match silently changes the price of the wrong item. After confirmation the match is a lookup, so it cannot drift between runs.
</details>

<details>
<summary><b>Over-the-rule prices listed, not counted as a loss</b></summary>

We chose to mark a price above the rule (Skip's Margherita, +$2) without adding it to the weekly shortfall, because it is a choice the owner may want to keep, not money lost. The headline only counts prices under the rule, so it never inflates itself.
</details>

<details>
<summary><b>A month is 52 weeks over 12, over four weeks</b></summary>

We chose 52/12 weeks a month everywhere a weekly figure becomes a monthly one, over the four-week shortcut, because four weeks understates a month by about 8%, and every figure here is arithmetic someone should be able to redo.
</details>

<details>
<summary><b>Hash routes with redirects, over separate pages</b></summary>

We chose one page with `#/menu` through `#/log`, over the five HTML pages of the first version, so the stepper can carry state from step to step without a reload. `vercel.json` redirects the old `/margins`, `/change`, `/approve` and `/log` to their new addresses, so links already shared still work.
</details>

<details>
<summary><b>Vite and Vercel Functions, over Next.js</b></summary>

We chose a static Vite build plus `api/*.ts` functions with Web `Request`/`Response`, over a framework, because the page needs no server rendering and each function is a few lines around the core. `dev/vite-api.ts` serves the same handlers in-process during `npm run dev` and `vite preview`.
</details>

## Run it locally

Node 22 or newer. No keys or secrets of any kind.

```bash
npm ci
npm run dev        # http://localhost:3050, page and /api/* together
```

The Harbour & Co data under `src/harbour` and the design tokens in `src/ui/tokens.css` are vendored from [harbour-data](https://github.com/Tasti-io/harbour-data) with `node ../harbour-data/sync.mjs .`; do not edit them by hand. CI checks they match upstream.

## Tests

```bash
npm run typecheck  # tsc, strict + noUncheckedIndexedAccess
npm run lint       # Biome
npm test           # Vitest: 243 tests, no network
npm run e2e        # builds, then Playwright: 11 smoke tests x desktop 1440 px and phone 375 px
npm run media      # re-captures docs/media and public/og.png from the running app
```

What is covered:

- **Core** (`src/core/*.test.ts`): every claim of the first version's 44-check self-test, plus tables: .49/.99 rounding across price bands, quarter rounding of the till, each kind of rule and every limit edge, drift detection for each planted case, margins on every channel, the 52/12 month, the lag-cost arithmetic, history checks for each way a history can be malformed, publish versus verify for both planted failures, and the whole change lifecycle (approve, partly, re-send, confirm and retry, done, roll back).
- **Endpoints** (`api/api.test.ts`): POST only, the body cap, a bad body or rule as a 400 with the reason in words, the same history always giving the same state, publish never applying a push by itself.
- **Hygiene** (`src/hygiene.test.ts`): the vendored Harbour copy matches its `VERSION` hash; no network, storage or file writes on the server path; no clock or randomness in the core; no em dashes in anything a visitor or reviewer reads; the page says the channels are simulated and never calls a margin profit.
- **End to end** (`e2e/smoke.spec.ts`): against the built app, the matrix shows 19 items with 6 off the rule, the waterfall switches item and channel, a brunch change is approved and Uber Eats is caught saying yes, re-sending one at a time and confirming Skip's name both turn their lanes green, the log records it, a rollback is checked too, an out-of-range rule is refused, reset restores the planted drift, the theme toggle persists, and nothing overflows at 375 px.

## Project layout

```
src/
  core/        pure domain: money, catalog, pricing, rule, channels, snapshot, session (+ tests)
  harbour/     vendored Harbour & Co data (menu, ingredients, channels, listings), VERSION
  ui/          tokens.css (vendored, do not edit), fonts, Button, Card, Chip, Money, Skeleton, Frame
  app/         the five steps, the margin waterfall, the sweep, the session store, the api client
api/           state.ts, preview.ts, publish.ts, verify.ts: one Vercel function each (+ tests)
server/        http.ts (POST-only endpoint, body cap), schema.ts (zod request bodies)
dev/           vite-api.ts: serves api/*.ts in-process for dev and preview
e2e/           Playwright smoke test and media capture
docs/          architecture.md, media/
```

---

Part of the [Tasti.io demos](https://demo.tasti.io). The data is the fictional Harbour & Co from [harbour-data](https://github.com/Tasti-io/harbour-data); the product these demos come from is [Tasti Desk](https://desk.tasti.io). Harbour & Co is invented. The machinery is not.
