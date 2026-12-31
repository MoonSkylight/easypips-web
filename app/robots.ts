import type { MetadataRoute } from "next";
import { SITE_URL } from "../lib/seo";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/live-signals", "/pricing", "/help-center", "/legal/", "/guides", "/guides/"],
      disallow: [
        "/admin/",
        "/account/",
        "/billing/",
        "/checkout/",
        "/client/",
        "/dashboard/",
        "/history/",
        "/onboarding/",
        "/premium/",
        "/reports/",
        "/settings/",
        "/strategies/",
        "/api/",
        "/live-overlay",
        "/live-overlay/",
      ],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
