"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

/* Installable web app (PWA) for Windows PCs.
   - Registers the service worker (offline shell, live data never cached).
   - Captures Chrome/Edge `beforeinstallprompt` so our own gold
     "Install on Windows" button/banner can trigger the real install
     dialog (desktop + taskbar + Start menu, standalone window).
   - Help panel with plain Windows install steps for when the browser
     does not offer the prompt (already dismissed, unsupported, etc.). */

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

/* One deferred prompt shared by the banner and the Help panel:
   prompt() can only be called once per captured event. */
let deferredPrompt: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();
function notify() {
  listeners.forEach((fn) => fn());
}

function isStandalone() {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: window-controls-overlay)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

let installedFlag = false;

function subscribeInstall(onChange: () => void) {
  listeners.add(onChange);
  const onBeforeInstall = (event: Event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    notify();
  };
  const onInstalled = () => {
    deferredPrompt = null;
    installedFlag = true;
    notify();
  };
  window.addEventListener("beforeinstallprompt", onBeforeInstall);
  window.addEventListener("appinstalled", onInstalled);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("beforeinstallprompt", onBeforeInstall);
    window.removeEventListener("appinstalled", onInstalled);
  };
}

function installSnapshot() {
  return `${deferredPrompt !== null}|${installedFlag || isStandalone()}`;
}

function useInstallState() {
  const snapshot = useSyncExternalStore(
    subscribeInstall,
    installSnapshot,
    () => "false|false"
  );
  const [canInstall, installed] = snapshot.split("|").map((v) => v === "true");

  const install = useCallback(async () => {
    if (!deferredPrompt) return false;
    const promptEvent = deferredPrompt;
    deferredPrompt = null;
    notify();
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    if (choice.outcome === "accepted") {
      installedFlag = true;
      notify();
    }
    return choice.outcome === "accepted";
  }, []);

  return { canInstall, installed, install };
}

/* Register once, production only so dev never serves a stale shell. */
let swRegistered = false;
function useServiceWorker() {
  useEffect(() => {
    if (swRegistered) return;
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;
    swRegistered = true;
    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .catch(() => {
        /* Install still works via the browser menu without the worker. */
      });
  }, []);
}

const DISMISS_KEY = "easypips-install-dismissed-at";
const DISMISS_DAYS = 14;

/** Slim gold install banner; only when Chrome/Edge offers install. */
export function InstallAppBanner() {
  useServiceWorker();
  const { canInstall, installed, install } = useInstallState();
  const [dismissedNow, setDismissedNow] = useState(false);
  const dismissedBefore = useSyncExternalStore(
    () => () => {},
    () => {
      try {
        const at = Number(localStorage.getItem(DISMISS_KEY) || 0);
        return Date.now() - at < DISMISS_DAYS * 24 * 60 * 60 * 1000;
      } catch {
        return false;
      }
    },
    () => true
  );
  const dismissed = dismissedNow || dismissedBefore;

  if (!canInstall || installed || dismissed) return null;

  const dismiss = () => {
    setDismissedNow(true);
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      /* private mode: banner just stays dismissed for this view */
    }
  };

  return (
    <div
      role="region"
      aria-label="Install EasyPips AI on this PC"
      className="fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+76px)] z-40 mx-auto flex max-w-xl items-center gap-3 rounded-2xl border border-yellow-300/40 bg-[#0a0a0a]/95 px-4 py-3 shadow-[0_24px_60px_rgba(0,0,0,0.75)] backdrop-blur-xl md:bottom-5"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/icons/icon-192.webp"
        alt=""
        width={44}
        height={44}
        className="h-11 w-11 shrink-0 rounded-xl border border-yellow-300/30 object-cover"
      />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-black text-white">
          Install Easy<span className="text-yellow-300">Pips</span> AI on this PC
        </p>
        <p className="truncate text-xs text-neutral-300">
          Desktop, taskbar &amp; Start menu app — free, no sign-up.
        </p>
      </div>
      <button
        type="button"
        onClick={() => void install()}
        className="shrink-0 rounded-full bg-gradient-to-br from-yellow-300 to-amber-500 px-4 py-2 text-sm font-black text-black transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-yellow-300"
      >
        Install
      </button>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Dismiss install banner"
        className="shrink-0 rounded-full px-2 py-1 text-lg leading-none text-neutral-400 transition hover:text-white focus-visible:outline-2 focus-visible:outline-yellow-300"
      >
        ×
      </button>
    </div>
  );
}

/** Help tab: install button (when offered) + Windows steps. */
export function InstallAppPanel() {
  useServiceWorker();
  const { canInstall, installed, install } = useInstallState();
  const [message, setMessage] = useState("");

  const onInstall = async () => {
    const accepted = await install();
    setMessage(
      accepted
        ? "Installed — look for EasyPips AI on your desktop, taskbar and Start menu."
        : "Install was dismissed. You can install any time with the steps below."
    );
  };

  return (
    <section
      aria-label="Install EasyPips AI on Windows"
      className="ep-card mx-auto mb-8 max-w-4xl p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-center gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/icons/icon-192.webp"
          alt="EasyPips AI app icon"
          width={64}
          height={64}
          className="h-16 w-16 rounded-2xl border border-yellow-300/40 object-cover"
        />
        <div className="min-w-0 flex-1">
          <h2 className="text-xl font-black text-white sm:text-2xl">
            Install Easy<span className="text-yellow-300">Pips</span> AI on your
            Windows PC
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-neutral-300">
            Get EasyPips as a real app on your desktop, taskbar and Start menu.
            It opens in its own window, updates itself, and is free with no
            sign-up. Live signals and prices still come from the live feed —
            nothing stale is ever shown as live.
          </p>
        </div>
        {installed ? (
          <p className="rounded-full border border-emerald-400/40 bg-emerald-400/10 px-4 py-2 text-sm font-black text-emerald-300">
            ✓ Installed on this PC
          </p>
        ) : canInstall ? (
          <button
            type="button"
            onClick={() => void onInstall()}
            className="rounded-full bg-gradient-to-br from-yellow-300 to-amber-500 px-6 py-3 text-sm font-black text-black transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-yellow-300"
          >
            ⬇ Install on Windows
          </button>
        ) : null}
      </div>

      {message && (
        <p role="status" className="mt-4 text-sm font-bold text-yellow-200">
          {message}
        </p>
      )}

      <div className="mt-5 grid gap-4 text-sm leading-relaxed text-neutral-200 sm:grid-cols-2">
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <h3 className="mb-2 font-black text-white">Google Chrome on Windows</h3>
          <ol className="list-decimal space-y-1.5 pl-5">
            <li>Open this site in Chrome.</li>
            <li>
              Click the <strong className="text-yellow-300">Install</strong> icon
              in the address bar (right side), or menu <strong>⋮ → Cast, save
              and share → Install page as app</strong>.
            </li>
            <li>Click <strong>Install</strong> to confirm.</li>
            <li>
              EasyPips AI appears on your desktop and Start menu — right-click
              its taskbar icon for Live Signals, Chart and Results shortcuts.
            </li>
          </ol>
        </div>
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <h3 className="mb-2 font-black text-white">Microsoft Edge on Windows</h3>
          <ol className="list-decimal space-y-1.5 pl-5">
            <li>Open this site in Edge.</li>
            <li>
              Click menu <strong>… → Apps → Install this site as an app</strong>
              (or the app-available icon in the address bar).
            </li>
            <li>Click <strong>Install</strong> to confirm.</li>
            <li>
              Pin it to the taskbar or Start menu from the dialog Edge shows
              after installing.
            </li>
          </ol>
        </div>
      </div>

      <p className="mt-4 text-xs leading-relaxed text-neutral-400">
        No download file or .exe is needed — the installed app is this same
        live website in its own window, so it is always up to date. To remove
        it, right-click the EasyPips AI icon and choose Uninstall, like any
        Windows app.
      </p>
    </section>
  );
}
