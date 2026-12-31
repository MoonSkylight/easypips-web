import type { Metadata } from "next";
import Link from "next/link";
import { GUIDES } from "../../lib/guides";
import { pageMetadata, SITE_URL } from "../../lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Gold & Forex Trading Guides — Signals, Sessions and Risk",
  description:
    "Free FXDADY guides: how free gold (XAUUSD) signals work, how to read entry/stop loss/take profit and R, gold trading sessions, and risk management for signal traders.",
  path: "/guides",
});

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "CollectionPage",
  name: "FXDADY Gold & Forex Trading Guides",
  url: `${SITE_URL}/guides`,
  hasPart: GUIDES.map((g) => ({
    "@type": "Article",
    headline: g.title,
    url: `${SITE_URL}/guides/${g.slug}`,
  })),
};

export default function GuidesPage() {
  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <p className="text-sm font-semibold uppercase tracking-wide text-amber-700">FXDADY Guides</p>
      <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-neutral-900 sm:text-4xl">
        Gold &amp; forex trading guides
      </h1>
      <p className="mt-4 max-w-3xl text-base leading-7 text-neutral-700">
        Plain-English guides to reading signals, understanding when gold moves, and managing risk.
        FXDADY signals are free with no sign-up — start with the{" "}
        <Link className="font-semibold text-amber-700 underline" href="/?tab=signals">
          live signals
        </Link>{" "}
        and check the{" "}
        <Link className="font-semibold text-amber-700 underline" href="/?tab=results">
          public results ledger
        </Link>
        , losses included.
      </p>
      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        {GUIDES.map((g) => (
          <article key={g.slug} className="rounded-2xl border border-amber-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-bold leading-snug text-neutral-900">
              <Link className="hover:text-amber-700" href={`/guides/${g.slug}`}>
                {g.title}
              </Link>
            </h2>
            <p className="mt-2 text-sm leading-6 text-neutral-600">{g.description}</p>
            <Link className="mt-3 inline-block text-sm font-semibold text-amber-700" href={`/guides/${g.slug}`}>
              Read guide →
            </Link>
          </article>
        ))}
      </div>
      <p className="mt-10 text-xs leading-5 text-neutral-500">
        Educational analysis only, not financial advice. Trading gold and forex involves substantial risk of loss.
      </p>
    </main>
  );
}
