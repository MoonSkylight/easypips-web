import type { Metadata } from "next";
import type { ReactNode } from "react";
import { pageMetadata } from "../../../lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Risk Disclaimer",
  description: "EasyPips risk disclaimer. Trading gold and forex carries substantial risk; signals are educational analysis, not financial advice.",
  path: "/legal/disclaimer",
});

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
