import type { Metadata } from "next";
import type { ReactNode } from "react";
import { pageMetadata } from "../../../lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Privacy Policy",
  description: "EasyPips AI privacy policy: what data is collected and how it is used.",
  path: "/legal/privacy",
});

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
