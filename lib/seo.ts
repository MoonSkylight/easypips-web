import type { Metadata } from "next";
import { FREE_MODE } from "./freeMode";

export const SITE_URL = "https://www.fxdady.com";
export const SITE_NAME = "FXDADY";
export const SITE_DESCRIPTION = FREE_MODE
  ? "Free gold (XAUUSD) and forex signals with entry, stop loss and take profit on every signal. Fully unlocked, no sign-up or login. Educational analysis only; trading involves risk."
  : "Gold (XAUUSD) and forex signals with entry, stop loss and take profit on every signal. Pay per signal with coins — 1 coin = $1.50, no subscription. Educational analysis only; trading involves risk.";
export const OG_IMAGE = "/fxdady-logo.svg";
export const OG_CARD = "/opengraph-image";
export const YOUTUBE_HANDLE = "@fxdadyofficial";
export const YOUTUBE_URL = "https://www.youtube.com/@fxdadyofficial";
export const YOUTUBE_INTRO_VIDEO_ID = "RA1q8HjHNzY";
export const YOUTUBE_INTRO_URL = `https://www.youtube.com/watch?v=${YOUTUBE_INTRO_VIDEO_ID}`;
export const YOUTUBE_INTRO2_VIDEO_ID = "uGhLfFNGqWs";
export const YOUTUBE_INTRO2_URL = `https://www.youtube.com/watch?v=${YOUTUBE_INTRO2_VIDEO_ID}`;

export function pageMetadata({
  title,
  description,
  path,
}: {
  title: string | { absolute: string };
  description: string;
  path: string;
}): Metadata {
  const titleText = typeof title === "string" ? title : title.absolute;
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      title: titleText,
      description,
      url: path,
      images: [{ url: OG_CARD, width: 1200, height: 630, alt: "FXDADY gold FX bull-and-bear logo" }],
    },
    twitter: {
      card: "summary_large_image",
      title: titleText,
      description,
      images: [OG_CARD],
    },
  };
}
