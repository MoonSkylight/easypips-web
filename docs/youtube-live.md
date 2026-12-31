# FXDADY YouTube channel + live stream setup

Assets (prepared, in the owner's workspace `easypips/youtube/`):
banner 2560x1440, profile 800x800, 4 thumbnails 1280x720
(Gold Live, Signal Alert, London Session, Results Ledger),
billboard 1920x1080, vertical 1080x1920.

## Channel (created)
FXDADY on YouTube: **@fxdadyofficial** —
https://www.youtube.com/@fxdadyofficial
The website links to it by default (Live Stream tab Watch/Follow,
home footer, live overlay, Organization sameAs in structured data);
no env var is needed for the channel link.

## Connect the website (env in Vercel, then redeploy)
- `NEXT_PUBLIC_YOUTUBE_URL` = optional override of the channel URL
  (defaults to https://www.youtube.com/@fxdadyofficial)
- `NEXT_PUBLIC_YOUTUBE_LIVE_ID` = live video ID while streaming
  (embedded player on the Live Stream tab); remove after the stream.
- Same pattern: NEXT_PUBLIC_FACEBOOK_URL / _LIVE_URL,
  NEXT_PUBLIC_TIKTOK_URL, NEXT_PUBLIC_INSTAGRAM_URL,
  NEXT_PUBLIC_SNAPCHAT_URL.
Never put a stream key in env/code — keys live only in OBS.

## Go live with Entry / SL / TP on screen
1. OBS: add Browser Source 1920x1080 ->
   https://www.fxdady.com/live-overlay
   (spotlight one pair: /live-overlay?symbol=XAU/USD)
2. The overlay shows every active signal with live price,
   Entry, Stop Loss, TP1/TP2/TP3 and live R/% profit-loss,
   plus a price ticker and risk disclaimer. Real data only.
3. YouTube Studio -> Go Live -> Streaming software; paste the
   stream key into OBS Settings -> Stream -> YouTube.
4. Title example: "GOLD LIVE | XAU/USD Entry, Stop Loss & TP |
   Free Signals FXDADY". Use thumbnail-gold-live.png.
5. Description: link https://www.fxdady.com, honest ledger link,
   risk warning (educational only, not financial advice).
6. Note: first live stream on a new channel may need phone
   verification and up to 24h activation by YouTube.
