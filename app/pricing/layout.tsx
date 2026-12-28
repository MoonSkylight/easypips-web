import type { Metadata } from "next";
import type { ReactNode } from "react";
import { pageMetadata } from "../../lib/seo";
import { FREE_MODE } from "../../lib/freeMode";

export const metadata: Metadata = pageMetadata({
  title: FREE_MODE ? "Free Signals — No Sign-Up" : "Coin Pricing — Pay Per Signal, No Subscription",
  description: FREE_MODE ? "EasyPips signals are free and fully unlocked for now. No sign-up, login or card. Paid options may come later and will be announced clearly." : "EasyPips coin packs from $7.50. Standard gold and forex signals unlock for 1 coin ($1.50), Premium for 2 coins. No monthly subscription.",
  path: "/pricing",
});

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
