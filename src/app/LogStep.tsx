/**
 * Step 5. Every change, who moved it along, and what each channel showed when it was
 * checked. The record an owner needs when a regular says the price on the app was
 * different last Tuesday.
 */
import { formatSigned } from "../core/money";
import { changeChannels, lastSeen } from "../core/session";
import { ButtonLink } from "../ui/Button";
import { Card } from "../ui/Card";
import { Chip, Dot } from "../ui/Chip";
import { ArrowRight } from "../ui/icons";
import { StatusChip } from "./ApproveStep";
import { Empty, Footnote, Panel, StepIntro } from "./bits";
import { capitalize, clock, plural, SHORT, when } from "./labels";
import { href } from "./route";
import { useSession } from "./session-store";

export function LogStep() {
  const session = useSession();
  const changes = [...session.changes].reverse();
  return (
    <>
      <StepIntro title="The log">
        Every change proposed in this browser, what happened to it, and when each channel was last seen showing what it
        should. Open any of them to see the run, retry what failed, or roll it back.
      </StepIntro>
      {!changes.length ? (
        <Panel title="Nothing yet">
          <Empty>
            <span>Changes appear here from the moment they are proposed.</span>
            <ButtonLink href={href("change")} variant="primary">
              Make a change <ArrowRight size={16} />
            </ButtonLink>
          </Empty>
        </Panel>
      ) : (
        <ol className="flex flex-col gap-4" data-testid="log">
          {changes.map((c) => {
            const chs = changeChannels(c);
            const open =
              c.status === "pending" || c.status === "running" || c.status === "done" || c.status === "partly";
            return (
              <li key={c.id}>
                <Card className="overflow-hidden" data-status={c.status}>
                  <div className="flex flex-col gap-3 border-b border-line px-5 py-4 sm:flex-row sm:items-start sm:justify-between sm:px-6">
                    <div className="min-w-0">
                      <h3 className="text-[17px] font-bold tracking-[-0.02em]">{capitalize(c.summary)}</h3>
                      <p className="num mt-1 text-[12px] text-muted">
                        {c.id} · proposed {when(c.createdAt)}
                        {c.approvedAt ? ` · approved ${when(c.approvedAt)}` : ""}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <StatusChip status={c.status} />
                      {open ? (
                        <ButtonLink href={href("approve", { id: c.id })} size="sm">
                          Open
                        </ButtonLink>
                      ) : null}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-x-5 gap-y-1 px-5 pt-3 text-[13px] text-muted sm:px-6">
                    {c.weeklyCents ? (
                      <span>
                        <span className="num text-fg">{formatSigned(c.weeklyCents)}</span> a week if volume holds
                      </span>
                    ) : null}
                    {c.rollbackOf ? <span>undoes {c.rollbackOf}</span> : null}
                    {c.rolledBack ? <span>rolled back later</span> : null}
                  </div>
                  <ul className="grid gap-x-6 px-5 py-3 sm:grid-cols-2 sm:px-6 lg:grid-cols-3">
                    {chs.map((ch) => {
                      const s = lastSeen(c, ch);
                      return (
                        <li key={ch} className="flex items-center justify-between gap-3 py-1.5 text-[13.5px]">
                          <span>
                            <b className="font-semibold">{SHORT[ch]}</b>
                            <span className="text-muted">
                              , {plural(c.ops[ch]?.length ?? 0, "price")}
                              {s ? `, ${plural(s.tries, "attempt")}` : ""}
                            </span>
                          </span>
                          {s ? (
                            <Chip tone={s.ok ? "ok" : "crit"}>
                              <Dot tone={s.ok ? "ok" : "crit"} /> {s.ok ? "seen live" : "not live"}{" "}
                              <span className="num">{clock(s.at)}</span>
                            </Chip>
                          ) : (
                            <Chip>not sent</Chip>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </Card>
              </li>
            );
          })}
        </ol>
      )}
      <Footnote>
        {plural(session.history.length, "push", "pushes")} recorded in this browser. The channels you see on every step
        are rebuilt from them. Reset the demo below to start again.
      </Footnote>
    </>
  );
}
