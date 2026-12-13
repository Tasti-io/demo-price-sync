/**
 * Step 1. Every item, every channel, against Harbour's own rule.
 *
 * The page a group never has: one grid with the till, the website and three apps
 * side by side, and every cell that breaks the rule marked. Then the names on the
 * apps nobody has confirmed are the same item, because a price change sent to an
 * unconfirmed name is a price change that will not land.
 */
import { CHANNEL_ORDER } from "../core/catalog";
import { nameKey } from "../core/channels";
import { formatCents } from "../core/money";
import type { Drift } from "../core/pricing";
import { confirmName } from "../core/session";
import type { MatrixCell, Snapshot } from "../core/snapshot";
import type { ChannelId } from "../core/types";
import { Button, ButtonLink } from "../ui/Button";
import { Stat } from "../ui/Card";
import { Chip, Dot, type Tone } from "../ui/Chip";
import { ArrowRight, CheckIcon } from "../ui/icons";
import { Count, Money } from "../ui/Money";
import { Skeleton } from "../ui/Skeleton";
import { Footnote, Notice, Panel, StatRow, StepIntro } from "./bits";
import { LABEL, SHORT } from "./labels";
import { href } from "./route";
import { sessionStore } from "./session-store";
import { useSnapshot } from "./use-snapshot";

export function MenuStep() {
  const { data, error } = useSnapshot();
  return (
    <>
      <StepIntro title="One menu, five places">
        Harbour &amp; Co sells the same nineteen items at the till, on its website and on three delivery apps. The rule
        is simple: apps sit 15% above the till, rounded up to .49 or .99. This is every price on every channel, checked
        against that rule.
      </StepIntro>
      {error ? (
        <Notice tone="crit">Something went wrong: {error}. Reload the page, or reset the demo below.</Notice>
      ) : null}
      {data ? <MenuBody s={data} /> : <MenuSkeleton />}
    </>
  );
}

function MenuBody({ s }: { s: Snapshot }) {
  const t = s.totals;
  const priced = s.drift.filter((d) => d.kind !== "unconfirmed-name");
  const names = s.drift.filter((d): d is Extract<Drift, { kind: "unconfirmed-name" }> => d.kind === "unconfirmed-name");
  const offRule = priced.some((d) => d.kind === "under-policy" || d.kind === "over-policy");

  return (
    <div className="flex flex-col gap-6" data-testid="menu">
      <StatRow>
        <Stat label="Prices listed" value={<Count value={t.listings} />} note={`${t.items} items, 5 channels`} />
        <Stat
          label="Off the rule"
          value={<span className={t.offPolicy ? "text-crit" : ""}>{t.offPolicy}</span>}
          note={`${t.notListed} more not listed at all`}
        />
        <Stat
          label="Short on the apps"
          value={<Money cents={t.underWeeklyCents} count className={t.underWeeklyCents ? "text-crit" : ""} />}
          note="a week, if volume holds"
        />
        <Stat
          label="Names to confirm"
          value={<span className={t.unconfirmed ? "text-warn" : ""}>{t.unconfirmed}</span>}
          note="changes to them will be refused"
        />
      </StatRow>

      <div className="grid gap-6 lg:grid-cols-[1.25fr_1fr]">
        <Panel
          title="Where a channel breaks the rule"
          aside={
            offRule ? (
              <ButtonLink href={href("change", { fix: "1" })} variant="primary" size="sm">
                Fix these in one change <ArrowRight size={15} />
              </ButtonLink>
            ) : null
          }
          testId="drift"
        >
          {priced.length ? (
            <ul className="divide-y divide-line">
              {priced.map((d) => (
                <li key={`${d.kind}:${d.channel}:${d.itemId}`} className="flex items-start gap-3 px-5 py-3.5 sm:px-6">
                  <span className="mt-[7px]">
                    <Dot tone={driftTone(d)} />
                  </span>
                  <span className="min-w-0 flex-1 text-[14px] leading-[1.55] text-muted">
                    <DriftLine d={d} />
                  </span>
                  <span className="hidden sm:block">
                    <Chip tone={driftTone(d)}>{KIND[d.kind]}</Chip>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="p-5">
              <Notice tone="ok">Every price on every channel follows the rule.</Notice>
            </div>
          )}
        </Panel>

        <Panel title="Names waiting for a person" aside="matched once, never guessed" testId="names">
          <p className="px-5 pt-4 text-[13.5px] leading-[1.6] text-muted sm:px-6">
            Apps rename things. On a real account a model proposes which app listing is which item, once, at setup, and
            a person confirms each proposal. After that the match is a lookup, so it cannot drift between runs. Here the
            proposals are prepared.
          </p>
          {names.length ? (
            <ul className="mt-3 divide-y divide-line border-t border-line">
              {names.map((d) => (
                <li key={`${d.channel}:${d.itemId}`} className="flex flex-col gap-3 px-5 py-3.5 sm:px-6">
                  <span className="text-[14px] leading-[1.55] text-muted">
                    <b className="font-semibold text-fg">{SHORT[d.channel]}</b> lists &ldquo;{d.shownAs}&rdquo;. Nobody
                    has confirmed it is {d.name}.
                  </span>
                  <Button
                    size="sm"
                    className="w-fit"
                    onClick={() => sessionStore.set((x) => confirmName(x, nameKey(d.channel, d.itemId)))}
                  >
                    <CheckIcon size={15} /> Yes, that is {d.name}
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="p-5">
              <Notice tone="ok">Every name on every channel is confirmed.</Notice>
            </div>
          )}
        </Panel>
      </div>

      <ChannelMatrix s={s} />

      <Footnote>
        <b>About these numbers.</b> Harbour &amp; Co is a fictional group and these are its invented prices, the same
        business as in the other Tasti demos. &ldquo;If volume holds&rdquo; means the serves a week stated in its menu
        data, split by channel; it is arithmetic on that assumption, not a measurement of anyone.
      </Footnote>
    </div>
  );
}

const KIND: Record<Drift["kind"], string> = {
  "under-policy": "Under the rule",
  "over-policy": "Over the rule",
  "not-listed": "Missing",
  "unconfirmed-name": "Name not confirmed",
};

const driftTone = (d: Drift): Tone => (d.kind === "under-policy" ? "crit" : "warn");

function DriftLine({ d }: { d: Drift }) {
  if (d.kind === "not-listed") {
    return (
      <>
        <b className="font-semibold text-fg">{d.name}</b> is sold in the room and on the other apps, but not listed on{" "}
        <b className="font-semibold text-fg">{SHORT[d.channel]}</b>.
      </>
    );
  }
  if (d.kind === "unconfirmed-name") {
    return (
      <>
        <b className="font-semibold text-fg">{SHORT[d.channel]}</b> lists &ldquo;{d.shownAs}&rdquo;.
      </>
    );
  }
  return (
    <>
      <b className="font-semibold text-fg">{SHORT[d.channel]}</b> shows {d.shownAs} at{" "}
      <b className="num font-semibold text-fg">{formatCents(d.haveCents)}</b>; the rule says{" "}
      <span className="num">{formatCents(d.wantCents)}</span>
      {d.weeklyCents ? (
        <>
          , <span className="num text-crit">{formatCents(d.weeklyCents)}</span>{" "}
          <span className="text-crit">a week short</span> if volume holds
        </>
      ) : null}
      .
    </>
  );
}

/** Items down, channels across. Mono prices; a dot where a cell breaks the rule or carries an unconfirmed name. */
function ChannelMatrix({ s }: { s: Snapshot }) {
  return (
    <Panel
      title="Every price, every channel"
      aside={
        <span className="flex flex-wrap gap-x-4 gap-y-1">
          <Legend tone="crit" text="under the rule" />
          <Legend tone="warn" text="over the rule" />
          <Legend ring text="name not confirmed" />
        </span>
      }
      testId="matrix"
    >
      <table className="stack-sm w-full border-collapse text-[14px]">
        <caption className="sr-only">Every menu item&apos;s price on each of the five channels</caption>
        <thead>
          <tr className="text-left text-[11.5px] font-semibold uppercase tracking-[0.08em] text-muted">
            <th scope="col" className="px-5 py-3 font-semibold sm:px-6">
              Item
            </th>
            {CHANNEL_ORDER.map((c) => (
              <th key={c} scope="col" className="px-3 py-3 text-right font-semibold last:pr-6">
                {SHORT[c]}
              </th>
            ))}
          </tr>
        </thead>
        {s.categories.map((cat) => (
          <tbody key={cat} className="border-t border-line">
            <tr className="matrix-cat">
              <th
                colSpan={6}
                scope="colgroup"
                className="bg-surface-2/60 px-5 py-2 text-left text-[11.5px] font-semibold uppercase tracking-[0.1em] text-muted sm:px-6"
              >
                {cat}
              </th>
            </tr>
            {s.matrix
              .filter((m) => m.category === cat)
              .map((m) => (
                <tr key={m.itemId} className="border-t border-line/70 align-top" data-item={m.itemId}>
                  <td className="px-5 py-2.5 font-medium sm:px-6">{m.name}</td>
                  {CHANNEL_ORDER.map((c) => (
                    <MatrixTd key={c} channel={c} cell={m.cells[c]} />
                  ))}
                </tr>
              ))}
          </tbody>
        ))}
      </table>
    </Panel>
  );
}

function MatrixTd({ channel, cell }: { channel: ChannelId; cell: MatrixCell | null }) {
  if (!cell) {
    return (
      <td data-label={SHORT[channel]} className="px-3 py-2.5 text-right text-[12.5px] text-muted last:pr-6">
        not listed
      </td>
    );
  }
  const off = cell.cents !== cell.wantCents;
  const tone: Tone = cell.cents < cell.wantCents ? "crit" : "warn";
  const unconfirmed = cell.mapping !== "confirmed";
  const label = [
    `${LABEL[channel]}: ${formatCents(cell.cents)}`,
    off ? `the rule says ${formatCents(cell.wantCents)}` : null,
    unconfirmed ? `listed as "${cell.name}", not confirmed` : null,
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <td
      data-label={SHORT[channel]}
      data-off={off || undefined}
      title={label}
      className="px-3 py-2.5 text-right last:pr-6"
    >
      <span className="inline-flex flex-col items-end">
        <span className="inline-flex items-center gap-2">
          {unconfirmed ? <span className="ring-dot" aria-hidden="true" /> : null}
          {off ? <Dot tone={tone} /> : null}
          <span className={`num ${off ? (tone === "crit" ? "text-crit" : "text-warn") : ""}`}>
            {formatCents(cell.cents)}
          </span>
        </span>
        {off ? <span className="num text-[11.5px] text-muted">rule {formatCents(cell.wantCents)}</span> : null}
        {unconfirmed ? <span className="text-[11.5px] text-warn">as &ldquo;{cell.name}&rdquo;</span> : null}
        <span className="sr-only">{label}</span>
      </span>
    </td>
  );
}

function Legend({ tone, ring, text }: { tone?: Tone; ring?: boolean; text: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[12.5px]">
      {ring ? <span className="ring-dot" aria-hidden="true" /> : <Dot tone={tone ?? "neutral"} />}
      {text}
    </span>
  );
}

function MenuSkeleton() {
  return (
    <div className="flex flex-col gap-6" role="status" aria-busy="true" aria-label="Loading the channels">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="card flex flex-col gap-2 p-5">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-7 w-20" />
            <Skeleton className="h-3 w-32" />
          </div>
        ))}
      </div>
      <div className="card p-5">
        <Skeleton className="h-4 w-56" />
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
          <div key={i} className="mt-4 grid grid-cols-6 gap-4">
            <Skeleton className="col-span-2 h-4 sm:col-span-1" />
            {[0, 1, 2, 3, 4].map((j) => (
              <Skeleton key={j} className="hidden h-4 sm:block" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
