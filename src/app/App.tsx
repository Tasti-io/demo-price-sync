import { Footer, Hero, TopBar } from "../ui/Frame";
import { delay } from "../ui/motion";
import { HowItWorks } from "./HowItWorks";
import { Tool } from "./Tool";

const SOURCE = "https://github.com/Tasti-io/demo-price-sync";

export function App() {
  return (
    <>
      <a
        href="#tool"
        className="sr-only z-50 rounded-lg bg-surface px-3 py-2 focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to the price sync
      </a>
      <TopBar name="Price sync" source={SOURCE} />
      <main id="top">
        <Hero
          kicker="Price sync · a working demo"
          title={
            <>
              One price change, <span className="text-accent-text">seen</span> on every channel.
            </>
          }
          lead="A price lives in five places: the till, the website and three delivery apps, each with its own markup. Change it once as a rule, approve it, send it everywhere, and then look again, because the app that says yes is not always the app that changed."
        >
          <ul
            className="fade-up mx-auto mt-8 flex max-w-[640px] flex-wrap justify-center gap-x-6 gap-y-2 text-[13.5px] text-muted"
            style={delay(160)}
          >
            <li>
              <span className="num font-semibold text-fg">19</span> items
            </li>
            <li>
              <span className="num font-semibold text-fg">5</span> channels
            </li>
            <li>
              <span className="num font-semibold text-fg">1</span> rule
            </li>
            <li>Channels simulated · Harbour &amp; Co is fictional</li>
          </ul>
        </Hero>
        <section
          id="tool"
          aria-label="The price sync"
          className="relative z-[1] mx-auto max-w-[1180px] scroll-mt-20 px-3 sm:px-5"
        >
          <div className="card-float fade-up p-4 sm:p-7" style={delay(200)}>
            <Tool />
          </div>
        </section>
        <HowItWorks />
      </main>
      <Footer source={SOURCE}>
        Every figure here is arithmetic on its invented menu, recipes and volumes, and the page says which.
      </Footer>
    </>
  );
}
