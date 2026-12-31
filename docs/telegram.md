# FXDADY Telegram integration

## Current state (verified live, 1 Jan 2027)

- The backend (`api_pro.py`) already integrates Telegram: `send_telegram()`
  posts to `https://api.telegram.org/bot<TOKEN>/sendMessage` with retry and
  a plain-text fallback when Markdown is rejected. It returns `True` only
  when the Telegram API confirms delivery.
- Credentials are server environment variables on Render:
  `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`. They are set —
  `GET /system-status` reports `"telegram": "connected"` and
  `GET /telegram-status` reports the same without exposing any secret.
- Delivery was proven live: `GET /debug-telegram` returned
  `{"success": true}` — that value is the real Telegram API result, not a
  local guess.
- What gets posted automatically:
  - Every new signal (Strategy A, Strategy C, Gold Scalp) with a chart
    image when one can be built, otherwise text.
  - TP1/TP2/TP3 and stop-loss result updates.
  - Manual desk signals posted from the password-protected admin page.
- Message templates carry FXDADY branding, the `#FXDADY` hashtag and the
  live board link `https://www.fxdady.com/?tab=signals`. No emojis.

## The one step only Mahtaab can do

The bot token and chat id on Render were configured before the FXDADY
rebrand, and the chat they point at cannot be identified from the server
side (Telegram chat titles require the token, which never leaves Render).
Before promoting Telegram publicly, Mahtaab should confirm — in his own
Telegram app — that the test message from `/debug-telegram` landed in the
FXDADY channel/chat he wants customers to join.

If it landed in an old or private chat, the fix is:

1. In Telegram, create the public channel (e.g. `@fxdady`) — channel
   creation needs his personal Telegram account; nobody else can do it.
2. Add the FXDADY bot as a channel admin with post permission.
3. Send one message in the channel, then set `TELEGRAM_CHAT_ID` on Render
   to the channel's id (or `@channelusername` for a public channel).
4. Re-check `GET /debug-telegram` → `{"success": true}` and confirm the
   test message appears in the new channel.

Once the public channel handle is confirmed, add it to the site's
Live Stream tab and footer (the unconnected social placeholders stay
hidden until a real link exists — never publish a guessed handle).

## Safety rules

- The bot token lives only in the Render environment. Never put it in
  code, git, docs, chat messages or logs.
- `/telegram-status` and `/system-status` expose configuration state
  only — no token, no chat id.
- Signal posts are educational analysis with a risk line, matching the
  website's honesty rules. No win-rate claims are ever posted.
