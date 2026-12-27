import type { Metadata } from "next";
import type { ReactNode } from "react";
import { pageMetadata } from "../../lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Coin Pricing — Pay Per Signal, No Subscription",
  description: "EasyPips coin packs from $7.50. Standard gold and forex signals unlock for 1 coin ($1.50), Premium for 2 coins. No monthly subscription.",
  path: "/pricing",
});

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
