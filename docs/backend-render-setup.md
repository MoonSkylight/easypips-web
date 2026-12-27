# EasyPips API — Render / Supabase setup

## Why the signal endpoints returned 500 (Dec 2026)

`/upcoming-signals`, `/closed-signals`, `/all-paid-signals` (and
`/rejected-signals`, `/signal-stats`, `/client-accounts`) returned
`500 Internal Server Error`, and `/system-status` reported
`engineHealth.status: "failed"`, `last_error: "[Errno -2] Name or service not known"`,
`totalSignals: 0` — while claiming `database: "connected"`.

Root cause chain:

1. The database host configured in `SUPABASE_URL` on Render does not
   resolve (DNS failure). Likely causes: wrong project ref in the URL,
   the Supabase project is **paused** (free projects pause after
   inactivity and their host stops resolving), or `SUPABASE_URL` was set
   to a `postgres://` connection string / dashboard URL instead of the
   project API URL.
2. Several endpoints ran Supabase queries with no `try/except`, so the
   DNS exception became a 500. Endpoints that did catch errors silently
   returned empty lists, and `database: "connected"` only meant the env
   vars existed — masking the outage.
3. The engine loop ran TP/SL update + publish before the strategy scan
   in one big `try`, so the first DB exception aborted every iteration
   before scanning (`last_scan_started_at` stayed `null`).

Code fixes in `api_pro.py` make all of this degrade gracefully and report
honestly (`database: "unreachable"`, `databaseHealth` detail, engine
`status: "degraded"` with backoff), **but real signals will only flow
once the database is reachable again** — that part is dashboard config:

## What to check/set in Render (service: easypips-api → Environment)

| Variable | Expected value |
|---|---|
| `SUPABASE_URL` | `https://<project-ref>.supabase.co` — from Supabase dashboard → Project Settings → API → Project URL. No trailing path, **not** a `postgres://` string. |
| `SUPABASE_KEY` | The `service_role` key from the same page (server-side only; never expose in the frontend). |
| `TWELVEDATA_API_KEY` | Optional but recommended: enables the TwelveData price fallback, including reliable `XAU/USD` for `/live-prices`. Free key from twelvedata.com. |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | As before. |

Also in the **Supabase dashboard**: if the project shows **Paused**,
click **Restore project** and wait until it is healthy, then redeploy /
restart the Render service.

After redeploy, verify:

```bash
curl https://easypips-api.onrender.com/system-status
# expect: "database": "connected", databaseHealth.ok = true,
# engineHealth.status = "running" (after first scan)
curl https://easypips-api.onrender.com/upcoming-signals
curl https://easypips-api.onrender.com/all-paid-signals
curl https://easypips-api.onrender.com/closed-signals
curl https://easypips-api.onrender.com/live-prices   # now includes XAU/USD
```

## Optional: ensure signal columns exist

The code now falls back gracefully if these columns are missing, but for
full behaviour run this once in Supabase → SQL Editor:

```sql
alter table public.signals add column if not exists scheduled_publish_time timestamptz;
alter table public.signals add column if not exists published_at timestamptz;
alter table public.signals add column if not exists closed_at timestamptz;
alter table public.signals add column if not exists pair_name text;
alter table public.signals add column if not exists is_premium boolean default false;
alter table public.signals add column if not exists coin_cost int default 1;
alter table public.signals add column if not exists telegram_sent boolean default false;
```
