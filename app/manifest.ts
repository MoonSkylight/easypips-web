import type { MetadataRoute } from "next";
import { SITE_DESCRIPTION, SITE_NAME } from "../lib/seo";

/* Installable web app (PWA) for Windows Chrome/Edge — installs to the
   desktop/taskbar/Start menu and opens in its own standalone window.
   Icons are exact-size WebP served by app/icons/[icon]/route.ts
   (192 + 512 "any", 512 maskable with the logo in the safe zone).
   Shortcuts appear on the Windows taskbar/Start right-click menu. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: SITE_NAME,
    short_name: "EasyPips",
    description: SITE_DESCRIPTION,
    lang: "en",
    dir: "ltr",
    start_url: "/?source=pwa",
    scope: "/",
    display: "standalone",
    display_override: ["window-controls-overlay", "standalone", "minimal-ui"],
    orientation: "any",
    background_color: "#050505",
    theme_color: "#000000",
    categories: ["finance", "productivity", "utilities"],
    prefer_related_applications: false,
    icons: [
      {
        src: "/icons/icon-192.webp",
        sizes: "192x192",
        type: "image/webp",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.webp",
        sizes: "512x512",
        type: "image/webp",
        purpose: "any",
      },
      {
        src: "/icons/icon-maskable-512.webp",
        sizes: "512x512",
        type: "image/webp",
        purpose: "maskable",
      },
      {
        src: "/easypips-bull-logo.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
    ],
    shortcuts: [
      {
        name: "Live Signals",
        short_name: "Signals",
        description: "Open live gold and forex signals",
        url: "/?tab=signals",
        icons: [{ src: "/icons/icon-192.webp", sizes: "192x192", type: "image/webp" }],
      },
      {
        name: "Chart",
        short_name: "Chart",
        description: "Open the premium chart with indicators",
        url: "/?tab=chart",
        icons: [{ src: "/icons/icon-192.webp", sizes: "192x192", type: "image/webp" }],
      },
      {
        name: "Results",
        short_name: "Results",
        description: "Open the honest results ledger",
        url: "/?tab=results",
        icons: [{ src: "/icons/icon-192.webp", sizes: "192x192", type: "image/webp" }],
      },
    ],
  };
}
