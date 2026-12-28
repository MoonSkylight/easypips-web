import type { Metadata } from "next";
import type { ReactNode } from "react";
import { pageMetadata } from "../../lib/seo";
import { FREE_MODE } from "../../lib/freeMode";

export const metadata: Metadata = pageMetadata({
  title: "Live Gold & Forex Signals",
  description: FREE_MODE ? "Free live EasyPips gold (XAUUSD) and forex signals with entry, stop loss and take profit. Fully unlocked, no sign-up." : "Live EasyPips gold (XAUUSD) and forex signals with entry, stop loss and take profit. Unlock only the signals you choose with coins.",
  path: "/live-signals",
});

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
