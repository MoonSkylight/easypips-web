import type { Metadata } from "next";
import type { ReactNode } from "react";
import { pageMetadata } from "../../lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Public Results & Signal Performance",
  description: "EasyPips signal performance and public results ledger, wins and losses included. Past performance does not guarantee future results.",
  path: "/?tab=results",
});

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
