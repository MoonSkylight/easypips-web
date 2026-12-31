import type { Metadata, Viewport } from "next";
import "./globals.css";
import { OG_CARD, OG_IMAGE, SITE_DESCRIPTION, SITE_NAME, SITE_URL, YOUTUBE_URL } from "../lib/seo";
import { FREE_MODE } from "../lib/freeMode";
import { InstallAppBanner } from "./components/pwa/InstallApp";
import Helpline from "./components/helpline/Helpline";
import { Inter } from "next/font/google";
const inter = Inter({ subsets: ["latin"], display: "swap", variable: "--font-inter" });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: FREE_MODE ? "FXDADY — Free Gold (XAUUSD) & Forex Signals, No Sign-Up" : "FXDADY — Gold (XAUUSD) & Forex Signals, Pay Per Signal",
    template: "%s | FXDADY",
  },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "FXDADY", statusBarStyle: "default" },
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/icons/icon-192.webp", sizes: "192x192", type: "image/webp" },
      { url: "/icons/icon-512.webp", sizes: "512x512", type: "image/webp" },
    ],
    apple: [{ url: "/icons/icon-192.webp", sizes: "192x192", type: "image/webp" }],
  },
  keywords: [
    "gold signals",
    "XAUUSD signals",
    "forex signals",
    FREE_MODE ? "free forex signals" : "pay per signal",
    "gold trading signals",
    "forex trading signals",
    "AI trading signals",
    "signal entry stop loss take profit",
  ],
  authors: [{ name: SITE_NAME }],
  creator: SITE_NAME,
  publisher: SITE_NAME,
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    title: FREE_MODE ? "FXDADY — Free Gold (XAUUSD) & Forex Signals, No Sign-Up" : "FXDADY — Gold (XAUUSD) & Forex Signals, Pay Per Signal",
    description: SITE_DESCRIPTION,
    url: "/",
    images: [{ url: OG_CARD, width: 1200, height: 630, alt: "FXDADY — Free Gold (XAUUSD) & Forex Signals, No Sign-Up" }],
  },
  twitter: {
    card: "summary_large_image",
    title: FREE_MODE ? "FXDADY — Free Gold (XAUUSD) & Forex Signals, No Sign-Up" : "FXDADY — Gold (XAUUSD) & Forex Signals, Pay Per Signal",
    description: SITE_DESCRIPTION,
    images: [OG_CARD],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, "max-image-preview": "large" },
  },
  category: "finance",
  verification: {
    google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION,
    other: process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION
      ? { "msvalidate.01": process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION }
      : {},
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#FFFDF6",
  colorScheme: "light",
};

const structuredData = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${SITE_URL}/#organization`,
      name: SITE_NAME,
      url: SITE_URL,
      logo: `${SITE_URL}${OG_IMAGE}`,
      sameAs: [YOUTUBE_URL],
    },
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      name: SITE_NAME,
      url: SITE_URL,
      publisher: { "@id": `${SITE_URL}/#organization` },
      inLanguage: "en",
    },
    {
      "@type": "SoftwareApplication",
      "@id": `${SITE_URL}/#app`,
      name: SITE_NAME,
      url: SITE_URL,
      applicationCategory: "FinanceApplication",
      operatingSystem: "Web",
      description: SITE_DESCRIPTION,
      offers: FREE_MODE
        ? [{ "@type": "Offer", name: "Free signals — fully unlocked, no sign-up", price: "0", priceCurrency: "USD", url: `${SITE_URL}/live-signals` }]
        : [
            { "@type": "Offer", name: "Starter — 5 coins", price: "7.50", priceCurrency: "USD", url: `${SITE_URL}/pricing` },
            { "@type": "Offer", name: "Trader — 10 coins", price: "15.00", priceCurrency: "USD", url: `${SITE_URL}/pricing` },
            { "@type": "Offer", name: "Pro — 25 coins", price: "35.00", priceCurrency: "USD", url: `${SITE_URL}/pricing` },
            { "@type": "Offer", name: "Elite — 60 coins", price: "75.00", priceCurrency: "USD", url: `${SITE_URL}/pricing` },
          ],
    },
  ],
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={inter.variable}>
      <body>
        <link rel="preconnect" href="https://easypips-api.onrender.com" crossOrigin="anonymous" />
        <link rel="dns-prefetch" href="https://easypips-api.onrender.com" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
        />
        {children}
        <InstallAppBanner />
        <Helpline />
      </body>
    </html>
  );
}
