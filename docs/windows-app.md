# EasyPips AI on Windows

EasyPips is an installable web app (PWA). Windows users install it from
Chrome or Edge — no download file, no .exe, no sign-up:

1. Open https://easypips-web.vercel.app in Chrome or Edge on Windows.
2. Chrome: **Install** icon in the address bar, or
   **⋮ → Cast, save and share → Install page as app**.
   Edge: **… → Apps → Install this site as an app**.
3. Confirm **Install**. EasyPips AI lands on the desktop, taskbar and
   Start menu and opens in its own standalone window. Right-click the
   taskbar icon for Live Signals / Chart / Results shortcuts
   (manifest `shortcuts` in `app/manifest.ts`).

The site also shows its own gold install banner and a Help-tab install
panel (`app/components/pwa/InstallApp.tsx`) whenever the browser fires
`beforeinstallprompt`.

## How it is built

- `app/manifest.ts` — name **EasyPips AI**, standalone display
  (window-controls-overlay preferred), black theme/background,
  `start_url: /?source=pwa`, shortcuts to Live Signals, Chart, Results.
- `app/icons/[icon]/route.ts` + `lib/pwaIcons.ts` — exact-size icons
  (192×192 and 512×512 `any`, 512×512 `maskable` with the gold
  bull-and-bear logo inside the safe zone), served as WebP decoded from
  base64. Reason: the GitHub snapshot push used for this repo carries
  UTF-8 text only, so binary PNG icon files cannot be committed through
  it (same constraint behind the embedded logo SVG). Chrome/Edge accept
  WebP manifest icons and rasterise them for desktop/taskbar/Start.
  If binary commits become available, drop in `icon-192.png`,
  `icon-512.png`, `icon-maskable-512.png` under `public/icons/` and
  point the manifest at them instead.
- `public/sw.js` — service worker: offline shell (`public/offline.html`)
  plus cache-first hashed build assets and stale-while-revalidate
  icons/fonts. **Live data is never cached**: cross-origin requests
  (signal API, live-price stream, Supabase) and same-origin `/api/`
  always go to the network, and navigations are network-first, so the
  installed app can never present stale signals/prices as live.
  `/sw.js` is served `no-cache` (see `next.config.ts`) so updates land.

## Packaging a real .exe later (not shipped, do not fake a download)

The PWA is the recommended Windows app: self-updating, no installer
warnings, no code-signing cost. If a Store/.exe presence is wanted later:

1. **Microsoft Store via PWABuilder** (easiest): submit the live URL at
   pwabuilder.com, generate the Windows package (MSIX), and publish with
   a Microsoft developer account. The package wraps this same PWA, so
   manifest icons/shortcuts carry over; a 512×512 PNG icon will be
   requested by the packager — generate it from
   `workspace/easypips/logo/easypips-bull-bear-logo-transparent.png`.
2. **Tauri / Electron wrapper**: only if native features are needed
   (tray icon, auto-start, native notifications). Adds a signed
   installer to maintain (code-signing certificate required to avoid
   SmartScreen warnings) and a second release pipeline; the web app
   inside would still load the live site/API.
3. Never link a placeholder `.exe` download on the site: an unsigned or
   fake installer destroys trust and triggers SmartScreen/antivirus.
