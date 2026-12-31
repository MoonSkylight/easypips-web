#!/bin/sh
# FXDADY 24h YouTube streamer: headless Chromium renders /live-overlay
# (chart + Entry/SL/TP + top-right card, 5-min rotation), ffmpeg pushes
# RTMP to YouTube. Stream key ONLY from env YOUTUBE_STREAM_KEY; never
# logged (set +x, ffmpeg -nostats, URL never echoed).
set -eu
: "${YOUTUBE_STREAM_KEY:?Set YOUTUBE_STREAM_KEY in env/.env (never commit it)}"
OVERLAY_URL="${OVERLAY_URL:-https://www.fxdady.com/live-overlay}"
RTMP_URL="rtmp://a.rtmp.youtube.com/live2/${YOUTUBE_STREAM_KEY}"
export DISPLAY=:99
Xvfb :99 -screen 0 1920x1080x24 &
sleep 2
chromium --no-sandbox --disable-gpu --kiosk --window-size=1920,1080 \
  --autoplay-policy=no-user-gesture-required "$OVERLAY_URL" &
sleep 8
while true; do
  ffmpeg -hide_banner -loglevel warning -nostats \
    -f x11grab -video_size 1920x1080 -framerate 30 -i :99 \
    -f lavfi -i anullsrc=channel_layout=stereo:sample_rate=44100 \
    -c:v libx264 -preset veryfast -pix_fmt yuv420p -b:v 6000k -maxrate 6000k \
    -bufsize 12000k -g 60 -c:a aac -b:a 128k -ar 44100 \
    -f flv "$RTMP_URL" || true
  echo "stream dropped, restarting in 10s" >&2
  sleep 10
done
