# EasyPips signal setup — built-in, host anywhere

**No Render database add-on. No Supabase dependency for signal
publishing. Zero extra services, zero extra cost.**

Signals are stored in EasyPips' own built-in SQLite store (Python
standard library only) inside the API process. Our own Strategy A
(EMA/RSI) + Strategy C (smart-money) logic runs live end-to-end:
scan → create → UPCOMING → publish ACTIVE → popup data via
`/all-paid-signals` → TP/SL close → public ledger. Nothing is copied
from any competitor; no fake/seeded signals.

## Run it anywhere (one command)

```bash
pip install -r requirements.txt
python api_pro.py            # or ./start.sh
# Docker: docker build -t easypips-api . && docker run -p 8000:8000 -v easypips-data:/var/data easypips-api
```

Then point the frontend at it: set `NEXT_PUBLIC_API_URL` in Vercel to
your API's public URL (e.g. `https://api.yourdomain.com`) and redeploy.
Until then the frontend fallback still points at the current live API
host so the live site keeps working — **hosting the API elsewhere +
setting `NEXT_PUBLIC_API_URL` is the step that removes Render fully.**
No code path is Render-specific; `PORT` env is honoured if your host
sets one.

## Signal store modes (`EASYPIPS_SIGNAL_STORE`)

- `auto` (default): Supabase primary **only if healthy**; otherwise the
  built-in store. Reads merge both, so locally created signals never
  disappear if Supabase comes back. A Supabase insert failure falls
  back to built-in automatically.
- `local`: built-in store only. Supabase is never used for signals.
- `supabase`: legacy behaviour, no fallback.

`/system-status` reports honestly, e.g.
`database: "local-sqlite (supabase unreachable)"` — it never claims
Supabase is connected when signals are served locally.

## Where the data lives / durability warning

- Path: `EASYPIPS_DB_PATH`, default `./data/easypips-signals.db`
  (falls back to the system temp dir if unwritable). WAL mode on.
- ⚠️ On Render **without a persistent disk** the filesystem is
  ephemeral: the store survives process restarts but is wiped on
  deploy/instance recycle. For durability either attach a persistent
  disk and set `EASYPIPS_DB_PATH=/var/data/easypips-signals.db`, or
  self-host with a Docker volume (see Dockerfile).
- Backup/migration: `GET /signals-export` returns every locally stored
  signal as JSON (signal rows only, no secrets/account data). Import
  those rows into Supabase later if desired; ids are UUIDs and fields
  mirror the `signals` table.

## Optional env vars

| Var | Purpose |
|---|---|
| `EASYPIPS_SIGNAL_STORE` | `auto` / `local` / `supabase` |
| `EASYPIPS_DB_PATH` | SQLite file path (put on persistent disk/volume) |
| `PORT` | API port (default 8000) |
| `SUPABASE_URL` / `SUPABASE_KEY` | Optional; only for Supabase-primary mode and client-account/coin features |
| `TELEGRAM_BOT_TOKEN` / `TELEGRAM_CHAT_ID` | Optional signal alerts |
| `TWELVEDATA_API_KEY` | Optional primary gold price source |
| `UPCOMING_SIGNAL_DELAY_MINUTES` | UPCOMING → ACTIVE delay (default 1) |

Note: client accounts/coins/payments still use Supabase tables; only
signal publishing/storage is fully self-contained.
