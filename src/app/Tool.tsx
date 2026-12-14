/**
 * The working tool: a five-step flow with a stepper, each step linkable by hash.
 * The steps share one session (this browser's pushes, names and changes) and one
 * snapshot of the channels the server rebuilt from it.
 */
import { pendingChange } from "../core/session";
import { CheckIcon } from "../ui/icons";
import { ApproveStep } from "./ApproveStep";
import { ChangeStep } from "./ChangeStep";
import { LogStep } from "./LogStep";
import { MarginsStep } from "./MarginsStep";
import { MenuStep } from "./MenuStep";
import { href, type Route, STEPS, type StepId, useRoute } from "./route";
import { sessionStore, useSession } from "./session-store";

export function Tool() {
  const route = useRoute();
  return (
    <div data-step={route.step}>
      <Stepper current={route.step} />
      <div key={route.step} className="fade-up mt-8" id="step">
        <Step route={route} />
      </div>
      <ToolFooter />
    </div>
  );
}

function Step({ route }: { route: Route }) {
  switch (route.step) {
    case "menu":
      return <MenuStep />;
    case "margins":
      return <MarginsStep />;
    case "change":
      return <ChangeStep fix={route.params.get("fix") === "1"} />;
    case "approve":
      return <ApproveStep id={route.params.get("id")} />;
    case "log":
      return <LogStep />;
  }
}

function Stepper({ current }: { current: StepId }) {
  const session = useSession();
  const waiting = pendingChange(session) !== null;
  const at = STEPS.findIndex((s) => s.id === current);
  const here = STEPS[at];
  return (
    <nav aria-label="Steps">
      <ol className="stepper grid grid-cols-5 gap-1">
        {STEPS.map((s, i) => {
          const isHere = s.id === current;
          return (
            <li key={s.id} className="stepper-item" data-state={isHere ? "here" : i < at ? "past" : "next"}>
              <a
                href={href(s.id)}
                aria-current={isHere ? "step" : undefined}
                className="group flex flex-col items-center gap-2 rounded-xl px-1 py-1.5 text-center sm:flex-row sm:gap-2.5 sm:px-2 sm:text-left"
              >
                <span className="stepper-num num relative grid size-8 shrink-0 place-items-center rounded-full text-[13px] font-semibold">
                  {i < at ? <CheckIcon size={15} /> : s.n}
                  {s.id === "approve" && waiting ? (
                    <span
                      className="absolute -top-1 -right-1 grid size-4 place-items-center rounded-full bg-accent text-[10px] font-bold text-accent-ink"
                      title="A change is waiting for approval"
                    >
                      1<span className="sr-only"> change waiting</span>
                    </span>
                  ) : null}
                </span>
                <span
                  className={`hidden text-[13.5px] font-semibold leading-tight sm:inline ${isHere ? "text-fg" : "text-muted group-hover:text-fg"}`}
                >
                  {s.label}
                </span>
                <span className="sr-only sm:hidden">{s.label}</span>
              </a>
            </li>
          );
        })}
      </ol>
      {here ? (
        <p className="mt-3 text-center text-[13px] font-semibold text-muted sm:hidden" aria-hidden="true">
          Step {here.n} of 5 · <span className="text-fg">{here.label}</span>
        </p>
      ) : null}
    </nav>
  );
}

function ToolFooter() {
  const session = useSession();
  const pushes = session.history.length;
  return (
    <div className="mt-10 flex flex-col gap-3 border-t border-line pt-5 text-[13px] text-muted sm:flex-row sm:items-center sm:justify-between">
      <p className="max-w-[72ch]">
        The five channels are simulated, rebuilt for you alone from what this browser has sent
        {pushes ? ` (${pushes} push${pushes === 1 ? "" : "es"} so far)` : ""}. Harbour &amp; Co is fictional. Nothing is
        kept on a server.
      </p>
      <button
        type="button"
        className="w-fit shrink-0 rounded-lg px-2 py-1 font-semibold text-accent-text hover:underline"
        title="Forget every change made in this browser"
        onClick={() => {
          if (!window.confirm("Put every channel back to how Harbour & Co started, and forget the log?")) return;
          sessionStore.reset();
          window.location.hash = href("menu");
        }}
      >
        Reset the demo
      </button>
    </div>
  );
}
