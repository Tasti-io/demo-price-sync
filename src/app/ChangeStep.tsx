/**
 * Step 3. Say the change once; see exactly what it does everywhere before anyone
 * approves it.
 *
 * The person proposing writes a rule ("+$1 on bowls", "plates to 30% food cost").
 * The server turns it into concrete prices per channel, applying Harbour's app rule
 * and its rounding, and says in advance which of them will be refused. Nothing is
 * sent anywhere from this step.
 */
import { useEffect, useId, useState } from "react";
import { CHANNEL_ORDER } from "../core/catalog";
import { formatSigned } from "../core/money";
import type { ActionType, Preview } from "../core/rule";
import { changeId, pendingChange, propose } from "../core/session";
import { CATEGORIES } from "../harbour/menu";
import { Button } from "../ui/Button";
import { Stat } from "../ui/Card";
import { SendIcon } from "../ui/icons";
import { Skeleton } from "../ui/Skeleton";
import { fetchPreview } from "./api";
import { Empty, Footnote, Notice, Panel, StatRow, StepIntro } from "./bits";
import { DiffTable } from "./DiffTable";
import { capitalize, plural } from "./labels";
import { go } from "./route";
import { sessionStore, useSession } from "./session-store";

/** The rule as the form holds it. `value` is what the person typed: dollars, percent or food cost %. */
interface Form {
  category: string;
  type: ActionType;
  value: string;
  fixDrift: boolean;
}

const PRESETS: { label: string; form: Form }[] = [
  {
    label: "Brunch +50c and fix every app",
    form: { category: "Brunch", type: "add-cents", value: "0.5", fixDrift: true },
  },
  { label: "+$1 on all bowls", form: { category: "Bowls", type: "add-cents", value: "1", fixDrift: false } },
  { label: "+4% on pizza", form: { category: "Pizza", type: "add-pct", value: "4", fixDrift: false } },
  {
    label: "Plates to 30% food cost",
    form: { category: "Plates", type: "target-food-pct", value: "30", fixDrift: true },
  },
  { label: "Only fix the drift", form: { category: "", type: "add-cents", value: "1", fixDrift: true } },
];

const DEFAULT_VALUE: Record<ActionType, string> = { "add-cents": "1", "add-pct": "4", "target-food-pct": "30" };

/** The form as the rule the server checks. Dollars become integer cents here and nowhere else on the page. */
export function toRule(f: Form) {
  const raw = Number(f.value);
  const value = f.type === "add-cents" ? Math.round(raw * 100) : raw;
  return f.category
    ? { scope: { category: f.category }, action: { type: f.type, value }, fixDrift: f.fixDrift }
    : { scope: {}, action: null, fixDrift: f.fixDrift };
}

const same = (a: Form, b: Form) =>
  a.category === b.category && a.fixDrift === b.fixDrift && (!a.category || (a.type === b.type && a.value === b.value));

export function ChangeStep({ fix }: { fix: boolean }) {
  const session = useSession();
  const [form, setForm] = useState<Form>(() => {
    const preset = fix ? PRESETS[PRESETS.length - 1] : PRESETS[0];
    return preset ? preset.form : { category: "Brunch", type: "add-cents", value: "0.5", fixDrift: true };
  });
  const [result, setResult] = useState<{ preview: Preview | null; error: string | null; loading: boolean }>({
    preview: null,
    error: null,
    loading: true,
  });
  const ids = { cat: useId(), type: useId(), val: useId(), fix: useId() };
  const key = JSON.stringify(toRule(form));
  const historyKey = `${session.history.length}:${session.confirmed.join(",")}`;

  // biome-ignore lint/correctness/useExhaustiveDependencies: the rule and the session are captured by their keys
  useEffect(() => {
    const ctl = new AbortController();
    setResult((r) => ({ ...r, loading: true }));
    const t = window.setTimeout(() => {
      fetchPreview(sessionStore.get(), JSON.parse(key), ctl.signal)
        .then((preview) => setResult({ preview, error: null, loading: false }))
        .catch((e: unknown) => {
          if (!ctl.signal.aborted)
            setResult({ preview: null, error: e instanceof Error ? e.message : "could not preview", loading: false });
        });
    }, 220);
    return () => {
      ctl.abort();
      window.clearTimeout(t);
    };
  }, [key, historyKey]);

  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }));
  const waiting = pendingChange(session);
  const p = result.preview;
  const total = p ? CHANNEL_ORDER.reduce((a, c) => a + p.counts[c], 0) : 0;
  const channels = p ? CHANNEL_ORDER.filter((c) => p.counts[c]).length : 0;

  const send = () => {
    if (!p) return;
    sessionStore.set((s) => propose(s, p, changeId(Date.now(), Math.random()), new Date().toISOString()));
    go("approve");
  };

  return (
    <>
      <StepIntro title="Make a change">
        Write the change the way you would say it. The preview shows every price it moves on every channel, what each
        sale leaves afterwards, and what it is worth a week if volume holds. Nothing leaves this step until someone
        approves it.
      </StepIntro>

      <div className="flex flex-col gap-6">
        <Panel title="The change" aside="proposed by the ops manager">
          <div className="flex flex-col gap-5 p-5 sm:p-6">
            <fieldset className="m-0 flex min-w-0 flex-wrap gap-2 border-0 p-0">
              <legend className="sr-only">Examples</legend>
              {PRESETS.map((pr) => (
                <button
                  key={pr.label}
                  type="button"
                  aria-pressed={same(form, pr.form)}
                  className="preset"
                  onClick={() => setForm(pr.form)}
                >
                  {pr.label}
                </button>
              ))}
            </fieldset>
            <div className="grid gap-4 sm:grid-cols-3">
              <label className="field" htmlFor={ids.cat}>
                <span>Which items</span>
                <select id={ids.cat} value={form.category} onChange={(e) => set({ category: e.target.value })}>
                  <option value="">None, only fix the drift</option>
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field" htmlFor={ids.type}>
                <span>How</span>
                <select
                  id={ids.type}
                  value={form.type}
                  disabled={!form.category}
                  onChange={(e) => {
                    const type = e.target.value as ActionType;
                    set({ type, value: DEFAULT_VALUE[type] });
                  }}
                >
                  <option value="add-cents">Add dollars to the till price</option>
                  <option value="add-pct">Add a percentage</option>
                  <option value="target-food-pct">Price to a food cost target</option>
                </select>
              </label>
              <label className="field" htmlFor={ids.val}>
                <span>
                  {form.type === "add-cents"
                    ? "Dollars, e.g. 1 or -0.50"
                    : form.type === "add-pct"
                      ? "Percent, e.g. 4"
                      : "Food cost %, e.g. 30"}
                </span>
                <input
                  id={ids.val}
                  type="number"
                  inputMode="decimal"
                  className="num"
                  step={form.type === "add-cents" ? 0.25 : 1}
                  value={form.value}
                  disabled={!form.category}
                  onChange={(e) => set({ value: e.target.value })}
                />
              </label>
            </div>
            <label
              className="flex cursor-pointer items-start gap-3 text-[14px] leading-[1.55] text-muted"
              htmlFor={ids.fix}
            >
              <input
                id={ids.fix}
                type="checkbox"
                className="mt-1 size-4 accent-[var(--accent)]"
                checked={form.fixDrift}
                onChange={(e) => set({ fixDrift: e.target.checked })}
              />
              <span>
                Also bring every app and website price that breaks the rule back in line, including items outside this
                change.
              </span>
            </label>
          </div>
        </Panel>

        {result.error ? (
          <Notice tone="warn" role="status">
            {capitalize(result.error)}.
          </Notice>
        ) : !p ? (
          <PreviewSkeleton />
        ) : !total ? (
          <Panel title="What it does">
            <Empty>That changes nothing anywhere. Every price it touches is already there.</Empty>
          </Panel>
        ) : (
          <div
            className={`flex flex-col gap-6 transition-opacity ${result.loading ? "opacity-60" : ""}`}
            data-testid="preview"
          >
            <StatRow>
              <Stat label="Prices moving" value={total} note={`on ${plural(channels, "channel")}`} />
              <Stat
                label="A week"
                value={
                  <span className={p.weeklyCents >= 0 ? "text-ok" : "text-crit"}>{formatSigned(p.weeklyCents)}</span>
                }
                note="before tax, if volume holds"
              />
              <Stat label="A month" value={formatSigned(p.monthlyCents)} note="52 weeks over 12" />
              <Stat
                label="Said in advance"
                value={<span className={p.warnings.length ? "text-warn" : ""}>{p.warnings.length}</span>}
                note={p.warnings.length ? "warnings, before anything is sent" : "nothing expected to fail"}
              />
            </StatRow>
            <Panel
              title={`${capitalize(p.summary)}.`}
              aside={`${plural(total, "price")} on ${plural(channels, "channel")}`}
            >
              <div className="flex flex-col gap-3 p-5 sm:p-6">
                <p className="text-[14px] leading-[1.6] text-muted">
                  If the same serves sell each week, that is{" "}
                  <b className={`num ${p.weeklyCents >= 0 ? "text-ok" : "text-crit"}`}>
                    {formatSigned(p.weeklyCents)} a week
                  </b>{" "}
                  before tax, <span className="num">{formatSigned(p.monthlyCents)}</span> a month. That is arithmetic on
                  the stated volumes, not a forecast: a price change moves volume too.
                </p>
                {p.warnings.map((w) => (
                  <Notice key={`${w.channel}:${w.itemId}`}>{w.text}</Notice>
                ))}
              </div>
              <div className="border-t border-line">
                <DiffTable rows={p.rows} />
              </div>
              <div className="flex flex-col gap-3 border-t border-line p-5 sm:flex-row sm:items-center sm:px-6">
                <Button variant="primary" size="lg" onClick={send} disabled={result.loading}>
                  <SendIcon size={17} /> Send for approval
                </Button>
                <span className="text-[13.5px] text-muted">
                  {waiting ? (
                    <>
                      A change is already waiting: <b className="font-semibold text-fg">{waiting.summary}</b>. Sending
                      this one replaces it.
                    </>
                  ) : (
                    "The owner sees exactly this table before anything is sent to a channel."
                  )}
                </span>
              </div>
            </Panel>
            <Footnote>
              <b>How the prices are set.</b> The till moves in quarters and a computed price is never rounded down. Each
              app follows the new till price by Harbour&apos;s rule, 15% above and up to .49 or .99. The website follows
              the till.
            </Footnote>
          </div>
        )}
      </div>
    </>
  );
}

function PreviewSkeleton() {
  return (
    <div className="card flex flex-col gap-4 p-6" role="status" aria-busy="true" aria-label="Working out the change">
      <Skeleton className="h-5 w-72" />
      <Skeleton className="h-4 w-full max-w-[520px]" />
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="grid grid-cols-6 gap-4">
          <Skeleton className="col-span-2 h-8 sm:col-span-1" />
          {[0, 1, 2, 3, 4].map((j) => (
            <Skeleton key={j} className="hidden h-8 sm:block" />
          ))}
        </div>
      ))}
    </div>
  );
}
