import type { Metadata } from "next";
import { FREE_MODE } from "./freeMode";

export const SITE_URL = "https://easypips-web.vercel.app";
export const SITE_NAME = "EasyPips AI";
export const SITE_DESCRIPTION = FREE_MODE
  ? "Free gold (XAUUSD) and forex signals with entry, stop loss and take profit on every signal. Fully unlocked, no sign-up or login. Educational analysis only; trading involves risk."
  : "Gold (XAUUSD) and forex signals with entry, stop loss and take profit on every signal. Pay per signal with coins — 1 coin = $1.50, no subscription. Educational analysis only; trading involves risk.";
export const OG_IMAGE = "/easypips-bull-logo.svg";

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
      images: [{ url: OG_IMAGE, alt: "EasyPips AI gold bull logo" }],
    },
    twitter: {
      card: "summary_large_image",
      title: titleText,
      description,
      images: [OG_IMAGE],
    },
  };
}
