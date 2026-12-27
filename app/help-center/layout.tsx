import type { Metadata } from "next";
import type { ReactNode } from "react";
import { pageMetadata } from "../../lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Help Center",
  description: "EasyPips help center: coins, USDT payment, signal unlocking, risk and account support.",
  path: "/help-center",
});

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
