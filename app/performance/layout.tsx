import type { Metadata } from "next";
import type { ReactNode } from "react";
import { pageMetadata } from "../../lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Signal Performance & Public Results",
  description: "EasyPips signal performance and public results ledger, wins and losses included. Past performance does not guarantee future results.",
  path: "/performance",
});

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
