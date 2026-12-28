"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";

/**
 * Back + Home navigation in the unified home-page style.
 * For standalone pages that render outside EasyPipsShell, so users
 * are never trapped without a way back.
 */
export default function PageTopNav({ className = "" }: { className?: string }) {
  const router = useRouter();

  function goBack() {
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
    } else {
      router.push("/");
    }
  }

  return (
    <nav
      aria-label="Page navigation"
      className={`flex flex-wrap items-center gap-2 ${className}`}
    >
      <button type="button" onClick={goBack} className="ep-btn-ghost text-sm">
        <span aria-hidden>←</span> Back
      </button>
      <Link href="/" className="ep-btn-gold text-sm" aria-label="EasyPips home">
        <span aria-hidden>⌂</span> Home
      </Link>
    </nav>
  );
}
