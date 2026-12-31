import type { MetadataRoute } from "next";
import { SITE_URL } from "../lib/seo";
import { FREE_MODE } from "../lib/freeMode";

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  const pages: Array<{
    path: string;
    changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"];
    priority: number;
  }> = [
    { path: "/", changeFrequency: "daily", priority: 1 },
    { path: "/?tab=signals", changeFrequency: "hourly", priority: 0.9 },
    { path: "/?tab=results", changeFrequency: "daily", priority: 0.85 },
    { path: "/?tab=stream", changeFrequency: "daily", priority: 0.8 },
    { path: "/pricing", changeFrequency: "weekly", priority: 0.9 },
    { path: "/?tab=chart", changeFrequency: "daily", priority: 0.75 },
    { path: "/?tab=brokers", changeFrequency: "monthly", priority: 0.6 },
    { path: "/gold-price", changeFrequency: "hourly", priority: 0.9 },
    { path: "/guides", changeFrequency: "weekly", priority: 0.85 },
    { path: "/guides/free-gold-signals", changeFrequency: "monthly", priority: 0.8 },
    { path: "/guides/how-to-read-a-forex-signal", changeFrequency: "monthly", priority: 0.8 },
    { path: "/guides/xauusd-trading-sessions", changeFrequency: "monthly", priority: 0.75 },
    { path: "/guides/risk-management-for-signal-traders", changeFrequency: "monthly", priority: 0.75 },
    { path: "/?tab=help", changeFrequency: "monthly", priority: 0.6 },
    { path: "/legal/disclaimer", changeFrequency: "yearly", priority: 0.3 },
    { path: "/legal/terms", changeFrequency: "yearly", priority: 0.3 },
    { path: "/legal/privacy", changeFrequency: "yearly", priority: 0.3 },
    { path: "/legal/refund-policy", changeFrequency: "yearly", priority: 0.3 },
  ];
  return pages.filter((p) => !FREE_MODE || (p.path !== "/pricing" && p.path !== "/legal/refund-policy")).map((p) => ({
    url: `${SITE_URL}${p.path === "/" ? "" : p.path}`,
    lastModified: now,
    changeFrequency: p.changeFrequency,
    priority: p.priority,
  }));
}
