import type { MetadataRoute } from "next";
import { SITE_URL } from "../lib/seo";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/live-signals", "/pricing", "/performance", "/help-center", "/legal/"],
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
      ],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
