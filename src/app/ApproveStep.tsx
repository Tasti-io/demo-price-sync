/**
 * Step 4. A person approves; then each channel is sent its part and looked at again
 * afterwards, separately from what it said.
 *
 * Two things on this step are the reason the demo exists. Uber Eats answers "done"
 * and leaves three prices where they were, which only the second look catches. Skip
 * refuses an item it cannot match, which is fixed by a person confirming a name, not
 * by the tool guessing one. Both end with a check, a time, and a plain account of
 * what is and is not live.
 */
import { useState } from "react";
import { nameKey } from "../core/channels";
import { formatCents, formatSigned } from "../core/money";
import {
  type Change,
  changeChannels,
  changeId,
  confirmName,
  currentChange,
  finalChecks,
  missedOps,
  priceCount,
  pushFor,
  recordAttempt,
  rollback,
  updateChange,
  type Verdict,
  verdict,
} from "../core/session";
import type { ChannelId, PublishResult, PushMode } from "../core/types";
import { Button, ButtonLink } from "../ui/Button";
import { Stat } from "../ui/Card";
import { Chip, Dot, type Tone } from "../ui/Chip";
import { ArrowRight, CheckIcon, EyeIcon, RetryIcon, SendIcon, UndoIcon } from "../ui/icons";
import { prefersReducedMotion } from "../ui/use-count-up";
import { lookAgain, sendPush } from "./api";
import { Empty, Footnote, Notice, Panel, StatRow, StepIntro } from "./bits";
import { DiffTable } from "./DiffTable";
import { capitalize, clock, plural, SHORT, TITLE } from "./labels";
import { go, href } from "./route";
import { sessionStore, useSession } from "./session-store";

type Phase = "sending" | "answered" | "looking";
interface Active {
  channel: ChannelId;
  phase: Phase;
  said?: PublishResult;
}

const nowIso = () => new Date().toISOString();
// A real channel takes longer; the pauses are only so a person can follow it.
const pause = (ms: number) => new Promise((r) => setTimeout(r, prefersReducedMotion() ? Math.min(ms, 80) : ms));

export function ApproveStep({ id }: { id: string | null }) {
  const session = useSession();
  const change = currentChange(session, id);
  const [active, setActive] = useState<Active | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const intro = (
    <StepIntro title="Approve and send">
      The owner sees the exact change, approves it, and watches each channel get its part. After every send the channel
      is read again, independently, and each price is compared with what was meant. Nothing is reported as done until it
      has been seen.
    </StepIntro>
  );

  if (!change) {
    return (
      <>
        {intro}
        <Panel title="Nothing is waiting for approval">
          <Empty>
            <span>Changes arrive here from step 3, with the exact table the proposer saw.</span>
            <ButtonLink href={href("change")} variant="primary">
              Make a change <ArrowRight size={16} />
            </ButtonLink>
          </Empty>
        </Panel>
      </>
    );
  }

  const cid = change.id;
  const chs = changeChannels(change);

  /** Send one channel its part, record the push, pause, look again, record what was seen. */
  async function sendOne(ch: ChannelId, mode: PushMode, which: "all" | "missed") {
    const s = sessionStore.get();
    const c = s.changes.find((x) => x.id === cid);
    if (!c) return;
    const ops = which === "all" ? (c.ops[ch] ?? []) : missedOps(c, ch);
    if (!ops.length) return;
    const push = pushFor(c, ch, mode, ops, s.confirmed);
    setActive({ channel: ch, phase: "sending" });
    await pause(260);
    const said = await sendPush(s, push);
    sessionStore.set((x) => ({ ...x, history: [...x.history, push] }));
    setActive({ channel: ch, phase: "answered", said });
    await pause(420);
    setActive({ channel: ch, phase: "looking", said });
    await pause(520);
    const saw = await lookAgain(sessionStore.get());
    sessionStore.set((x) => updateChange(x, cid, (y) => recordAttempt(y, ch, { mode, said, saw }, nowIso())));
  }

  async function guarded(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "the run stopped");
    } finally {
      setActive(null);
      setBusy(false);
    }
  }

  const approve = () =>
    guarded(async () => {
      sessionStore.set((x) => updateChange(x, cid, (c) => ({ ...c, status: "running", approvedAt: nowIso() })));
      for (const ch of chs) {
        await sendOne(ch, "bulk", "all");
        await pause(160);
      }
    });

  const retry = (ch: ChannelId, mode: PushMode) => guarded(() => sendOne(ch, mode, "missed"));

  const reject = () => {
    sessionStore.set((x) => updateChange(x, cid, (c) => ({ ...c, status: "rejected" })));
    go("log");
  };

  const undo = () => {
    sessionStore.set((x) => rollback(x, cid, changeId(Date.now(), Math.random()), nowIso()));
    go("approve");
  };

  const isPending = change.status === "pending";
  const total = priceCount(change);
  const okCount = chs.filter((c) => verdict(change, c) === "live").length;

  return (
    <>
      {intro}
      <div className="flex flex-col gap-6" data-testid="approve" data-status={change.status}>
        <Panel
          title={capitalize(change.summary)}
          aside={
            <span className="num inline-flex items-center gap-2">
              {change.id}
              <StatusChip status={change.status} />
            </span>
          }
          testId="approve-card"
        >
          <div className="flex flex-col gap-4 p-5 sm:p-6">
            <StatRow>
              <Stat label="Prices" value={total} note={`on ${plural(chs.length, "channel")}`} />
              <Stat
                label="A week"
                value={formatSigned(change.weeklyCents)}
                note={change.rollbackOf ? `undoes ${change.rollbackOf}` : "if volume holds, before tax"}
              />
              <Stat
                label="Live and checked"
                value={
                  <span className={okCount === chs.length && !isPending ? "text-ok" : ""}>
                    {okCount} of {chs.length}
                  </span>
                }
                note="channels seen showing it"
              />
              <Stat
                label="Approver"
                value="Owner"
                note={change.approvedAt ? `approved ${clock(change.approvedAt)}` : "not yet"}
              />
            </StatRow>
            {change.warnings.map((w) => (
              <Notice key={`${w.channel}:${w.itemId}`}>{w.text}</Notice>
            ))}
            {change.status === "done" ? (
              <Notice tone="ok" role="status">
                <b>All {chs.length} channels checked and showing the new prices.</b> Finished{" "}
                {change.finishedAt ? clock(change.finishedAt) : ""}.
              </Notice>
            ) : change.status === "partly" ? (
              <Notice tone="warn" role="status">
                <b>
                  {okCount} of {chs.length} channels are live and checked.
                </b>{" "}
                The rest are below with what they show and what to do about it. Nothing is reported as done that has not
                been seen.
              </Notice>
            ) : null}
            {error ? <Notice tone="crit">The run stopped: {error}. Try again, or reset the demo below.</Notice> : null}
          </div>
          <div className="border-t border-line">
            <DiffTable rows={change.rows} showLeft={false} />
          </div>
          {isPending ? (
            <div className="flex flex-col gap-3 border-t border-line p-5 sm:flex-row sm:items-center sm:px-6">
              <Button variant="primary" size="lg" onClick={approve} disabled={busy}>
                <SendIcon size={17} /> Approve and send
              </Button>
              <Button size="lg" onClick={reject} disabled={busy}>
                Reject
              </Button>
              <span className="text-[13.5px] text-muted">Approving as the owner.</span>
            </div>
          ) : null}
        </Panel>

        {!isPending && change.status !== "rejected" && change.status !== "replaced" ? (
          <Panel title="Channel by channel" aside="said, then seen" testId="sweep">
            <ol className="divide-y divide-line">
              {chs.map((ch) => (
                <Lane
                  key={ch}
                  change={change}
                  channel={ch}
                  active={active?.channel === ch ? active : null}
                  busy={busy}
                  onRetry={retry}
                />
              ))}
            </ol>
            {(change.status === "done" || change.status === "partly") && !busy ? (
              <div className="flex flex-wrap gap-3 border-t border-line p-5 sm:px-6">
                {!change.rolledBack && !change.rollbackOf ? (
                  <Button onClick={undo}>
                    <UndoIcon size={16} /> Roll this back
                  </Button>
                ) : null}
                <ButtonLink href={href("margins")}>See what each sale leaves now</ButtonLink>
                <ButtonLink href={href("log")} variant="ghost">
                  Open the log <ArrowRight size={15} />
                </ButtonLink>
              </div>
            ) : null}
          </Panel>
        ) : null}

        <Footnote>
          <b>What is simulated.</b> The five channels are simulated in this demo, rebuilt for you alone from what this
          browser has sent. The Uber Eats and Skip failures are illustrations of how a menu handoff fails, not a
          description of either app&apos;s real behaviour. What is real is the order of things: approve, send, look
          again separately, and say only what was seen.
        </Footnote>
      </div>
    </>
  );
}

const STATUS: Record<Change["status"], [string, Tone]> = {
  pending: ["waiting for the owner", "accent"],
  running: ["sending", "accent"],
  done: ["live everywhere, checked", "ok"],
  partly: ["partly live", "warn"],
  rejected: ["rejected", "neutral"],
  replaced: ["replaced before approval", "neutral"],
};

export function StatusChip({ status }: { status: Change["status"] }) {
  const [label, tone] = STATUS[status];
  return (
    <Chip tone={tone}>
      <Dot tone={tone} pulse={status === "running"} /> {label}
    </Chip>
  );
}

const VERDICT: Record<Verdict, [string, Tone]> = {
  waiting: ["waiting", "neutral"],
  live: ["live, checked", "ok"],
  "silent-no-op": ["said yes, did not change", "crit"],
  refused: ["refused", "warn"],
};

const PHASES: { id: Phase | "seen"; label: string }[] = [
  { id: "sending", label: "Sent" },
  { id: "answered", label: "Answered" },
  { id: "looking", label: "Looked again" },
];

function Lane({
  change,
  channel: ch,
  active,
  busy,
  onRetry,
}: {
  change: Change;
  channel: ChannelId;
  active: Active | null;
  busy: boolean;
  onRetry: (ch: ChannelId, mode: PushMode) => void;
}) {
  const session = useSession();
  const attempts = change.runs[ch]?.attempts ?? [];
  const v = verdict(change, ch);
  const n = change.ops[ch]?.length ?? 0;
  // How far along the track this lane is: 0 nothing, 1 sent, 2 answered, 3 looked.
  const step = active ? { sending: 1, answered: 2, looking: 3 }[active.phase] : attempts.length ? 3 : 0;
  const [vLabel, vTone] = active
    ? ([active.phase === "looking" ? "looking again" : "sending", "accent"] as [string, Tone])
    : VERDICT[v];
  const missed = finalChecks(change, ch).filter((k) => !k.ok);
  const last = attempts.at(-1);
  const refusedNames = last ? last.said.refused.filter((r) => r.reason.startsWith("item not found")) : [];
  const done = v === "live";

  return (
    <li
      className="lane px-5 py-5 sm:px-6"
      data-testid={`lane-${ch}`}
      data-verdict={active ? "running" : v}
      data-active={active ? "true" : undefined}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex items-baseline gap-3">
          <span className="text-[16px] font-bold tracking-[-0.01em]">{TITLE[ch]}</span>
          <span className="text-[13px] text-muted">{plural(n, "price")}</span>
        </div>
        <Chip tone={vTone}>
          <Dot tone={vTone} pulse={Boolean(active)} /> {vLabel}
        </Chip>
      </div>

      <div className="lane-track mt-4" data-step={step} data-verdict={active ? "running" : v} aria-hidden="true">
        {PHASES.map((p, i) => (
          <div key={p.id} className="lane-node" data-on={step > i || undefined}>
            <span className="lane-pip">
              <Pip reached={step > i} last={i === 2} settled={!active} done={done} n={i + 1} />
            </span>
            <span className="lane-label">{p.label}</span>
          </div>
        ))}
      </div>

      {active?.said && active.phase !== "sending" ? (
        <p className="mt-3 text-[13.5px] text-muted">
          <b className="font-semibold text-fg">{SHORT[ch]} said:</b> <SaidText said={active.said} />
        </p>
      ) : null}

      {attempts.length ? (
        <ol className="mt-3 flex flex-col gap-1.5 text-[13.5px] leading-[1.55] text-muted">
          {attempts.map((a, i) => (
            <li key={`${a.said.at}:${i}`}>
              {i ? (
                <span className="font-semibold text-fg">
                  Attempt {i + 1}, {a.mode === "item" ? "one item at a time" : "resent"}.{" "}
                </span>
              ) : null}
              <b className="font-semibold text-fg">{SHORT[ch]} said:</b> <SaidText said={a.said} />
              <span className="num ml-1.5 text-[11.5px]">{clock(a.said.at)}</span>.{" "}
              <b className="font-semibold text-fg">We looked:</b>{" "}
              {a.saw.ok
                ? `all ${a.saw.checks.length} showing the new price`
                : `${a.saw.checks.filter((k) => k.ok).length} of ${a.saw.checks.length} showing the new price`}
              <span className="num ml-1.5 text-[11.5px]">{clock(a.saw.at)}</span>.
            </li>
          ))}
        </ol>
      ) : null}

      {!active && (v === "silent-no-op" || v === "refused") ? (
        <div
          className={`lane-callout mt-4 ${v === "silent-no-op" ? "is-crit" : "is-warn"}`}
          data-testid={`callout-${ch}`}
        >
          {v === "silent-no-op" ? (
            <p className="text-[14px] leading-[1.55]">
              <b className="font-semibold">The bulk call reported success. The second look says otherwise.</b> A tool
              that trusted the answer would have marked {SHORT[ch]} done.
            </p>
          ) : (
            <p className="text-[14px] leading-[1.55]">
              <b className="font-semibold">Refused because the name is not matched to anything on our side.</b> A person
              confirms it once; the tool never guesses, because a guessed match changes the price of the wrong thing.
            </p>
          )}
          <ul className="mt-3 flex flex-col gap-1 text-[13px]">
            {missed.map((k) => (
              <li key={k.itemId} className="flex flex-wrap gap-x-2">
                <span className="font-medium text-fg">{k.name}:</span>
                <span className="num">
                  meant {formatCents(k.wantCents)}, shows {k.showsCents == null ? "nothing" : formatCents(k.showsCents)}
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {refusedNames.map((r) => {
              const key = nameKey(ch, r.itemId);
              const name = /"([^"]+)"/.exec(r.reason)?.[1] ?? "this listing";
              const item = missed.find((k) => k.itemId === r.itemId)?.name ?? r.itemId;
              return session.confirmed.includes(key) ? (
                <Chip key={key} tone="ok">
                  <CheckIcon size={13} /> &ldquo;{name}&rdquo; confirmed as {item}
                </Chip>
              ) : (
                <Button
                  key={key}
                  size="sm"
                  onClick={() => sessionStore.set((x) => confirmName(x, key))}
                  disabled={busy}
                >
                  Confirm &ldquo;{name}&rdquo; is {item}
                </Button>
              );
            })}
            {v === "silent-no-op" ? (
              <Button size="sm" variant="primary" onClick={() => onRetry(ch, "item")} disabled={busy}>
                <RetryIcon size={15} /> Re-send these one item at a time
              </Button>
            ) : (
              <Button size="sm" variant="primary" onClick={() => onRetry(ch, "bulk")} disabled={busy}>
                <RetryIcon size={15} /> Retry {SHORT[ch]}
              </Button>
            )}
          </div>
        </div>
      ) : null}
    </li>
  );
}

/** What a node on the track shows: its number, a tick once reached, and on the last node the verdict. */
function Pip({
  reached,
  last,
  settled,
  done,
  n,
}: {
  reached: boolean;
  last: boolean;
  settled: boolean;
  done: boolean;
  n: number;
}) {
  if (!reached) return last ? <EyeIcon size={12} /> : <>{n}</>;
  if (last && settled && !done) return <>!</>;
  return <CheckIcon size={12} />;
}

function SaidText({ said }: { said: PublishResult }) {
  return said.refused.length ? (
    <span>
      accepted {said.accepted.length}, refused {said.refused.length}
    </span>
  ) : (
    <span>accepted all {said.accepted.length}</span>
  );
}
