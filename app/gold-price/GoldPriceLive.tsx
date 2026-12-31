"use client";

import { useEffect, useRef, useState } from "react";

const API = process.env.NEXT_PUBLIC_API_URL || "https://easypips-api.onrender.com";
const TROY_OUNCE_GRAMS = 31.1034768;

type LiveState = {
  price: number | null;
  audUsd: number | null;
  updatedAt: number | null;
  range: { low: number; high: number } | null;
  error: boolean;
};

function fmt(v: number | null, digits = 2): string {
  if (v === null || !Number.isFinite(v)) return "—";
  return v.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export default function GoldPriceLive() {
  const [state, setState] = useState<LiveState>({
    price: null,
    audUsd: null,
    updatedAt: null,
    range: null,
    error: false,
  });
  const rangeLoaded = useRef(false);

  useEffect(() => {
    let cancelled = false;

    async function loadPrices() {
      try {
        const res = await fetch(`${API}/live-prices`, { cache: "no-store" });
        if (!res.ok) throw new Error("live-prices failed");
        const data = (await res.json()) as Record<string, string | number | null>;
        const price = data["XAU/USD"] != null ? Number(data["XAU/USD"]) : null;
        const audUsd = data["AUD/USD"] != null ? Number(data["AUD/USD"]) : null;
        if (!cancelled) {
          setState((prev) => ({
            ...prev,
            price: price !== null && Number.isFinite(price) ? price : prev.price,
            audUsd: audUsd !== null && Number.isFinite(audUsd) ? audUsd : prev.audUsd,
            updatedAt: Date.now(),
            error: price === null,
          }));
        }
      } catch {
        if (!cancelled) setState((prev) => ({ ...prev, error: prev.price === null }));
      }
    }

    async function loadRange() {
      if (rangeLoaded.current) return;
      rangeLoaded.current = true;
      try {
        const res = await fetch(
          `${API}/candles?symbol=${encodeURIComponent("XAU/USD")}&interval=15m&period=1d`,
          { cache: "no-store" }
        );
        if (!res.ok) return;
        const data = await res.json();
        const candles: Array<{ low: number; high: number }> = data?.candles || [];
        if (candles.length && !cancelled) {
          setState((prev) => ({
            ...prev,
            range: {
              low: Math.min(...candles.map((c) => c.low)),
              high: Math.max(...candles.map((c) => c.high)),
            },
          }));
        }
      } catch {
        // Range is optional context; the live spot price above is the point.
      }
    }

    loadPrices();
    loadRange();
    const id = setInterval(loadPrices, 5000);
    const rangeId = setInterval(() => {
      rangeLoaded.current = false;
      loadRange();
    }, 300000);
    return () => {
      cancelled = true;
      clearInterval(id);
      clearInterval(rangeId);
    };
  }, []);

  const { price, audUsd, updatedAt, range, error } = state;
  const audPrice = price !== null && audUsd ? price / audUsd : null;
  const perGram = price !== null ? price / TROY_OUNCE_GRAMS : null;
  const perKilo = price !== null ? (price / TROY_OUNCE_GRAMS) * 1000 : null;

  return (
    <section
      aria-label="Live gold price"
      className="mt-6 rounded-3xl border border-amber-200 bg-gradient-to-b from-amber-50 to-white p-6 shadow-sm"
    >
      <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-amber-700">
        <span className="inline-block h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
        Gold · XAU/USD · Live
      </div>
      {price !== null ? (
        <>
          <p className="mt-3 text-5xl font-black tracking-tight text-neutral-900">
            ${fmt(price)}
            <span className="ml-2 align-middle text-base font-semibold text-neutral-500">
              USD per troy ounce
            </span>
          </p>
          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-amber-100 bg-white p-4">
              <p className="text-xs font-bold uppercase tracking-wide text-neutral-500">In Australian dollars</p>
              <p className="mt-1 text-xl font-extrabold text-neutral-900">A${fmt(audPrice)}</p>
              <p className="text-xs text-neutral-500">Converted at the live AUD/USD rate</p>
            </div>
            <div className="rounded-2xl border border-amber-100 bg-white p-4">
              <p className="text-xs font-bold uppercase tracking-wide text-neutral-500">Per gram</p>
              <p className="mt-1 text-xl font-extrabold text-neutral-900">${fmt(perGram)}</p>
              <p className="text-xs text-neutral-500">USD · 1 troy ounce = 31.1035 g</p>
            </div>
            <div className="rounded-2xl border border-amber-100 bg-white p-4">
              <p className="text-xs font-bold uppercase tracking-wide text-neutral-500">Per kilogram</p>
              <p className="mt-1 text-xl font-extrabold text-neutral-900">${fmt(perKilo, 0)}</p>
              <p className="text-xs text-neutral-500">USD, from the same live price</p>
            </div>
            <div className="rounded-2xl border border-amber-100 bg-white p-4">
              <p className="text-xs font-bold uppercase tracking-wide text-neutral-500">Today&apos;s range</p>
              <p className="mt-1 text-xl font-extrabold text-neutral-900">
                {range ? `$${fmt(range.low)} – $${fmt(range.high)}` : "—"}
              </p>
              <p className="text-xs text-neutral-500">COMEX futures candles, updated through the day</p>
            </div>
          </div>
          <p className="mt-4 text-xs text-neutral-500">
            Spot price from FXDADY&apos;s live market feed, refreshed every few seconds
            {updatedAt
              ? ` · last updated ${new Date(updatedAt).toLocaleTimeString("en-AU", { hour12: false })}`
              : ""}
            . Prices move constantly and can differ slightly between brokers.
          </p>
        </>
      ) : (
        <p className="mt-3 text-base font-semibold text-neutral-700">
          {error
            ? "Live price is reconnecting — retrying automatically. You can also watch the price on the live chart."
            : "Loading the live gold price…"}
        </p>
      )}
    </section>
  );
}
