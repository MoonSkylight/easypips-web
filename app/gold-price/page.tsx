import type { Metadata } from "next";
import Link from "next/link";
import { pageMetadata, SITE_NAME, SITE_URL } from "../../lib/seo";
import GoldPriceLive from "./GoldPriceLive";

export const metadata: Metadata = pageMetadata({
  title: "Live Gold Price Today — XAU/USD Spot Price in USD & AUD | FXDADY",
  description:
    "The live gold price (XAU/USD) updated every few seconds, with prices per gram and per kilogram, the AUD price, today's range, and free gold signals with entry, stop loss and take profit from FXDADY.",
  path: "/gold-price",
});

const FAQS = [
  {
    q: "What is the gold price right now?",
    a: "The big number at the top of this page is the live XAU/USD spot price — the price of one troy ounce of gold in US dollars — streamed from FXDADY's market feed and refreshed every few seconds. If the feed is interrupted the page says so honestly instead of showing a stale or invented price.",
  },
  {
    q: "What does XAU/USD mean?",
    a: "XAU is the currency code for one troy ounce of gold, and XAU/USD is its price quoted in US dollars. Almost every gold trading signal, chart and broker price you see is this pair, which is why FXDADY's gold signals are all built on XAU/USD.",
  },
  {
    q: "How much is gold per gram?",
    a: "Divide the ounce price by 31.1035 (the grams in a troy ounce). This page does that maths for you from the same live price, and also shows the per-kilogram price and the price converted into Australian dollars at the live AUD/USD rate.",
  },
  {
    q: "When does the gold market open and close?",
    a: "Gold trades almost around the clock from Monday morning Sydney time to Saturday morning, with a short daily break. The busiest, most liquid hours are the London session and the London–New York overlap; our XAUUSD trading sessions guide explains when spreads are usually tightest and when FXDADY's scanners are active.",
  },
  {
    q: "Does FXDADY publish signals at this price?",
    a: "Yes. Every FXDADY gold signal is published with its entry, stop loss and three take-profit levels against the same live price you see here, and the outcome is written into the public results ledger — wins and losses. Signals are free, with no sign-up.",
  },
];

export default function GoldPricePage() {
  const url = `${SITE_URL}/gold-price`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        name: "Live Gold Price Today — XAU/USD",
        description:
          "Live XAU/USD spot gold price in USD and AUD, per gram and per kilogram, with today's range.",
        url,
        isPartOf: { "@id": `${SITE_URL}/#website` },
        about: { "@type": "Thing", name: "Gold price (XAU/USD)" },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
          { "@type": "ListItem", position: 2, name: "Live Gold Price", item: url },
        ],
      },
      {
        "@type": "FAQPage",
        mainEntity: FAQS.map((f) => ({
          "@type": "Question",
          name: f.q,
          acceptedAnswer: { "@type": "Answer", text: f.a },
        })),
      },
    ],
  };

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <nav aria-label="Breadcrumb" className="text-sm text-neutral-500">
        <Link className="hover:text-amber-700" href="/">
          Home
        </Link>
        {" / "}
        <span className="text-neutral-700">Live Gold Price</span>
      </nav>

      <h1 className="mt-3 text-3xl font-extrabold leading-tight tracking-tight text-neutral-900 sm:text-4xl">
        Live gold price today (XAU/USD)
      </h1>
      <p className="mt-3 text-base leading-7 text-neutral-700">
        This is the same live gold price the FXDADY scanners trade against — one troy ounce of
        gold in US dollars, updated every few seconds while the market is open. No delayed
        quotes dressed up as live, and no invented numbers: if the feed pauses, this page tells
        you instead of guessing.
      </p>

      <GoldPriceLive />

      <section className="mt-10">
        <h2 className="text-xl font-bold text-neutral-900">How to read the gold price</h2>
        <p className="mt-3 text-base leading-7 text-neutral-700">
          Gold is quoted as XAU/USD: the price of one troy ounce in US dollars. Your broker
          shows two prices — the bid (what you can sell at) and the ask (what you can buy at) —
          and the gap between them is the spread, which is your first trading cost. Spreads on
          gold are usually tightest during the London session and the London–New York overlap,
          and widest around the daily break and major US news releases.
        </p>
        <p className="mt-3 text-base leading-7 text-neutral-700">
          Because gold is priced in US dollars, a stronger dollar often pushes gold down and a
          weaker dollar lifts it — which is why a live dollar move can change the gold price even
          when nothing about gold itself has changed. The per-gram, per-kilogram and Australian
          dollar figures above are simple conversions of the same live ounce price, so they move
          together.
        </p>
      </section>

      <section className="mt-10">
        <h2 className="text-xl font-bold text-neutral-900">Trading gold at this price</h2>
        <p className="mt-3 text-base leading-7 text-neutral-700">
          A price on its own is not a trade. Every FXDADY gold signal turns the live price into a
          complete plan — entry, stop loss, and three take-profit levels — and the result is
          recorded in the public ledger whether it wins or loses. Three automated strategies scan
          gold: a momentum strategy, a smart-money structure strategy, and a 5-minute gold
          scalping strategy, alongside a human desk that posts manual calls. You can watch the
          price move on the premium chart, read how a signal card works in the guides, and check
          every past result before you ever risk a dollar.
        </p>
      </section>

      <section className="mt-10 rounded-2xl border border-amber-200 bg-amber-50 p-5">
        <h2 className="text-lg font-bold text-neutral-900">See the signals at this price, free</h2>
        <p className="mt-2 text-sm leading-6 text-neutral-700">
          FXDADY publishes free gold and forex signals with entry, stop loss and take profit on
          every card — no sign-up, no login, and the full results ledger is public, losses
          included.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Link
            className="rounded-full bg-amber-500 px-5 py-2.5 text-sm font-bold text-neutral-900"
            href="/?tab=signals"
          >
            See free live signals
          </Link>
          <Link
            className="rounded-full border border-amber-300 bg-white px-5 py-2.5 text-sm font-bold text-neutral-900"
            href="/?tab=chart"
          >
            Open the live gold chart
          </Link>
          <Link
            className="rounded-full border border-amber-300 bg-white px-5 py-2.5 text-sm font-bold text-neutral-900"
            href="/?tab=results"
          >
            Public results ledger
          </Link>
        </div>
      </section>

      <section className="mt-10">
        <h2 className="text-xl font-bold text-neutral-900">Frequently asked questions</h2>
        {FAQS.map((f) => (
          <div key={f.q} className="mt-4">
            <h3 className="font-semibold text-neutral-900">{f.q}</h3>
            <p className="mt-1 text-base leading-7 text-neutral-700">{f.a}</p>
          </div>
        ))}
      </section>

      <section className="mt-10">
        <h2 className="text-xl font-bold text-neutral-900">Keep learning</h2>
        <ul className="mt-3 space-y-2">
          <li>
            <Link className="font-semibold text-amber-700 underline" href="/guides/xauusd-trading-sessions">
              XAUUSD trading sessions — when gold actually moves
            </Link>
          </li>
          <li>
            <Link className="font-semibold text-amber-700 underline" href="/guides/free-gold-signals">
              Free gold signals — how FXDADY publishes them
            </Link>
          </li>
          <li>
            <Link className="font-semibold text-amber-700 underline" href="/guides/how-to-read-a-forex-signal">
              How to read a signal: entry, stop loss and take profit
            </Link>
          </li>
          <li>
            <Link className="font-semibold text-amber-700 underline" href="/guides">
              All FXDADY guides
            </Link>
          </li>
        </ul>
      </section>

      <p className="mt-10 text-xs leading-5 text-neutral-500">
        Prices on this page are live market data for education only and are not financial advice.
        Gold trading carries a high risk of loss; never trade money you cannot afford to lose.
        Past performance does not guarantee future results. {SITE_NAME} publishes its full
        results ledger, including losses, on the results page.
      </p>
    </main>
  );
}
