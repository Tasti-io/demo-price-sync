/**
 * "How it works": the loop as a numbered diagram, the one rule, the guards, and the
 * plain-words account of what is real on this page and what is not.
 */
import { Card } from "../ui/Card";
import { Dot } from "../ui/Chip";
import { delay, vars } from "../ui/motion";

const STEPS = [
  {
    title: "See",
    who: "code",
    text: "Every price on every channel against Harbour's own rule, with drift and unconfirmed names marked.",
    file: "src/core/pricing.ts",
  },
  {
    title: "Preview",
    who: "code",
    text: "A rule in, concrete prices per channel out, with the refusals said in advance. Nothing is changed.",
    file: "src/core/rule.ts",
  },
  {
    title: "Approve",
    who: "person",
    text: "The owner approves exactly the table the proposer saw. Nothing is sent before that.",
    file: "src/core/session.ts",
  },
  {
    title: "Publish",
    who: "channel",
    text: "Each channel is sent its part and says what it did. That answer is recorded, not believed.",
    file: "api/publish.ts",
  },
  {
    title: "Verify",
    who: "code",
    text: "A separate read of every channel, every intended price compared with what it now shows.",
    file: "api/verify.ts",
  },
  {
    title: "Log",
    who: "code",
    text: "Every change, every attempt and the time each channel was seen. Roll back from here; the rollback is checked too.",
    file: "src/app/LogStep.tsx",
  },
] as const;

const GUARDS = [
  [
    "No database.",
    "The browser keeps its own pushes and sends them back; the server rebuilds every channel from them.",
  ],
  [
    "A history is checked whole.",
    "Unknown channels or items, prices outside $1 to $100 or not whole cents: refused, never half-applied.",
  ],
  ["Every rule is bounded.", "Up to $5 either way, -20% to +30%, a food cost target from 15% to 45%."],
  [
    "Small bodies only.",
    "POST only, 64 KB, at most 80 pushes of 60 prices. A bad body is a 400 with a reason, not a crash.",
  ],
  ["Nothing is shared.", "One visitor's changes are invisible to every other visitor. Reset puts everything back."],
] as const;

const SOURCE = "https://github.com/Tasti-io/demo-price-sync/blob/main/";

const WHO: Record<(typeof STEPS)[number]["who"], string> = {
  code: "bg-accent-soft text-accent-text",
  person: "bg-fg text-bg",
  channel: "bg-surface-2 text-fg shadow-[0_0_0_1px_var(--line)]",
};

export function HowItWorks() {
  return (
    <section id="how" className="mx-auto max-w-[1180px] scroll-mt-20 px-5 pt-28" aria-labelledby="how-title">
      <p className="kicker">How it works</p>
      <h2 id="how-title" className="display mt-4 max-w-[18ch] text-[clamp(32px,4.6vw,54px)]">
        Saying is not doing. A change is done when it is seen.
      </h2>
      <p className="lead mt-5 max-w-[62ch] text-[17px] leading-[1.6]">
        A price lives in five places: the till, the website, and three delivery apps, each with its own markup. Changing
        it means the same edit five times, in five admin screens, and hoping all five took. The usual result is a menu
        that slowly drifts: an app still selling at last spring&apos;s price, an item that never got the markup, a name
        on one app nobody can match to anything. Each one is small. Nobody sees them add up, because nobody looks at all
        five at once.
      </p>

      <ol className="pipeline mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-6" style={vars({ "--gap": "16px" })}>
        {STEPS.map((s, i) => (
          <li key={s.title} className="pipe-step card fade-up flex flex-col p-5" style={delay(i * 60)}>
            <span className="flex items-center justify-between">
              <span
                className={`num grid size-[38px] place-items-center rounded-full text-[14px] font-semibold ${WHO[s.who]}`}
              >
                {i + 1}
              </span>
              <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">{s.who}</span>
            </span>
            <h3 className="mt-4 text-[19px] font-bold">{s.title}</h3>
            <p className="mt-1.5 text-[13.5px] leading-[1.55] text-muted">{s.text}</p>
            <a
              href={`${SOURCE}${s.file}`}
              className="num mt-auto pt-4 text-[11px] break-all text-accent-text hover:underline"
            >
              {s.file}
            </a>
          </li>
        ))}
      </ol>

      <div className="mt-6 grid gap-4 lg:grid-cols-[1fr_1.2fr]">
        <Card className="relative overflow-hidden p-7">
          <p className="kicker">The one rule</p>
          <p className="display mt-4 text-[clamp(28px,3.4vw,40px)]">
            A change is not reported as done <span className="text-accent-text">until it has been seen.</span>
          </p>
          <p className="mt-4 text-[14.5px] leading-[1.6] text-muted">
            Each channel has two faces, kept apart on purpose: what it says when it is sent a change, and what it shows
            when it is read again afterwards. Only the second counts. In this demo Uber Eats says yes and leaves three
            plates at their old price, and Skip refuses a name nobody confirmed. A tool that trusts the first answer
            reports a clean run on both.
          </p>
        </Card>
        <Card className="p-7">
          <p className="kicker">Guards</p>
          <ul className="mt-4 space-y-3">
            {GUARDS.map(([title, text]) => (
              <li key={title} className="flex gap-3 text-[14.5px] leading-[1.55]">
                <span className="mt-[7px]">
                  <Dot tone="accent" />
                </span>
                <span className="text-muted">
                  <b className="font-semibold text-fg">{title}</b> {text}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <div className="mt-16 grid gap-x-12 gap-y-10 md:grid-cols-2">
        <article>
          <h3 className="text-[22px] font-bold">Why the fixes are human-sized</h3>
          <p className="mt-3 text-[15px] leading-[1.65] text-muted">
            Re-sending one item at a time is a button. A name nobody has confirmed is confirmed by a person, once, and
            from then on it is a lookup; the tool never guesses which listing is which, because a guessed match changes
            the price of the wrong thing.
          </p>
        </article>
        <article>
          <h3 className="text-[22px] font-bold">Where a model works, and where it does not</h3>
          <p className="mt-3 text-[15px] leading-[1.65] text-muted">
            Nowhere in this demo. Every price, every margin and every check is arithmetic and exact comparison. On a
            real account a model has one narrow job at setup: proposing which app listing is which menu item, for a
            person to confirm. It never sets a price and never decides whether a change landed.
          </p>
        </article>
        <article>
          <h3 className="text-[22px] font-bold">What is real here, and what is not</h3>
          <p className="mt-3 text-[15px] leading-[1.65] text-muted">
            Harbour &amp; Co is fictional, the same business as in the other Tasti demos: the cheese on the invoice
            reader&apos;s sample invoice is the cheese in these pizzas. Prices, recipes, volumes and commission rates
            are invented. The app names are real; their behaviour here is simulated, rebuilt for you alone from what
            your browser has sent. On a real account the till is the POS&apos;s own API and the apps are reached
            directly or through the ordering middleware a group already runs. The rule, the preview, the approval, the
            second look and the log stay the same.
          </p>
        </article>
        <article>
          <h3 className="text-[22px] font-bold">Where to start</h3>
          <p className="mt-3 text-[15px] leading-[1.65] text-muted">
            With one question: when you last raised prices, how long did it take before every app showed the new ones,
            and how do you know? If the answer is a guess, that is usually a twenty minute conversation. Write to{" "}
            <a
              className="font-medium text-accent-text hover:underline"
              href="mailto:yuriy@tasti.io?subject=Price%20sync"
            >
              yuriy@tasti.io
            </a>
            . Built in Vancouver by Yuriy Romanyuk, who ran restaurant operations before building software for them,
            which is why the button that matters most here is not &ldquo;send&rdquo; but the second look after it.{" "}
            <a className="font-medium text-accent-text hover:underline" href="https://desk.tasti.io">
              Tasti Desk
            </a>{" "}
            is the product these demos come from.
          </p>
        </article>
      </div>
    </section>
  );
}
