import type { Metadata } from "next";
import type { ReactNode } from "react";
import { pageMetadata } from "../../../lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Terms of Service",
  description: "EasyPips AI terms of service for coin packs and signal unlocking.",
  path: "/legal/terms",
});

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
