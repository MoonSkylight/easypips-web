import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getGuide, GUIDES } from "../../../lib/guides";
import { pageMetadata, SITE_NAME, SITE_URL } from "../../../lib/seo";

export function generateStaticParams() {
  return GUIDES.map((g) => ({ slug: g.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const guide = getGuide(slug);
  if (!guide) return {};
  return pageMetadata({ title: guide.title, description: guide.description, path: `/guides/${guide.slug}` });
}

export default async function GuidePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const guide = getGuide(slug);
  if (!guide) notFound();
  const url = `${SITE_URL}/guides/${guide.slug}`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Article",
        headline: guide.title,
        description: guide.description,
        url,
        dateModified: guide.updated,
        author: { "@type": "Organization", name: SITE_NAME, url: SITE_URL },
        publisher: { "@id": `${SITE_URL}/#organization` },
        mainEntityOfPage: url,
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
          { "@type": "ListItem", position: 2, name: "Guides", item: `${SITE_URL}/guides` },
          { "@type": "ListItem", position: 3, name: guide.title, item: url },
        ],
      },
      {
        "@type": "FAQPage",
        mainEntity: guide.faqs.map((f) => ({
          "@type": "Question",
          name: f.q,
          acceptedAnswer: { "@type": "Answer", text: f.a },
        })),
      },
    ],
  };
  const others = GUIDES.filter((g) => g.slug !== guide.slug);
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <nav aria-label="Breadcrumb" className="text-sm text-neutral-500">
        <Link className="hover:text-amber-700" href="/">Home</Link>
        {" / "}
        <Link className="hover:text-amber-700" href="/guides">Guides</Link>
      </nav>
      <h1 className="mt-3 text-3xl font-extrabold leading-tight tracking-tight text-neutral-900 sm:text-4xl">
        {guide.title}
      </h1>
      <p className="mt-3 text-sm text-neutral-500">Updated {guide.updated} · FXDADY</p>
      <p className="mt-5 text-base leading-7 text-neutral-700">{guide.intro}</p>
      {guide.sections.map((s) => (
        <section key={s.heading} className="mt-8">
          <h2 className="text-xl font-bold text-neutral-900">{s.heading}</h2>
          {s.body.map((p, i) => (
            <p key={i} className="mt-3 text-base leading-7 text-neutral-700">{p}</p>
          ))}
        </section>
      ))}
      <section className="mt-10 rounded-2xl border border-amber-200 bg-amber-50 p-5">
        <h2 className="text-lg font-bold text-neutral-900">See it live, free</h2>
        <p className="mt-2 text-sm leading-6 text-neutral-700">
          FXDADY publishes free gold and forex signals with entry, stop loss and take profit on every card —
          no sign-up, no login, and the full results ledger is public, losses included.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Link className="rounded-full bg-amber-500 px-5 py-2.5 text-sm font-bold text-neutral-900" href="/?tab=signals">
            See free live signals
          </Link>
          <Link className="rounded-full border border-amber-300 bg-white px-5 py-2.5 text-sm font-bold text-neutral-900" href="/?tab=results">
            Public results ledger
          </Link>
        </div>
      </section>
      <section className="mt-10">
        <h2 className="text-xl font-bold text-neutral-900">Frequently asked questions</h2>
        {guide.faqs.map((f) => (
          <div key={f.q} className="mt-4">
            <h3 className="font-semibold text-neutral-900">{f.q}</h3>
            <p className="mt-1 text-base leading-7 text-neutral-700">{f.a}</p>
          </div>
        ))}
      </section>
      <section className="mt-10">
        <h2 className="text-xl font-bold text-neutral-900">More guides</h2>
        <ul className="mt-3 space-y-2">
          {others.map((g) => (
            <li key={g.slug}>
              <Link className="font-semibold text-amber-700 underline" href={`/guides/${g.slug}`}>{g.title}</Link>
            </li>
          ))}
        </ul>
      </section>
      <p className="mt-10 text-xs leading-5 text-neutral-500">
        Educational analysis only, not financial advice. Trading gold and forex involves substantial risk of loss.
      </p>
    </main>
  );
}
