/**
 * Step 2. What one sale of each item leaves behind, on each channel.
 *
 * The till price is the number everyone knows. The number that decides whether an
 * app is worth being on is what a sale leaves after the food, the packaging and the
 * channel's cut, and it is different on every channel for the same burger.
 */
import { useState } from "react";
import { SELLING_CHANNELS } from "../core/catalog";
import { formatCents, formatPct } from "../core/money";
import { type MarginRow, weakestApp } from "../core/pricing";
import type { Snapshot } from "../core/snapshot";
import type { ChannelId, MenuItemId } from "../core/types";
import { Card } from "../ui/Card";
import { Chip, Dot } from "../ui/Chip";
import { Skeleton } from "../ui/Skeleton";
import { Footnote, Notice, Panel, StepIntro } from "./bits";
import { SHORT, TITLE } from "./labels";
import { href } from "./route";
import { useSnapshot } from "./use-snapshot";
import { Waterfall } from "./Waterfall";

/** Under this share left, a cell is marked: the threshold the operator asked to watch. */
const WATCH = 0.45;

export function MarginsStep() {
  const { data, error } = useSnapshot();
  return (
    <>
      <StepIntro title="What each sale leaves">
        The same item leaves a different amount on every channel. This is the price, minus the card fees or the
        app&apos;s commission, minus the packaging when it leaves the building, minus the food. Not profit: labour and
        rent still come out of it.
      </StepIntro>
      {error ? <Notice tone="crit">Something went wrong: {error}.</Notice> : null}
      {data ? <MarginsBody s={data} /> : <MarginsSkeleton />}
    </>
  );
}

/** Open on the item that leaves the least on any app: the one worth a look first. */
function weakestItem(rows: MarginRow[]): { itemId: MenuItemId; channel: ChannelId } | null {
  let best: { itemId: MenuItemId; channel: ChannelId; pct: number } | null = null;
  for (const r of rows) {
    const w = weakestApp(r);
    if (w && (!best || w.leftPct < best.pct)) best = { itemId: r.itemId, channel: w.channel, pct: w.leftPct };
  }
  return best;
}

function MarginsBody({ s }: { s: Snapshot }) {
  const first = weakestItem(s.margins);
  const [itemId, setItemId] = useState<MenuItemId | null>(first?.itemId ?? null);
  const [picked, setPicked] = useState<ChannelId | null>(first?.channel ?? null);
  const row = s.margins.find((r) => r.itemId === itemId) ?? s.margins[0];
  if (!row) return null;
  const sells = SELLING_CHANNELS.filter((c) => row.cells[c]);
  const ch: ChannelId = picked && row.cells[picked] ? picked : (weakestApp(row)?.channel ?? "square");
  const cell = row.cells[ch];
  const info = s.channels.find((c) => c.id === ch);
  const feeLabel = info?.feeLabel ? info.feeLabel.charAt(0).toUpperCase() + info.feeLabel.slice(1) : "Fees";

  const select = (id: MenuItemId) => {
    setItemId(id);
    const next = s.margins.find((r) => r.itemId === id);
    if (next && !(picked && next.cells[picked])) setPicked(next ? (weakestApp(next)?.channel ?? "square") : "square");
    document.getElementById("waterfall")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="flex flex-col gap-6" data-testid="margins">
      <Card className="scroll-mt-24 overflow-hidden" id="waterfall">
        <div className="flex flex-col gap-4 border-b border-line px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div>
            <p className="text-[11.5px] font-semibold uppercase tracking-[0.1em] text-muted">One sale, taken apart</p>
            <h3 className="mt-1 text-[19px] font-bold tracking-[-0.02em]" data-testid="waterfall-title">
              {row.name} on {TITLE[ch]}
            </h3>
          </div>
          <fieldset className="segmented" aria-label="Channel">
            {sells.map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={c === ch}
                onClick={() => setPicked(c)}
                className="segmented-btn"
              >
                {SHORT[c]}
              </button>
            ))}
          </fieldset>
        </div>
        <div className="grid gap-6 p-5 sm:p-6 lg:grid-cols-[1.6fr_1fr]">
          {cell ? (
            <Waterfall
              key={`${row.itemId}:${ch}`}
              margin={cell}
              feeLabel={feeLabel}
              title={`${row.name} on ${TITLE[ch]}`}
            />
          ) : null}
          <div className="flex flex-col gap-3">
            <p className="text-[13.5px] leading-[1.6] text-muted">
              Same dish, same kitchen, {sells.length} different answers. Food is{" "}
              <span className="num text-fg">{formatCents(row.foodCents)}</span> everywhere; what changes is the price,
              the cut and the box.
            </p>
            <ul className="flex flex-col gap-2">
              {sells.map((c) => {
                const x = row.cells[c];
                if (!x) return null;
                return (
                  <li key={c}>
                    <button
                      type="button"
                      onClick={() => setPicked(c)}
                      aria-pressed={c === ch}
                      className="compare-row flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left"
                    >
                      <span className="w-[74px] shrink-0 text-[13.5px] font-semibold">{SHORT[c]}</span>
                      <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                        <span className="flex items-baseline justify-between gap-2 text-[13px]">
                          <span className="num text-muted">{formatCents(x.priceCents)}</span>
                          <span className={`num font-semibold ${x.leftPct < WATCH ? "text-warn" : ""}`}>
                            {formatCents(x.leftCents)} · {formatPct(x.leftPct)}
                          </span>
                        </span>
                        <span className="unit-bar" aria-hidden="true">
                          <span style={{ transform: `scaleX(${Math.max(0, Math.min(1, x.leftPct))})` }} />
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </Card>

      <Panel
        title="Every item, left after food, packaging and the channel"
        aside={
          <span className="inline-flex items-center gap-1.5">
            <Dot tone="warn" /> under 45% left
          </span>
        }
        testId="margin-table"
      >
        <table className="stack-sm w-full border-collapse text-[14px]">
          <caption className="sr-only">What one sale of each item leaves on each channel that takes orders</caption>
          <thead>
            <tr className="text-left text-[11.5px] font-semibold uppercase tracking-[0.08em] text-muted">
              <th scope="col" className="px-5 py-3 font-semibold sm:px-6">
                Item
              </th>
              {SELLING_CHANNELS.map((c) => (
                <th key={c} scope="col" className="px-3 py-3 text-right font-semibold last:pr-6">
                  {SHORT[c]}
                </th>
              ))}
            </tr>
          </thead>
          {s.categories.map((cat) => (
            <tbody key={cat} className="border-t border-line">
              <tr>
                <th
                  colSpan={5}
                  scope="colgroup"
                  className="bg-surface-2/60 px-5 py-2 text-left text-[11.5px] font-semibold uppercase tracking-[0.1em] text-muted sm:px-6"
                >
                  {cat}
                </th>
              </tr>
              {s.margins
                .filter((r) => r.category === cat)
                .map((r) => {
                  const on = r.itemId === row.itemId;
                  return (
                    <tr key={r.itemId} className={`border-t border-line/70 align-top ${on ? "bg-accent-soft/50" : ""}`}>
                      <td className="px-5 py-2.5 sm:px-6">
                        <button
                          type="button"
                          onClick={() => select(r.itemId)}
                          aria-pressed={on}
                          className="text-left font-medium hover:text-accent-text"
                        >
                          {r.name}
                        </button>
                        {on ? (
                          <span className="ml-2 align-middle">
                            <Chip tone="accent">shown above</Chip>
                          </span>
                        ) : null}
                        <span className="num block text-[11.5px] text-muted">food {formatCents(r.foodCents)}</span>
                      </td>
                      {SELLING_CHANNELS.map((c) => {
                        const x = r.cells[c];
                        return x ? (
                          <td key={c} data-label={SHORT[c]} className="px-3 py-2.5 text-right last:pr-6">
                            <span className="inline-flex flex-col items-end">
                              <span className="inline-flex items-center gap-2">
                                {x.leftPct < WATCH ? <Dot tone="warn" /> : null}
                                <span className={`num ${x.leftPct < WATCH ? "text-warn" : ""}`}>
                                  {formatCents(x.leftCents)}
                                </span>
                              </span>
                              <span className="num text-[11.5px] text-muted">
                                {formatPct(x.leftPct)} of {formatCents(x.priceCents)}
                              </span>
                            </span>
                          </td>
                        ) : (
                          <td
                            key={c}
                            data-label={SHORT[c]}
                            className="px-3 py-2.5 text-right text-[12.5px] text-muted last:pr-6"
                          >
                            not listed
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
            </tbody>
          ))}
        </table>
      </Panel>

      <Footnote>
        <b>Where these come from.</b> Food cost is each item&apos;s recipe at the ingredient prices Harbour &amp; Co
        last paid (the same prices the invoice reader shows on its sample invoice), plus a stated allowance for what is
        too small to list. Commission is the rate in its agreements as stated for this demo. All fictional, all
        arithmetic you can redo.{" "}
        <a className="font-semibold text-accent-text hover:underline" href={href("change")}>
          Change a price
        </a>{" "}
        and this page moves with it.
      </Footnote>
    </div>
  );
}

function MarginsSkeleton() {
  return (
    <div className="flex flex-col gap-6" role="status" aria-busy="true" aria-label="Loading what each sale leaves">
      <div className="card grid gap-6 p-6 lg:grid-cols-[1.6fr_1fr]">
        <div className="flex h-[250px] items-end justify-around gap-4">
          {[100, 30, 12, 35, 60].map((h, i) => (
            <Skeleton key={i} className="w-12" style={{ height: `${h * 2}px` }} />
          ))}
        </div>
        <div className="flex flex-col gap-3">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-10" />
          ))}
        </div>
      </div>
    </div>
  );
}
