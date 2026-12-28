import type { Metadata } from "next";
import type { ReactNode } from "react";
import { pageMetadata } from "../../lib/seo";
import { FREE_MODE } from "../../lib/freeMode";

export const metadata: Metadata = pageMetadata({
  title: "Help Center",
  description: FREE_MODE ? "EasyPips help center: free signals, live stream, risk and support. No account needed." : "EasyPips help center: coins, USDT payment, signal unlocking, risk and account support.",
  path: "/help-center",
});

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
