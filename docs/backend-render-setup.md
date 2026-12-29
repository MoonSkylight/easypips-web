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
  signal as JSON (signal rows only, no secrets/account data).
- Auto-restore (no token, no manual step): on startup the API imports
  `data/signals-seed.json` — the committed public ledger history —
  through the same de-duplicated, fresher-only import, so a wiped
  ephemeral store self-heals on the next boot and history persists
  across deploys. Override with `EASYPIPS_SIGNAL_SEED_PATH`, disable
  with `EASYPIPS_SIGNAL_SEED=false`.
- Manual restore: `POST /signals-import` with that export JSON as the body.
  Admin-only — set `EASYPIPS_ADMIN_TOKEN` on the server and send it as
  `X-Admin-Token` (or `Authorization: Bearer <token>`). With no token
  configured the endpoint is disabled (503); wrong token = 401.
  De-duplicated by signal id, status/result/timestamps preserved, and an
  existing row is only updated when the imported copy is strictly
  fresher (later lifecycle stage / more TP-SL hits / later timestamp),
  so restoring an old backup never rolls back newer live data. Response
  reports imported/updated/skipped counts. Example:
  `curl -X POST $API/signals-import -H "X-Admin-Token: $TOKEN" -H "Content-Type: application/json" --data @signals-export.json`
- Rolling auto-backup: set `EASYPIPS_AUTO_BACKUP_PATH` to a JSON file
  path and the API rewrites it (atomically, throttled) after signal
  inserts/updates/imports. It never overwrites a backup with an empty
  store. Point it at a persistent disk/volume where possible; on an
  ephemeral filesystem it only helps within the same instance lifetime,
  so keep external copies of `/signals-export` too.

## Optional env vars

| Var | Purpose |
|---|---|
| `EASYPIPS_SIGNAL_STORE` | `auto` / `local` / `supabase` |
| `EASYPIPS_DB_PATH` | SQLite file path (put on persistent disk/volume) |
| `EASYPIPS_ADMIN_TOKEN` | Enables admin-only `POST /signals-import` restore (unset = disabled) |
| `EASYPIPS_AUTO_BACKUP_PATH` | Rolling JSON backup file rewritten after signal changes |
| `EASYPIPS_SIGNAL_SEED` / `EASYPIPS_SIGNAL_SEED_PATH` | Startup ledger auto-restore on/off and seed file path (default `data/signals-seed.json`) |
| `PORT` | API port (default 8000) |
| `SUPABASE_URL` / `SUPABASE_KEY` | Optional; only for Supabase-primary mode and client-account/coin features |
| `TELEGRAM_BOT_TOKEN` / `TELEGRAM_CHAT_ID` | Optional signal alerts |
| `TWELVEDATA_API_KEY` | Optional primary gold price source |
| `UPCOMING_SIGNAL_DELAY_MINUTES` | UPCOMING → ACTIVE delay (default 1) |

Note: client accounts/coins/payments still use Supabase tables; only
signal publishing/storage is fully self-contained.

## Daily signal slots by session (reserve for London/New York)

The daily cap (`MAX_SIGNALS_PER_DAY`, default 5, UTC day) is split across
session windows so it cannot all be spent in the Asian session:

| Window (UTC) | Session | Default slots |
|---|---|---|
| 00:00-08:00 | Asia (Sydney/Tokyo) | 1 |
| 08:00-13:00 | London | +2 (cumulative 3) |
| 13:00-24:00 | New York | +2 (cumulative 5) |

Allowance is cumulative, so unused Asia slots roll forward to London/New
York automatically. Premium signals and grade-A scores
(`SESSION_SLOT_BYPASS_SCORE`, default 92) may borrow from the reserve,
still within the total cap. Configure the split with
`EASYPIPS_SESSION_SLOTS="asia,london,newyork"` (e.g. `"1,2,2"`); the
total always normalises to `MAX_SIGNALS_PER_DAY`. Rejections explain the
reserve, and `/system-status` exposes `dailySlots` (window, allowance,
used, reserved).

## TP1-protected ledger

Signals that hit TP1/TP2 but are still running are exposed as
`protectedSignals` on `/closed-signals` and `/results-summary`, with
`protectedLabel` ("TP1 hit — protected, still running") and `securedR`
computed from entry/SL/target. Summary fields `protectedCount`,
`securedR` and `openCount` are separate from the closed win rate/totalR,
so a protected signal is never double-counted when it later closes.
