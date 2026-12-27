import type { Metadata } from "next";
import type { ReactNode } from "react";
import { pageMetadata } from "../../../lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Refund Policy",
  description: "EasyPips AI refund policy for coin pack purchases.",
  path: "/legal/refund-policy",
});

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
