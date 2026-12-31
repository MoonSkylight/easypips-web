"use client";

import { useEffect, useRef, useState } from "react";

const SUPPORT_EMAIL = "support@easypips.ai";

type Msg = { from: "bot" | "user"; text: string };

const FAQS: { q: string; a: string; keys: string[] }[] = [
  {
    q: "Is FXDADY free?",
    a: "Yes — right now every signal is fully unlocked and free, with no sign-up and no login. Anyone asking you to pay for FXDADY signals today is not us. If pricing ever changes, it will be announced on this site first.",
    keys: ["free", "price", "cost", "pay", "charge", "subscription", "coin", "vip"],
  },
  {
    q: "How do signals work?",
    a: "Open the Live Signals tab. Each card shows the pair, BUY or SELL, entry, stop loss, TP1 and TP2, plus a Setup Score out of 100 (setup quality, not a win probability). New signals also pop up automatically while you are on the site. One active signal per pair — duplicates are superseded honestly.",
    keys: ["signal", "entry", "tp", "sl", "stop", "buy", "sell", "how"],
  },
  {
    q: "Where are the results?",
    a: "The Results tab is the public ledger — every closed trade including losses, TP-protected trades shown separately, and superseded calls excluded from win/loss. Nothing is cherry-picked; check it before trusting any signal service, including us.",
    keys: ["result", "win", "loss", "ledger", "accuracy", "performance", "history", "proof"],
  },
  {
    q: "Install on Windows / phone?",
    a: "FXDADY installs as an app. On Windows open www.fxdady.com in Chrome or Edge and tap the install icon in the address bar (or the install banner). On phone, use your browser menu → Add to Home Screen. The Help tab has step-by-step instructions.",
    keys: ["install", "app", "windows", "phone", "download", "pc", "desktop"],
  },
  {
    q: "Is trading risky?",
    a: "Yes. Gold and forex trading carries real risk and you can lose money — signals can and do hit stop loss, and our ledger shows those losses openly. Never trade money you cannot afford to lose, use the stop loss on every trade, and treat signals as information, not financial advice.",
    keys: ["risk", "safe", "guarantee", "profit", "lose", "advice"],
  },
  {
    q: "When do new signals come?",
    a: "The engine scans around the clock across the trading sessions (Asia, London, New York), with a reserved slot for gold. A signal only publishes when a setup passes the quality gate — no setup, no signal. The Live Signals tab shows the scanner status and next scan.",
    keys: ["when", "time", "session", "london", "new york", "asia", "often", "schedule"],
  },
];

function answerFor(text: string): string {
  const t = text.toLowerCase();
  let best: (typeof FAQS)[number] | null = null;
  let bestScore = 0;
  for (const f of FAQS) {
    const score = f.keys.filter((k) => t.includes(k)).length;
    if (score > bestScore) {
      bestScore = score;
      best = f;
    }
  }
  if (best && bestScore > 0) return best.a;
  return "I can answer quick questions about the service — try one of the topics below, or send us a message with the form and we will reply by email. Note: this helpline is an instant-answer assistant, not a live agent.";
}

export default function Helpline() {
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([
    {
      from: "bot",
      text: "Hi, welcome to FXDADY. Ask about our service — free signals, results, installing the app, or risk. Instant answers below; for anything else, message us and we reply by email.",
    },
  ]);
  const [input, setInput] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [showForm, setShowForm] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [msgs, open, showForm]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const ask = (q: string) => {
    const question = q.trim();
    if (!question) return;
    setMsgs((m) => [...m, { from: "user", text: question }, { from: "bot", text: answerFor(question) }]);
    setInput("");
  };

  const sendMessage = () => {
    const subject = encodeURIComponent(`FXDADY helpline question${name ? ` from ${name}` : ""}`);
    const body = encodeURIComponent(`${message}\n\n— ${name || "Visitor"}${email ? ` (${email})` : ""}\nSent from www.fxdady.com helpline`);
    window.location.href = `mailto:${SUPPORT_EMAIL}?subject=${subject}&body=${body}`;
  };

  return (
    <>
      <button
        type="button"
        aria-label={open ? "Close FXDADY helpline" : "Open FXDADY helpline — ask about our service"}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="fixed right-3 bottom-[5.75rem] z-[90] flex items-center gap-2 rounded-full border border-amber-300/50 bg-black/80 px-3.5 py-2.5 text-sm sm:px-4 sm:py-3 font-bold text-amber-200 shadow-[0_8px_32px_rgba(245,197,66,0.35)] backdrop-blur-md transition hover:bg-black/95 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 sm:bottom-6"
      >
        <span aria-hidden="true" className="relative flex h-2.5 w-2.5">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60 motion-reduce:animate-none" />
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400" />
        </span>
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4"><path d="M21 12a8 8 0 0 1-8 8H4l2.3-2.9A8 8 0 1 1 21 12Z" /><path d="M8.5 11h.01M12 11h.01M15.5 11h.01" /></svg>
        {open ? "Close" : "Helpline"}
      </button>

      {open && (
        <section
          aria-label="FXDADY helpline"
          className="fixed right-4 bottom-40 z-[90] flex max-h-[min(620px,calc(100dvh-11rem))] w-[min(380px,calc(100vw-2rem))] flex-col overflow-hidden rounded-3xl border border-amber-300/30 bg-black/90 shadow-[0_24px_64px_rgba(0,0,0,0.7)] backdrop-blur-xl sm:bottom-24"
        >
          <header className="border-b border-white/10 bg-gradient-to-r from-amber-500/20 via-transparent to-transparent px-5 py-4">
            <p className="text-base font-extrabold tracking-wide text-amber-200">FXDADY Helpline</p>
            <p className="mt-0.5 text-xs text-zinc-400">
              Instant answers about our service · not a live agent — messages are answered by email
            </p>
          </header>

          <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
            {msgs.map((m, i) => (
              <div key={i} className={m.from === "user" ? "flex justify-end" : "flex justify-start"}>
                <p
                  className={
                    m.from === "user"
                      ? "max-w-[85%] rounded-2xl rounded-br-md bg-amber-400 px-3.5 py-2.5 text-sm font-medium text-black"
                      : "max-w-[85%] rounded-2xl rounded-bl-md border border-white/10 bg-white/5 px-3.5 py-2.5 text-sm leading-relaxed text-zinc-100"
                  }
                >
                  {m.text}
                </p>
              </div>
            ))}

            <div className="flex flex-wrap gap-2 pt-1">
              {FAQS.map((f) => (
                <button
                  key={f.q}
                  type="button"
                  onClick={() => ask(f.q)}
                  className="rounded-full border border-amber-300/40 px-3 py-1.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-400/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
                >
                  {f.q}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setShowForm((s) => !s)}
                className="rounded-full border border-white/25 px-3 py-1.5 text-xs font-semibold text-zinc-100 transition hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
              >
                Message us
              </button>
            </div>

            {showForm && (
              <form
                className="space-y-2 rounded-2xl border border-white/10 bg-white/5 p-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  sendMessage();
                }}
              >
                <label className="block text-xs font-semibold text-zinc-300">
                  Your name
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-sm text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
                    autoComplete="name"
                  />
                </label>
                <label className="block text-xs font-semibold text-zinc-300">
                  Your email (for our reply)
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-sm text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
                    autoComplete="email"
                  />
                </label>
                <label className="block text-xs font-semibold text-zinc-300">
                  Message
                  <textarea
                    required
                    rows={3}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Ask about FXDADY signals, results, the app…"
                    className="mt-1 w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-sm text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
                  />
                </label>
                <button
                  type="submit"
                  className="w-full rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-extrabold text-black transition hover:bg-amber-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-200"
                >
                  Send via your email app
                </button>
                <p className="text-[11px] leading-relaxed text-zinc-500">
                  Opens your email app addressed to {SUPPORT_EMAIL} — nothing is sent until you press send there.
                </p>
              </form>
            )}
          </div>

          <form
            className="flex gap-2 border-t border-white/10 px-3 py-3"
            onSubmit={(e) => {
              e.preventDefault();
              ask(input);
            }}
          >
            <label className="sr-only" htmlFor="helpline-input">
              Ask about FXDADY
            </label>
            <input
              id="helpline-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about our service…"
              className="min-w-0 flex-1 rounded-full border border-white/15 bg-black/60 px-4 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
            />
            <button
              type="submit"
              className="shrink-0 rounded-full bg-amber-400 px-4 py-2.5 text-sm font-extrabold text-black transition hover:bg-amber-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-200"
            >
              Ask
            </button>
          </form>
        </section>
      )}
    </>
  );
}
