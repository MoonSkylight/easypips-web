# FXDADY SEO plan (from 31 Dec 2026)

Owner: Muse (SEO manager, per Mahtaab). Site: https://www.fxdady.com

## Audit findings (31 Dec 2026, live)
- Good: canonical www, HTTPS, apex 308, title/description, Organization/WebSite/SoftwareApplication/FAQ schema, robots + sitemap, static home, self-hosted font, security headers, honest ledger (E-E-A-T asset), YouTube sameAs.
- Gaps fixed in this PR: OG/Twitter image was SVG (Facebook/X/LinkedIn do not render SVG cards) → generated 1200x630 PNG; no indexable content pages beyond SPA tabs (?tab= URLs share home canonical) → /guides hub + 4 guides with Article/FAQ/Breadcrumb schema; sitemap missing chart/brokers tabs and guides; /live-overlay indexable → disallowed; no Search Console/Bing verification hooks → env-driven verification meta.
- Still open: analytics not installed (no traffic data — Vercel Analytics or GA4 choice pending); easypips-web.vercel.app serves duplicate 200 (canonical points to www, acceptable; ideally redirect); support@fxdady.com mailbox; social profiles beyond YouTube for sameAs; backlinks (none yet — new domain).

## Keyword targets (honest, no win-rate claims)
- Primary: free gold signals, XAUUSD signals, free forex signals, gold trading signals.
- Supporting: how to read a forex signal, gold trading sessions, risk management signal trading, entry stop loss take profit.
- Brand: FXDADY, fxdady.com.
- Never target/claim: guaranteed profit, 90% accuracy, best signals — policy + trust risk.

## Ongoing cadence
- Weekly: 1 guide or guide refresh (search intent first), internal links from guides to signals/results, check sitemap/index coverage once Search Console is verified, YouTube video title/description keyword alignment + link to matching guide.
- Monthly: ledger/results content update (real R, wins+losses), Core Web Vitals check, broken-link/404 sweep, competitor SERP check for primary terms, refresh titles/meta on pages with impressions but low CTR.
- Quarterly: digital PR/backlink outreach (trading directories, guest posts — no paid link schemes), schema review, content pruning.

## Needs Mahtaab (one-time)
1. Google Search Console + Bing Webmaster verification (Muse prepares; verification codes go in Vercel env NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION / NEXT_PUBLIC_BING_SITE_VERIFICATION, then submit sitemap.xml).
2. Analytics choice: Vercel Analytics (free, no cookie banner) or GA4.
3. Social links (Facebook/TikTok/Instagram/Snapchat) for sameAs + distribution.
