# FXDADY YouTube 24h live signals

Channel: **@fxdadyofficial** https://www.youtube.com/@fxdadyofficial
Phone verified 31 Dec 2026; live streaming unlocks ~24h after request
(about 1 Jan 2027 2:18pm AEDT).

## Scene (what viewers see)
https://www.fxdady.com/live-overlay (1920x1080)
- Full-screen live chart background for the current signal, with
  dashed ENTRY / SL / TP1 / TP2 / TP3 lines + labels and live price.
- Signal card top-right: symbol, BUY/SELL, live price, live R/%,
  Entry, Stop Loss, TP1-TP3, grade, Setup Score, countdown.
- Rotates each active signal for **5 minutes**, then the next
  (deterministic clock rotation; restarts rejoin the same slot).
  Queue shown bottom-left. `?symbol=XAU/USD` pins one pair,
  `?seconds=30` shortens slots for testing.
- Honest empty state when no active signal; real data only.

## Run 24/7 (streamer)
`scripts/youtube-streamer/` — headless Chromium renders the overlay,
ffmpeg pushes RTMP to YouTube, auto-restarts on drop.
Docker (recommended, any small VPS):
```
cd scripts/youtube-streamer
echo 'YOUTUBE_STREAM_KEY=<key from YouTube Studio>' > .env
docker compose up -d --build
```
Or systemd: copy stream.sh to /opt/fxdady/, key in
/etc/fxdady-youtube-live.env (chmod 600), enable the unit.
**Stream key only in .env/env file — never in code, git, or chat.**
Get it: YouTube Studio -> Go Live -> Streaming software.
Title: "GOLD & FOREX SIGNALS LIVE 24/7 | Entry Stop Loss TP | FXDADY"
Set NEXT_PUBLIC_YOUTUBE_LIVE_ID in Vercel to embed on Live Stream tab.
Note YouTube live streams can be capped/relisted by YouTube; restart
the streamer and update the live ID if the broadcast ends.
OBS alternative: Browser Source 1920x1080 -> /live-overlay.
