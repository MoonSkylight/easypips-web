import type { Metadata } from "next";
import type { ReactNode } from "react";
import { pageMetadata } from "../../lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Live Stream — Gold Trading Desk on YouTube, Facebook, TikTok, Instagram & Snapchat",
  description:
    "Watch the EasyPips gold (XAUUSD) and forex desk live across YouTube, Facebook, TikTok, Instagram and Snapchat, with live gold price, daily brief and latest signals beside the stream. Educational analysis only.",
  path: "/live-stream",
});

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
