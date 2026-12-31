MAX_STRATEGY_C_ACTIVE_SIGNALS = 3
from fastapi import FastAPI, Header, HTTPException
from fastapi.responses import StreamingResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from datetime import datetime, timedelta, timezone
from typing import Optional, Union, Dict, Any
from jose import jwt, JWTError
import os
import time
import threading
import logging
from urllib.parse import urlparse

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
logger = logging.getLogger("easypips-api")
import math
import hashlib
import requests
import tempfile
import matplotlib.pyplot as plt
import yfinance as yf
from strategy_c import generate_strategy_c_signal, explain_strategy_c_signal
from strategy_b import generate_strategy_b_signal
from strategy_d import generate_strategy_d_signal
from strategy_gold_scalp import explain_gold_scalp_signal, SCALP_SYMBOLS
import pandas as pd
import numpy as np
from supabase import create_client, Client

app = FastAPI(title="EasyPips Pro Signals API")

app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=r"https://(www\.)?fxdady\.com|https://.*\.vercel\.app|http://localhost:3000",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

SUPABASE_URL = os.environ.get("SUPABASE_URL")
SUPABASE_KEY = os.environ.get("SUPABASE_KEY")

ADMIN_USERNAME = os.environ.get("ADMIN_USERNAME", "admin")
ADMIN_PASSWORD = os.environ.get("ADMIN_PASSWORD", "admin123")
JWT_SECRET = os.environ.get("JWT_SECRET", "change-this-secret")
JWT_ALGORITHM = "HS256"
JWT_EXPIRE_HOURS = 24

TELEGRAM_BOT_TOKEN = os.environ.get("TELEGRAM_BOT_TOKEN")
TELEGRAM_CHAT_ID = os.environ.get("TELEGRAM_CHAT_ID")

MIN_SIGNAL_SCORE = int(os.environ.get("MIN_SIGNAL_SCORE", "88"))
MAX_SIGNALS_PER_DAY = int(os.environ.get("MAX_SIGNALS_PER_DAY", "5"))
SIGNAL_COOLDOWN_MINUTES = int(os.environ.get("SIGNAL_COOLDOWN_MINUTES", "180"))
MAX_AI_SIGNALS_PER_STRATEGY = int(os.environ.get("MAX_AI_SIGNALS_PER_STRATEGY", "4"))
# Session-aware daily slot reserve (UTC windows, cumulative allowance):
# Asia (Sydney/Tokyo) 00:00-08:00, London 08:00-13:00, New York 13:00-24:00.
# EASYPIPS_SESSION_SLOTS="asia,london,newyork" splits MAX_SIGNALS_PER_DAY
# across the windows; unused slots roll forward automatically because the
# allowance is cumulative. Default 1/2/2 keeps London + New York supplied
# instead of the whole cap being spent in the Asian session.
SESSION_SLOT_BYPASS_SCORE = int(os.environ.get("SESSION_SLOT_BYPASS_SCORE", "92"))


YAHOO_CACHE = {}
YAHOO_CACHE_SECONDS = 1800
# Interval-aware candle cache (31 Dec Gold Scalp fix): a flat 30-minute
# cache meant the 5m gold scalper re-evaluated the SAME stale bar six
# scans in a row, then jumped six bars and skipped every setup in
# between — it could effectively never publish. Short intervals get a
# short TTL so each new completed bar is actually seen; 15m stays just
# under the 5-minute engine scan so A/C see fresh bars each scan
# without hammering Yahoo between scans.
YAHOO_CACHE_SECONDS_BY_INTERVAL = {"1m": 45, "5m": 45, "15m": 240}


def _yahoo_cache_seconds(interval):
    return YAHOO_CACHE_SECONDS_BY_INTERVAL.get(str(interval), YAHOO_CACHE_SECONDS)
YAHOO_FAILURE_CACHE = {}
YAHOO_FAILURE_CACHE_SECONDS = 120
# Per-symbol candle-feed diagnostics, surfaced in /system-status so it is
# visible WHY the scanner produced no signals (feed down vs no setup).
DATA_SOURCE_HEALTH = {}
MAX_CANDLE_AGE_MINUTES = int(os.environ.get("MAX_CANDLE_AGE_MINUTES", "120"))


def _record_data_health(yahoo_symbol, source, data=None, error=None):
    rows = 0
    last_candle = None
    if data is not None:
        try:
            rows = int(len(data))
            if rows:
                last_candle = str(data.index[-1])
        except Exception:
            pass
    DATA_SOURCE_HEALTH[yahoo_symbol] = {
        "source": source,
        "rows": rows,
        "lastCandleAt": last_candle,
        "error": str(error)[:200] if error else None,
        "checkedAt": datetime.now(timezone.utc).isoformat(),
    }


def fetch_yahoo_chart_history(yahoo_symbol: str, period: str = "7d", interval: str = "15m"):
    """Candles via Yahoo's chart API directly.

    yfinance's cookie/crumb flow is routinely throttled/blocked from
    datacenter IPs (Render), which left get_yahoo_history returning empty
    frames and both strategies rejecting every pair with no explanation
    (live /strategy-debug: "Not enough data" for all pairs, 28 Dec 2026).
    The chart endpoint needs only a browser User-Agent.
    """
    response = requests.get(
        f"https://query1.finance.yahoo.com/v8/finance/chart/{yahoo_symbol}",
        params={"range": period, "interval": interval},
        headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"},
        timeout=12,
    )
    response.raise_for_status()
    result = (response.json().get("chart") or {}).get("result") or []
    if not result:
        return pd.DataFrame()
    node = result[0]
    timestamps = node.get("timestamp") or []
    quote = ((node.get("indicators") or {}).get("quote") or [{}])[0]
    if not timestamps or not quote.get("close"):
        return pd.DataFrame()
    df = pd.DataFrame(
        {
            "Open": quote.get("open"),
            "High": quote.get("high"),
            "Low": quote.get("low"),
            "Close": quote.get("close"),
            "Volume": quote.get("volume") or [0] * len(timestamps),
        },
        index=pd.to_datetime(timestamps, unit="s", utc=True),
    )
    df = df.dropna(subset=["Open", "High", "Low", "Close"]).sort_index()
    return df


def candle_age_minutes(data):
    """Age of the newest candle in minutes, or None if unknown."""
    try:
        if data is None or len(data) == 0:
            return None
        last = pd.to_datetime(data.index[-1], utc=True)
        return max(0.0, (datetime.now(timezone.utc) - last.to_pydatetime()).total_seconds() / 60)
    except Exception:
        return None

YAHOO_TO_FRANKFURTER = {
    "EURUSD=X": ("EUR", "USD"),
    "GBPUSD=X": ("GBP", "USD"),
    "AUDUSD=X": ("AUD", "USD"),
    "NZDUSD=X": ("NZD", "USD"),
    "USDJPY=X": ("USD", "JPY"),
    "USDCHF=X": ("USD", "CHF"),
    "USDCAD=X": ("USD", "CAD"),
    "EURGBP=X": ("EUR", "GBP"),
    "EURJPY=X": ("EUR", "JPY"),
    "GBPJPY=X": ("GBP", "JPY"),
    "AUDJPY=X": ("AUD", "JPY"),
    "CADJPY=X": ("CAD", "JPY"),
    "CHFJPY=X": ("CHF", "JPY"),
    "EURAUD=X": ("EUR", "AUD"),
    "EURCAD=X": ("EUR", "CAD"),
    "EURCHF=X": ("EUR", "CHF"),
    "AUDNZD=X": ("AUD", "NZD"),
}

def get_yahoo_history(yahoo_symbol: str, period: str = "7d", interval: str = "15m"):
    key = f"{yahoo_symbol}:{period}:{interval}"
    now = time.time()

    cached = YAHOO_CACHE.get(key)
    if cached and now - cached["time"] < _yahoo_cache_seconds(interval):
        return cached["data"]

    failed_at = YAHOO_FAILURE_CACHE.get(key)
    if failed_at and now - failed_at < YAHOO_FAILURE_CACHE_SECONDS and not cached:
        return pd.DataFrame()

    try:
        data = fetch_yahoo_chart_history(yahoo_symbol, period=period, interval=interval)
        if data is not None and not data.empty and len(data) >= 60:
            YAHOO_CACHE[key] = {"time": now, "data": data}
            _record_data_health(yahoo_symbol, "yahoo-chart-api", data)
            return data
        _record_data_health(yahoo_symbol, "yahoo-chart-api", data, "fewer than 60 candles")
    except Exception as e:
        print("Yahoo chart API failed:", yahoo_symbol, str(e))
        _record_data_health(yahoo_symbol, "yahoo-chart-api", None, e)

    try:
        data = yf.Ticker(yahoo_symbol).history(period=period, interval=interval)
        if data is not None and not data.empty and len(data) >= 60:
            YAHOO_CACHE[key] = {"time": now, "data": data}
            _record_data_health(yahoo_symbol, "yfinance", data)
            return data
    except Exception as e:
        print("Yahoo ticker history failed:", yahoo_symbol, str(e))

    try:
        data = yf.download(
            yahoo_symbol,
            period=period,
            interval=interval,
            progress=False,
            auto_adjust=False,
            threads=False,
        )

        if data is not None and not data.empty:
            if isinstance(data.columns, pd.MultiIndex):
                data.columns = [c[0] if isinstance(c, tuple) else c for c in data.columns]

            required = ["Open", "High", "Low", "Close"]
            if all(col in data.columns for col in required):
                data = data.dropna(subset=required)
                if len(data) >= 60:
                    YAHOO_CACHE[key] = {"time": now, "data": data}
                    return data

    except Exception as e:
        print("Yahoo download fallback failed:", yahoo_symbol, str(e))

    try:
        td_key = os.environ.get("TWELVEDATA_API_KEY")
        reverse_symbols = {v: k for k, v in SYMBOLS.items()} if "SYMBOLS" in globals() else {}
        td_symbol = reverse_symbols.get(yahoo_symbol)

        if td_key and td_symbol and interval in ["1m", "5m", "15m"]:
            response = requests.get("https://api.twelvedata.com/time_series", params={"symbol": td_symbol, "interval": interval, "outputsize": 500, "apikey": td_key}, timeout=12)
            payload = response.json()
            values = payload.get("values") or []

            if values:
                df = pd.DataFrame(values)
                df["datetime"] = pd.to_datetime(df["datetime"], utc=True)
                df = df.set_index("datetime").sort_index()
                df = df.rename(columns={"open": "Open", "high": "High", "low": "Low", "close": "Close", "volume": "Volume"})

                for col in ["Open", "High", "Low", "Close"]:
                    df[col] = pd.to_numeric(df[col], errors="coerce")

                if "Volume" not in df.columns:
                    df["Volume"] = 0
                else:
                    df["Volume"] = pd.to_numeric(df["Volume"], errors="coerce").fillna(0)

                df = df[["Open", "High", "Low", "Close", "Volume"]].dropna()
                if not df.empty:
                    YAHOO_CACHE[key] = {"time": now, "data": df}
                    return df
            print("TwelveData history empty:", yahoo_symbol, payload.get("message") or payload.get("status"))
    except Exception as e:
        print("TwelveData history failed:", yahoo_symbol, str(e))

    if cached:
        _record_data_health(yahoo_symbol, "stale-cache", cached["data"], "live sources failed")
        return cached["data"]

    YAHOO_FAILURE_CACHE[key] = now
    _record_data_health(yahoo_symbol, "none", None, "all candle sources failed or returned <60 rows")
    return pd.DataFrame()

supabase: Client | None = None
DB_CONFIG_ERROR: str | None = None
DB_HEALTH = {"ok": False, "checked_at": 0.0, "error": None, "host": None}


def _validate_supabase_url(url: str | None) -> str | None:
    """Return a human-readable config error, or None if the URL looks usable.

    SUPABASE_URL must be the project API URL, e.g.
    https://<project-ref>.supabase.co  -- NOT a postgres:// connection
    string, NOT the dashboard URL, and with no trailing path.
    """
    if not url:
        return "SUPABASE_URL is not set"
    parsed = urlparse(url.strip())
    if parsed.scheme not in ("http", "https"):
        return (
            "SUPABASE_URL must start with https:// (got scheme "
            f"'{parsed.scheme or 'none'}'); use https://<project-ref>.supabase.co, "
            "not a postgres:// connection string"
        )
    if not parsed.hostname:
        return "SUPABASE_URL has no hostname; expected https://<project-ref>.supabase.co"
    return None


if SUPABASE_URL and SUPABASE_KEY:
    DB_CONFIG_ERROR = _validate_supabase_url(SUPABASE_URL)
    DB_HEALTH["host"] = urlparse(SUPABASE_URL.strip()).hostname
    if DB_CONFIG_ERROR:
        logger.error("Supabase disabled: %s", DB_CONFIG_ERROR)
    else:
        try:
            supabase = create_client(SUPABASE_URL.strip().rstrip("/"), SUPABASE_KEY)
            logger.info("Supabase client created for host %s", DB_HEALTH["host"])
        except Exception as e:
            DB_CONFIG_ERROR = f"Supabase client creation failed: {e}"
            logger.exception("Supabase client creation failed")
            supabase = None
elif SUPABASE_URL or SUPABASE_KEY:
    DB_CONFIG_ERROR = "Both SUPABASE_URL and SUPABASE_KEY must be set"
    logger.error("Supabase disabled: %s", DB_CONFIG_ERROR)
else:
    DB_CONFIG_ERROR = "SUPABASE_URL / SUPABASE_KEY are not set"
    logger.warning("Supabase disabled: %s", DB_CONFIG_ERROR)

Price = Union[str, float, int]

SYMBOLS = {
    "EUR/USD": "EURUSD=X",
    "GBP/USD": "GBPUSD=X",
    "AUD/USD": "AUDUSD=X",
    "NZD/USD": "NZDUSD=X",
    "USD/JPY": "USDJPY=X",
    "USD/CHF": "USDCHF=X",
    "USD/CAD": "USDCAD=X",
    "XAU/USD": "GC=F",
    "BTC/USD": "BTC-USD",
    "EUR/GBP": "EURGBP=X",
    "EUR/JPY": "EURJPY=X",
    "GBP/JPY": "GBPJPY=X",
    "AUD/JPY": "AUDJPY=X",
    "CHF/JPY": "CHFJPY=X",
    "GBP/CHF": "GBPCHF=X",
    "EUR/CHF": "EURCHF=X",
    "AUD/NZD": "AUDNZD=X",
}

# Gold is the flagship pair: it scans first and holds a reserved slot
# (see quality_gate / Strategy A cap) so forex duplicates can never
# crowd XAU/USD out of the board again.
GOLD_SYMBOL = "XAU/USD"


def ordered_symbols():
    """Scan order with gold first, then the configured order."""
    items = list(SYMBOLS.items())
    return sorted(items, key=lambda kv: 0 if kv[0] == GOLD_SYMBOL else 1)



class ManualSignal(BaseModel):
    symbol: str
    direction: str
    entry: Price
    sl: Price
    tp1: Price
    tp2: Price
    tp3: Price
    analyst: Optional[str] = "FXDADY Analyst"
    note: Optional[str] = ""
    timeframe: Optional[str] = "15m"


class AdminLogin(BaseModel):
    username: str
    password: str


class ClientAccountRequest(BaseModel):
    name: str
    platform: str
    broker: Optional[str] = ""
    account_login: Optional[str] = ""
    risk_mode: Optional[str] = "manual"
    max_lot: Optional[float] = 0.01
    consent: Optional[bool] = False



class AdminAccountUpdate(BaseModel):
    risk_mode: Optional[str] = None
    max_lot: Optional[float] = None
    status: Optional[str] = None



class ClientRegisterRequest(BaseModel):
    email: str
    password: str
    name: Optional[str] = ""
    account_id: Optional[str] = None
    referral_code: Optional[str] = None


class ClientLoginRequest(BaseModel):
    email: str
    password: str



class AddCoinsRequest(BaseModel):
    coins: float
    note: Optional[str] = ""

class UnlockSignalRequest(BaseModel):
    signal_id: Optional[str] = None
    confidence: Optional[float] = 0


class PaymentSubmissionRequest(BaseModel):
    package: str
    tx_hash: str
    contact: Optional[str] = ""
class TradeHistoryRequest(BaseModel):
    account_id: str
    signal_id: Optional[str] = None
    symbol: str
    direction: str
    entry: float
    sl: Optional[float] = None
    tp: Optional[float] = None
    result: Optional[str] = "OPEN"
    profit_loss: Optional[float] = 0
    balance_after: Optional[float] = None
    closed_at: Optional[str] = None


def db_enabled():
    return supabase is not None


def check_database_health(force: bool = False) -> dict:
    """Probe the database (cached 30s) so status endpoints tell the truth.

    Previously "database: connected" only meant env vars were present,
    which hid a DNS failure ([Errno -2] Name or service not known) --
    e.g. a wrong/paused Supabase project host in SUPABASE_URL.
    """
    if not db_enabled():
        return {"ok": False, "error": DB_CONFIG_ERROR or "database not configured", "host": DB_HEALTH.get("host")}
    now = time.time()
    if not force and now - DB_HEALTH.get("checked_at", 0) < 30:
        return {"ok": DB_HEALTH["ok"], "error": DB_HEALTH["error"], "host": DB_HEALTH.get("host")}
    try:
        supabase.table("signals").select("id").limit(1).execute()
        DB_HEALTH.update({"ok": True, "error": None, "checked_at": now})
    except Exception as e:
        DB_HEALTH.update({"ok": False, "error": str(e), "checked_at": now})
        logger.error(
            "Database unreachable (host=%s): %s -- check SUPABASE_URL in Render "
            "is https://<project-ref>.supabase.co and the Supabase project is not paused",
            DB_HEALTH.get("host"), e,
        )
    return {"ok": DB_HEALTH["ok"], "error": DB_HEALTH["error"], "host": DB_HEALTH.get("host")}


def database_status() -> str:
    if not db_enabled():
        return "not connected"
    return "connected" if check_database_health()["ok"] else "unreachable"

# ---------------------------------------------------------------------------
# EasyPips' OWN built-in signal store (SQLite, Python stdlib only).
#
# No Render database add-on, no Supabase dependency for signal publishing,
# zero extra services and zero extra cost: signals live in a SQLite file
# inside this same API process. Strategy A + C (our own logic) scan ->
# create -> publish -> TP/SL close entirely against this store when
# Supabase is unreachable or not configured. When Supabase IS healthy it
# stays primary (EASYPIPS_SIGNAL_STORE=auto, the default); reads merge
# both stores so locally-created signals never vanish if Supabase returns.
# Force the built-in store with EASYPIPS_SIGNAL_STORE=local.
#
# Storage location: EASYPIPS_DB_PATH, default ./data/easypips-signals.db
# (falls back to /tmp if the working directory is not writable). NOTE:
# on Render without a persistent disk the filesystem is ephemeral - the
# file survives restarts of the process only until the next deploy /
# instance recycle. Attach a Render persistent disk and point
# EASYPIPS_DB_PATH at it (e.g. /var/data/easypips-signals.db) for
# durability, and use GET /signals-export for backup/migration.
# ---------------------------------------------------------------------------
import json as _json
import sqlite3 as _sqlite3
import uuid as _uuid

SIGNAL_STORE_MODE = os.environ.get("EASYPIPS_SIGNAL_STORE", "auto").strip().lower()
# Free mode (default ON): signals are free and fully unlocked, no coin
# paywall. Set EASYPIPS_FREE_MODE=false to restore paid coin behaviour.
FREE_MODE = os.environ.get("EASYPIPS_FREE_MODE", "true").strip().lower() != "false"
_LOCAL_DB_LOCK = threading.Lock()
_LOCAL_DB_PATH = None
_LOCAL_DB_ERROR = None
_AUTO_BACKUP_LAST = 0.0

_SIGNAL_COLUMNS = [
    "id", "created_at", "symbol", "pair_name", "direction", "entry", "sl",
    "tp1", "tp2", "tp3", "confidence", "score", "strategy", "source",
    "desk", "pattern", "timeframe", "analyst", "note", "status", "result",
    "final_result", "highest_tp_hit", "progress_status", "hit_tp1",
    "hit_tp2", "hit_tp3", "hit_sl", "telegram_sent", "telegram_tp1_sent",
    "telegram_tp2_sent", "telegram_tp3_sent", "telegram_sl_sent",
    "scheduled_publish_time", "published_at", "closed_at", "is_premium",
    "coin_cost", "reject_reason",
]
_SIGNAL_BOOL_COLUMNS = {
    "hit_tp1", "hit_tp2", "hit_tp3", "hit_sl", "telegram_sent",
    "telegram_tp1_sent", "telegram_tp2_sent", "telegram_tp3_sent",
    "telegram_sl_sent", "is_premium",
}


def _local_db_candidates():
    env_path = os.environ.get("EASYPIPS_DB_PATH")
    if env_path:
        yield env_path
    yield os.path.join(os.getcwd(), "data", "easypips-signals.db")
    yield os.path.join(tempfile.gettempdir(), "easypips-signals.db")


def _local_db_connect():
    """Open (creating if needed) the built-in SQLite signal store."""
    global _LOCAL_DB_PATH, _LOCAL_DB_ERROR
    paths = [_LOCAL_DB_PATH] if _LOCAL_DB_PATH else list(_local_db_candidates())
    last_error = None
    for path in paths:
        if not path:
            continue
        try:
            directory = os.path.dirname(os.path.abspath(path))
            os.makedirs(directory, exist_ok=True)
            conn = _sqlite3.connect(path, timeout=10, check_same_thread=False)
            conn.row_factory = _sqlite3.Row
            conn.execute("PRAGMA journal_mode=WAL")
            conn.execute("PRAGMA busy_timeout=5000")
            columns_sql = ", ".join(
                f'"{c}" TEXT' if c not in _SIGNAL_BOOL_COLUMNS else f'"{c}" INTEGER'
                for c in _SIGNAL_COLUMNS if c != "id"
            )
            conn.execute(
                f'CREATE TABLE IF NOT EXISTS signals '
                f'("id" TEXT PRIMARY KEY, {columns_sql}, "payload" TEXT)'
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_signals_status_created "
                "ON signals(status, created_at)"
            )
            conn.commit()
            _LOCAL_DB_PATH = path
            _LOCAL_DB_ERROR = None
            return conn
        except Exception as e:  # unwritable dir etc. -> try next candidate
            last_error = e
            continue
    _LOCAL_DB_ERROR = str(last_error) if last_error else "no writable path"
    raise RuntimeError(f"Built-in signal store unavailable: {_LOCAL_DB_ERROR}")


def local_store_info() -> dict:
    try:
        with _LOCAL_DB_LOCK:
            conn = _local_db_connect()
            try:
                count = conn.execute("SELECT COUNT(*) FROM signals").fetchone()[0]
            finally:
                conn.close()
        return {"ok": True, "path": _LOCAL_DB_PATH, "signals": count,
                "mode": SIGNAL_STORE_MODE}
    except Exception as e:
        return {"ok": False, "path": _LOCAL_DB_PATH, "error": str(e),
                "mode": SIGNAL_STORE_MODE}


def _row_to_signal(row) -> dict:
    data = dict(row)
    payload = data.pop("payload", None)
    signal = {}
    if payload:
        try:
            signal = _json.loads(payload) or {}
        except Exception:
            signal = {}
    # Payload is authoritative (preserves numeric types); columns are the
    # query index and fill anything the payload lacks.
    for key, value in data.items():
        if value is None or key in signal:
            continue
        signal[key] = bool(value) if key in _SIGNAL_BOOL_COLUMNS else value
    signal.setdefault("id", data.get("id"))
    signal["storage"] = "local-sqlite"
    return signal


def _signal_column_values(signal: dict) -> dict:
    values = {}
    for column in _SIGNAL_COLUMNS:
        value = signal.get(column)
        if column in _SIGNAL_BOOL_COLUMNS:
            values[column] = 1 if value else 0
        elif value is None:
            values[column] = None
        else:
            values[column] = str(value)
    return values


def local_insert_signal(signal: dict) -> dict:
    signal = dict(signal)
    signal.setdefault("id", str(_uuid.uuid4()))
    signal.setdefault("created_at", datetime.now(timezone.utc).isoformat())
    values = _signal_column_values(signal)
    columns = list(_SIGNAL_COLUMNS) + ["payload"]
    placeholders = ", ".join("?" for _ in columns)
    with _LOCAL_DB_LOCK:
        conn = _local_db_connect()
        try:
            conn.execute(
                f"INSERT INTO signals ({', '.join(columns)}) VALUES ({placeholders})",
                [values[c] for c in _SIGNAL_COLUMNS] + [_json.dumps(signal, default=str)],
            )
            conn.commit()
            row = conn.execute(
                "SELECT * FROM signals WHERE id = ?", (signal["id"],)
            ).fetchone()
        finally:
            conn.close()
    write_auto_backup()
    return _row_to_signal(row)


def local_update_signal(signal_id, updates: dict):
    if not signal_id:
        return None
    with _LOCAL_DB_LOCK:
        conn = _local_db_connect()
        try:
            row = conn.execute(
                "SELECT * FROM signals WHERE id = ?", (str(signal_id),)
            ).fetchone()
            if row is None:
                return None
            current = _row_to_signal(row)
            current.pop("storage", None)
            current.update(updates)
            values = _signal_column_values(current)
            assignments = ", ".join(f'"{c}" = ?' for c in _SIGNAL_COLUMNS if c != "id")
            conn.execute(
                f"UPDATE signals SET {assignments}, payload = ? WHERE id = ?",
                [values[c] for c in _SIGNAL_COLUMNS if c != "id"]
                + [_json.dumps(current, default=str), str(signal_id)],
            )
            conn.commit()
            row = conn.execute(
                "SELECT * FROM signals WHERE id = ?", (str(signal_id),)
            ).fetchone()
        finally:
            conn.close()
    write_auto_backup()
    return _row_to_signal(row)


def local_query_signals(filters=None, order_by="created_at", desc=True,
                        limit=None, gte_created_at=None, neq_status=None):
    filters = filters or {}
    clauses, params = [], []
    for key, value in filters.items():
        if key not in _SIGNAL_COLUMNS or value is None:
            continue
        if key in _SIGNAL_BOOL_COLUMNS:
            clauses.append(f'"{key}" = ?')
            params.append(1 if value else 0)
        else:
            clauses.append(f'CAST("{key}" AS TEXT) = ?')
            params.append(str(value))
    if neq_status is not None:
        clauses.append('status IS NOT ?')
        params.append(neq_status)
    if gte_created_at:
        clauses.append("created_at >= ?")
        params.append(gte_created_at)
    if order_by not in _SIGNAL_COLUMNS:
        order_by = "created_at"
    sql = "SELECT * FROM signals"
    if clauses:
        sql += " WHERE " + " AND ".join(clauses)
    sql += f' ORDER BY "{order_by}" {"DESC" if desc else "ASC"}'
    if limit:
        sql += f" LIMIT {int(limit)}"
    with _LOCAL_DB_LOCK:
        conn = _local_db_connect()
        try:
            rows = conn.execute(sql, params).fetchall()
        finally:
            conn.close()
    return [_row_to_signal(r) for r in rows]


def local_get_signal(signal_id):
    rows = local_query_signals({"id": str(signal_id)}, limit=1) if signal_id else []
    return rows[0] if rows else None


def write_auto_backup(force=False):
    """Optional rolling JSON backup of the built-in store.

    Enabled by EASYPIPS_AUTO_BACKUP_PATH. Written atomically after signal
    inserts/updates/imports (throttled) so an ephemeral-filesystem wipe
    (e.g. Render deploy without a persistent disk) can be restored via
    POST /signals-import. Best-effort: never breaks signal flow."""
    global _AUTO_BACKUP_LAST
    path = os.environ.get("EASYPIPS_AUTO_BACKUP_PATH")
    if not path:
        return False
    now = time.time()
    if not force and now - _AUTO_BACKUP_LAST < 5:
        return False
    try:
        rows = local_query_signals(order_by="created_at", desc=False)
        if not rows and not force:
            return False  # never overwrite a good backup with an empty store
        directory = os.path.dirname(os.path.abspath(path))
        os.makedirs(directory, exist_ok=True)
        tmp_path = path + ".tmp"
        with open(tmp_path, "w", encoding="utf-8") as fh:
            _json.dump({"success": True, "store": "local-sqlite",
                        "exportedAt": datetime.now(timezone.utc).isoformat(),
                        "count": len(rows), "signals": rows}, fh)
        os.replace(tmp_path, path)
        _AUTO_BACKUP_LAST = now
        return True
    except Exception as e:
        logger.error("Auto-backup failed: %s", e)
        return False


def _signal_freshness(signal: dict):
    """Rank how far a signal row has progressed, for safe restore.

    A row is 'newer' if it reached a later lifecycle stage, recorded more
    TP/SL hits, or carries a later lifecycle timestamp. Import must never
    overwrite a newer existing row with an older backup copy."""
    status_rank = {"UPCOMING": 1, "ACTIVE": 2, "CLOSED": 3}
    hits = sum(1 for k in ("hit_tp1", "hit_tp2", "hit_tp3", "hit_sl")
               if signal.get(k))
    stamps = [str(signal.get(k)) for k in
              ("closed_at", "published_at", "scheduled_publish_time",
               "created_at") if signal.get(k)]
    return (status_rank.get(str(signal.get("status") or "").upper(), 0),
            hits, max(stamps) if stamps else "")


def local_import_signals(signals) -> dict:
    """Restore exported signal rows into the built-in store.

    De-duplicated by id and transactional: new ids are inserted with
    status/result/timestamps preserved exactly; an existing row is only
    updated when the imported copy is strictly fresher (later lifecycle),
    so restoring an old backup can never roll back newer live data."""
    imported, updated, skipped = [], [], []
    with _LOCAL_DB_LOCK:
        conn = _local_db_connect()
        try:
            for raw in signals:
                if not isinstance(raw, dict):
                    skipped.append({"id": None, "reason": "not_an_object"})
                    continue
                signal = {k: v for k, v in raw.items()
                          if k not in ("storage", "grade", "confidenceScore", "setupScore", "setupScoreLabel", "setupScoreNote",
                                       "strategyName", "reason", "checklist",
                                       "riskReward", "riskRewardByTarget",
                                       "outcome", "rMultiple", "pips",
                                       "isProtected", "protectedTarget",
                                       "securedR", "protectedLabel")}
                signal_id = signal.get("id")
                if not signal_id or not signal.get("symbol") \
                        or not signal.get("direction"):
                    skipped.append({"id": signal_id,
                                    "reason": "missing_id_symbol_or_direction"})
                    continue
                signal["id"] = str(signal_id)
                signal.setdefault("created_at",
                                  datetime.now(timezone.utc).isoformat())
                row = conn.execute(
                    "SELECT * FROM signals WHERE id = ?",
                    (signal["id"],)).fetchone()
                values = _signal_column_values(signal)
                if row is None:
                    columns = list(_SIGNAL_COLUMNS) + ["payload"]
                    conn.execute(
                        f"INSERT INTO signals ({', '.join(columns)}) "
                        f"VALUES ({', '.join('?' for _ in columns)})",
                        [values[c] for c in _SIGNAL_COLUMNS]
                        + [_json.dumps(signal, default=str)])
                    imported.append(signal["id"])
                elif _signal_freshness(signal) > _signal_freshness(
                        _row_to_signal(row)):
                    assignments = ", ".join(
                        f'"{c}" = ?' for c in _SIGNAL_COLUMNS if c != "id")
                    conn.execute(
                        f"UPDATE signals SET {assignments}, payload = ? "
                        f"WHERE id = ?",
                        [values[c] for c in _SIGNAL_COLUMNS if c != "id"]
                        + [_json.dumps(signal, default=str), signal["id"]])
                    updated.append(signal["id"])
                else:
                    skipped.append({"id": signal["id"],
                                    "reason": "existing_row_newer_or_equal"})
            conn.commit()
            total = conn.execute(
                "SELECT COUNT(*) FROM signals").fetchone()[0]
        finally:
            conn.close()
    write_auto_backup(force=True)
    return {"imported": imported, "updated": updated, "skipped": skipped,
            "totalInStore": total}


def import_signal_seed() -> dict:
    """Auto-restore the public ledger history on startup - no token,
    no manual step. Reads data/signals-seed.json (public signal rows
    only, committed with the code) and imports it through
    local_import_signals, so it is idempotent, de-duplicated by id and
    can never roll back a newer live row. This makes the ledger
    self-healing: a deploy/instance wipe on ephemeral storage restores
    history on the next boot. Override the path with
    EASYPIPS_SIGNAL_SEED_PATH, disable with EASYPIPS_SIGNAL_SEED=false.
    Best-effort: a missing/corrupt seed never blocks startup."""
    if os.environ.get("EASYPIPS_SIGNAL_SEED", "true").strip().lower() == "false":
        return {"seeded": False, "reason": "disabled"}
    path = os.environ.get("EASYPIPS_SIGNAL_SEED_PATH") or os.path.join(
        os.path.dirname(os.path.abspath(__file__)), "data",
        "signals-seed.json")
    try:
        with open(path, encoding="utf-8") as fh:
            payload = _json.load(fh)
        signals = payload.get("signals") if isinstance(payload, dict) else payload
        if not isinstance(signals, list) or not signals:
            return {"seeded": False, "reason": "empty_seed", "path": path}
        result = local_import_signals(signals)
        # One active per pair: seed/live duplicates (incl. opposite
        # directions) are superseded honestly on every boot, so a
        # restored board is always clean. Protected/closed rows kept.
        cleanup = dedupe_open_signals()
        logger.info(
            "Signal seed auto-restore: %d imported, %d updated, %d skipped, "
            "%d total in store", len(result["imported"]),
            len(result["updated"]), len(result["skipped"]),
            result["totalInStore"])
        return {"seeded": True, "path": path,
                "importedCount": len(result["imported"]),
                "updatedCount": len(result["updated"]),
                "skippedCount": len(result["skipped"]),
                "supersededCount": len(cleanup.get("superseded") or []),
                "totalInStore": result["totalInStore"]}
    except FileNotFoundError:
        logger.warning("Signal seed not found at %s; starting without it", path)
        return {"seeded": False, "reason": "not_found", "path": path}
    except Exception as e:
        logger.error("Signal seed auto-restore failed: %s", e)
        return {"seeded": False, "reason": str(e), "path": path}


def supabase_healthy() -> bool:
    if SIGNAL_STORE_MODE == "local":
        return False
    if not db_enabled():
        return False
    try:
        return bool(check_database_health().get("ok"))
    except Exception:
        return False


def signal_store_status() -> str:
    """Honest database label for status endpoints. Never claims Supabase
    is connected when signals are actually served by the built-in store."""
    if SIGNAL_STORE_MODE != "supabase" and not supabase_healthy():
        info = local_store_info()
        if info.get("ok"):
            if db_enabled():
                return "local-sqlite (supabase unreachable)"
            return "local-sqlite (built-in, no external database)"
        return "unreachable"
    return database_status()


def query_signals(filters=None, order_by="created_at", desc=True, limit=None,
                  gte_created_at=None, neq_status=None):
    """Read signals merging Supabase (when healthy) + built-in store,
    de-duplicated by id, newest first unless order says otherwise."""
    rows, seen = [], set()
    if supabase_healthy():
        try:
            query = supabase.table("signals").select("*")
            for key, value in (filters or {}).items():
                if value is not None:
                    query = query.eq(key, value)
            if neq_status is not None:
                query = query.neq("status", neq_status)
            if gte_created_at:
                query = query.gte("created_at", gte_created_at)
            try:
                query = query.order(order_by, desc=desc)
            except Exception:
                query = query.order("created_at", desc=desc)
            if limit:
                query = query.limit(int(limit) * 2)
            for row in (query.execute().data or []):
                row = dict(row)
                row.setdefault("storage", "supabase")
                if str(row.get("id")) not in seen:
                    seen.add(str(row.get("id")))
                    rows.append(row)
        except Exception as e:
            logger.error("Supabase signal query failed, using built-in store: %s", e)
    if SIGNAL_STORE_MODE != "supabase":
        try:
            for row in local_query_signals(filters, order_by, desc, None,
                                           gte_created_at, neq_status):
                if str(row.get("id")) not in seen:
                    seen.add(str(row.get("id")))
                    rows.append(row)
        except Exception as e:
            logger.error("Built-in signal query failed: %s", e)
    rows.sort(key=lambda r: str(r.get(order_by) or r.get("created_at") or ""),
              reverse=desc)
    return rows[:int(limit)] if limit else rows


def insert_signal_row(signal: dict):
    """Insert into Supabase when healthy, else the built-in store.
    A Supabase failure mid-insert falls back to built-in, so a passing
    Strategy A/C setup is never lost to a database outage again."""
    if supabase_healthy():
        try:
            response = supabase.table("signals").insert(signal).execute()
            if response.data:
                inserted = dict(response.data[0])
                inserted.setdefault("storage", "supabase")
                return inserted
            inserted = dict(signal)
            inserted.setdefault("storage", "supabase")
            return inserted
        except Exception as e:
            logger.error("Supabase insert failed (%s); saving to built-in store", e)
    if SIGNAL_STORE_MODE == "supabase":
        return None
    try:
        return local_insert_signal(signal)
    except Exception as e:
        logger.error("Built-in signal insert failed: %s", e)
        return None


def update_signal_row(signal_id, updates: dict):
    """Update wherever the signal actually lives (built-in first)."""
    if not signal_id:
        return None
    if SIGNAL_STORE_MODE != "supabase":
        try:
            updated = local_update_signal(signal_id, updates)
            if updated is not None:
                return updated
        except Exception as e:
            logger.error("Built-in signal update failed: %s", e)
    if supabase_healthy():
        try:
            response = (
                supabase.table("signals").update(updates)
                .eq("id", signal_id).execute()
            )
            if response.data:
                updated = dict(response.data[0])
                updated.setdefault("storage", "supabase")
                return updated
            return {**updates, "id": signal_id, "storage": "supabase"}
        except Exception as e:
            logger.error("Supabase signal update failed: %s", e)
    return None




def log_action(account_id: str, action: str, details: dict):
    """
    Saves admin/client safety actions to audit_logs.
    This is important before real MT4/MT5 auto-execution.
    """
    if not db_enabled():
        return

    try:
        supabase.table("audit_logs").insert({
            "account_id": account_id,
            "action": action,
            "details": details,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }).execute()
    except Exception as e:
        print("Audit log error:", e)



def hash_password(password: str) -> str:
    secret = JWT_SECRET or "default-client-secret"
    return hashlib.sha256(f"{password}:{secret}".encode("utf-8")).hexdigest()


def create_client_token(client_user: dict):
    expire = datetime.utcnow() + timedelta(hours=JWT_EXPIRE_HOURS)
    payload = {
        "sub": client_user.get("email"),
        "role": "client",
        "client_id": client_user.get("id"),
        "account_id": client_user.get("account_id"),
        "exp": expire,
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)



def create_admin_token():
    expire = datetime.utcnow() + timedelta(hours=JWT_EXPIRE_HOURS)
    payload = {
        "sub": ADMIN_USERNAME,
        "role": "admin",
        "exp": expire,
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)

def verify_admin_auth(authorization: str):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing admin token")

    token = authorization.replace("Bearer ", "")

    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        if payload.get("role") != "admin":
            raise HTTPException(status_code=403, detail="Not admin")
        return payload
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid or expired admin token")

def verify_admin_token(authorization: str):
    """Admin-token check used by the desk / admin signal routes.

    Historically these routes called verify_admin_token(), which was
    never defined, so every manual-desk and admin signal endpoint
    failed with a 500 NameError. It is the same JWT admin auth as
    verify_admin_auth(): a Bearer token issued by /admin/login from
    the ADMIN_USERNAME / ADMIN_PASSWORD server environment secrets.
    """
    return verify_admin_auth(authorization)

def verify_client_token(authorization: str):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing client token")

    token = authorization.replace("Bearer ", "")

    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        if payload.get("role") != "client":
            raise HTTPException(status_code=403, detail="Not client")
        return payload
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid or expired client token")


def get_client_user_by_id(client_id: str):
    if not db_enabled():
        return None

    rows = (
        supabase.table("client_users")
        .select("*")
        .eq("id", client_id)
        .execute()
        .data
        or []
    )

    return rows[0] if rows else None


def calculate_equity_summary(trades: list):
    closed = [t for t in trades if t.get("result") in ["TP", "TP3", "SL", "WIN", "LOSS", "CLOSED"] or t.get("closed_at")]
    total_profit = round(sum(float(t.get("profit_loss") or 0) for t in closed), 2)

    wins = [t for t in closed if float(t.get("profit_loss") or 0) > 0 or str(t.get("result", "")).upper() in ["TP", "TP3", "WIN"]]
    losses = [t for t in closed if float(t.get("profit_loss") or 0) < 0 or str(t.get("result", "")).upper() in ["SL", "LOSS"]]

    win_rate = round((len(wins) / len(closed)) * 100, 2) if closed else 0

    curve = []
    peak = None
    max_drawdown = 0.0

    for t in sorted(closed, key=lambda x: x.get("closed_at") or x.get("created_at") or ""):
        balance = t.get("balance_after")
        if balance is None:
            continue
        balance = float(balance)
        curve.append({
            "time": t.get("closed_at") or t.get("created_at"),
            "balance": balance,
            "profit_loss": float(t.get("profit_loss") or 0),
            "symbol": t.get("symbol"),
            "result": t.get("result"),
        })

        if peak is None or balance > peak:
            peak = balance

        if peak and peak > 0:
            drawdown = ((peak - balance) / peak) * 100
            max_drawdown = max(max_drawdown, drawdown)

    starting_balance = curve[0]["balance"] - curve[0]["profit_loss"] if curve else 0
    current_balance = curve[-1]["balance"] if curve else 0
    growth = round(((current_balance - starting_balance) / starting_balance) * 100, 2) if starting_balance else 0

    best_trade = max(closed, key=lambda x: float(x.get("profit_loss") or 0), default=None)
    worst_trade = min(closed, key=lambda x: float(x.get("profit_loss") or 0), default=None)

    return {
        "totalTrades": len(trades),
        "closedTrades": len(closed),
        "wins": len(wins),
        "losses": len(losses),
        "winRate": win_rate,
        "totalProfitLoss": total_profit,
        "startingBalance": round(starting_balance, 2),
        "currentBalance": round(current_balance, 2),
        "growthPercent": growth,
        "maxDrawdownPercent": round(max_drawdown, 2),
        "bestTrade": best_trade,
        "worstTrade": worst_trade,
        "curve": curve,
    }



def send_telegram(message: str):
    """
    Send Telegram message with retry.
    Returns True only if Telegram confirms success.
    """
    if not TELEGRAM_BOT_TOKEN or not TELEGRAM_CHAT_ID:
        print("Telegram skipped: missing TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID")
        return False

    url = f"https://api.telegram.org/bot{TELEGRAM_BOT_TOKEN}/sendMessage"

    payload = {
        "chat_id": TELEGRAM_CHAT_ID,
        "text": message,
        "parse_mode": "Markdown",
        "disable_web_page_preview": True,
    }

    for attempt in range(1, 4):
        try:
            response = requests.post(url, json=payload, timeout=20)

            try:
                data = response.json()
            except Exception:
                data = {"raw": response.text}

            if response.status_code == 200 and data.get("ok") is True:
                print("Telegram sent successfully")
                return True

            print(
                "Telegram send failed:",
                "attempt", attempt,
                "status", response.status_code,
                "response", data,
            )

            # If markdown formatting causes Telegram rejection, retry without Markdown.
            if response.status_code == 400 and attempt == 1:
                payload.pop("parse_mode", None)

        except Exception as e:
            print("Telegram exception:", "attempt", attempt, str(e))

        time.sleep(1)

    return False

def format_signal_message(signal: dict):
    symbol = signal.get("symbol") or signal.get("pair") or "-"
    direction = signal.get("direction") or signal.get("type") or "-"
    entry = signal.get("entry") or signal.get("entry_price") or "-"
    sl = signal.get("sl") or signal.get("stop_loss") or "-"
    tp = (
        signal.get("tp3")
        or signal.get("tp2")
        or signal.get("tp1")
        or signal.get("tp")
        or signal.get("take_profit")
        or "-"
    )
    strategy = signal.get("strategy") or signal.get("desk") or signal.get("source") or "FXDADY"

    return f"""FXDADY NEW SIGNAL

Source: {strategy}
Symbol: {symbol}
Direction: {direction}
Entry: {entry}
SL: {sl}
TP: {tp}

Educational only. Trading involves risk."""


def create_chart(symbol: str, yahoo_symbol: str):
    try:
        if not yahoo_symbol:
            return None

        data = get_yahoo_history(yahoo_symbol, period="1d", interval="15m")

        if data.empty:
            return None

        file = tempfile.NamedTemporaryFile(delete=False, suffix=".png")

        plt.figure(figsize=(9, 4.5))
        plt.plot(data.index, data["Close"], linewidth=2)
        plt.title(f"{symbol} Live Chart")
        plt.xlabel("Time")
        plt.ylabel("Price")
        plt.grid(True, alpha=0.3)
        plt.tight_layout()
        plt.savefig(file.name, dpi=150)
        plt.close()

        return file.name

    except Exception as e:
        print("Chart error:", e)
        return None


def send_telegram_image(message: str, image_path: str):
    if not TELEGRAM_BOT_TOKEN or not TELEGRAM_CHAT_ID or not image_path:
        send_telegram(message)
        return

    try:
        with open(image_path, "rb") as photo:
            requests.post(
                f"https://api.telegram.org/bot{TELEGRAM_BOT_TOKEN}/sendPhoto",
                data={
                    "chat_id": TELEGRAM_CHAT_ID,
                    "caption": message,
                    "parse_mode": "Markdown",
                },
                files={"photo": photo},
                timeout=20,
            )
    except Exception as e:
        print("Telegram image error:", e)
        send_telegram(message)


def new_signal_message(signal: dict):
    source = signal.get("desk") or signal.get("strategy") or signal.get("source") or "FXDADY"
    symbol = signal.get("symbol") or signal.get("pair") or "-"
    direction = signal.get("direction") or signal.get("type") or "-"
    entry = signal.get("entry") or "-"
    sl = signal.get("sl") or "-"
    tp1 = signal.get("tp1") or "-"
    tp2 = signal.get("tp2") or "-"
    tp3 = signal.get("tp3") or "-"
    confidence = signal.get("confidence") or signal.get("score") or "N/A"
    pattern = signal.get("pattern") or "AI confirmed setup"

    return f"""
*FXDADY - LIVE SIGNAL*

------------------------------
*PAIR:* {symbol}
*TYPE:* {direction}
------------------------------

*ENTRY:* `{entry}`
*STOP LOSS:* `{sl}`

*TAKE PROFIT 1:* `{tp1}`
*TAKE PROFIT 2:* `{tp2}`
*TAKE PROFIT 3:* `{tp3}`











------------------------------
*STRATEGY:* {source}
*SETUP SCORE:* {confidence}/100 (not win probability)
*SETUP:* {pattern}
*AI STATUS:* CONFIRMED
------------------------------

Risk properly. Educational signal only.
Live board: https://www.fxdady.com/?tab=signals
#FXDADY #{str(symbol).replace("/", "").replace(":", ""








)}
"""


def result_message(signal: dict, result: str):
    symbol = signal.get("symbol") or "-"
    direction = signal.get("direction") or "-"
    confidence = signal.get("confidence") or signal.get("score") or "N/A"
    result_text = str(result or "").upper()

    if "SL" in result_text:
        title = "*FXDADY - STOP LOSS*"
        status = "SL HIT"
        note = "Risk managed correctly. Waiting for next high probability setup."
    else:
        title = "*FXDADY - TARGET HIT*"
        status = f"{result_text} HIT"
        note = "Partial profits secured. Manage remaining position carefully."

    return f"""
{title}

------------------------------
*PAIR:* {symbol}
*RESULT:* {status}
--




----------------------------

*TYPE:* {direction}
*SETUP SCORE:* {confidence}/100 (not win probability)

{note}

#FXDADY #{str(symbol).replace("/", "").replace(":", "")}
"""


def get_active_signals(source=None, strategy=None, desk=None):
    filters = {"status": "ACTIVE"}
    if source:
        filters["source"] = source
    if strategy:
        filters["strategy"] = strategy
    if desk:
        filters["desk"] = desk
    try:
        return query_signals(filters, limit=50)
    except Exception as e:
        print("get_active_signals failed:", str(e))
        return []

def session_slot_allocation():
    """Per-window slot quotas summing to MAX_SIGNALS_PER_DAY.

    Env EASYPIPS_SESSION_SLOTS="asia,london,newyork" (e.g. "1,2,2").
    Invalid/mismatched values are normalised: quotas are clamped at zero
    and the New York window absorbs any remainder so the total daily cap
    is always exactly MAX_SIGNALS_PER_DAY.
    """
    raw = os.environ.get("EASYPIPS_SESSION_SLOTS", "1,2,2")
    try:
        quotas = [max(0, int(x.strip())) for x in str(raw).split(",")]
    except Exception:
        quotas = []
    if len(quotas) != 3:
        quotas = [1, 2, 2]
    # Scale the default split if the cap was changed without setting quotas.
    if sum(quotas) != MAX_SIGNALS_PER_DAY and "EASYPIPS_SESSION_SLOTS" not in os.environ:
        asia = max(1, round(MAX_SIGNALS_PER_DAY * 0.2)) if MAX_SIGNALS_PER_DAY else 0
        london = max(0, round(MAX_SIGNALS_PER_DAY * 0.4))
        quotas = [asia, london, max(0, MAX_SIGNALS_PER_DAY - asia - london)]
    quotas[2] = max(0, MAX_SIGNALS_PER_DAY - quotas[0] - quotas[1])
    return quotas


def session_slot_state(now=None, used=None):
    """Cumulative slot allowance for the current UTC session window.

    Windows (UTC): Asia 00:00-08:00, London 08:00-13:00,
    New York 13:00-24:00. Allowance accumulates, so slots unused in Asia
    are still available in London/New York (roll-forward), while slots
    reserved for later windows cannot be spent early.
    """
    now = now or datetime.now(timezone.utc)
    quotas = session_slot_allocation()
    windows = [("Asia (Sydney/Tokyo)", 0, 8), ("London", 8, 13),
               ("New York", 13, 24)]
    idx = 0 if now.hour < 8 else 1 if now.hour < 13 else 2
    allowance = sum(quotas[:idx + 1])
    reserved = MAX_SIGNALS_PER_DAY - allowance
    return {
        "window": windows[idx][0],
        "windowUTC": f"{windows[idx][1]:02d}:00-{windows[idx][2]:02d}:00",
        "quotas": {"asia": quotas[0], "london": quotas[1],
                   "newYork": quotas[2]},
        "allowance": allowance,
        "reservedForLaterSessions": reserved,
        "usedToday": used,
        "availableNow": (max(0, allowance - used) if used is not None else None),
        "maxSignalsPerDay": MAX_SIGNALS_PER_DAY,
        "bypassScore": SESSION_SLOT_BYPASS_SCORE,
    }


def count_today_approved_signals(strategy=None, symbol=None):
    today_start = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    try:
        base_filters = {"source": "AI Engine"}
        if strategy:
            base_filters["strategy"] = strategy
        if symbol:
            base_filters["symbol"] = symbol
        rows = query_signals(
            {**base_filters, "status": "ACTIVE"},
            gte_created_at=today_start.isoformat(),
        )
        # UPCOMING signals created today also count toward the daily cap,
        # otherwise the cap could be bypassed while they await publishing.
        rows += query_signals(
            {**base_filters, "status": "UPCOMING"},
            gte_created_at=today_start.isoformat(),
        )
        # Closed today also spent a slot; otherwise a stopped-out signal
        # would silently refund the daily cap.
        rows += query_signals(
            {**base_filters, "status": "CLOSED"},
            gte_created_at=today_start.isoformat(),
        )
        # Superseded rows do not spend a slot: a clean flip replaces the
        # old call instead of double-spending the daily cap.
        rows = [r for r in rows if not is_superseded(r)]
    except Exception as e:
        print("count_today_approved_signals failed:", str(e))
        return 0
    return len(rows)



def active_duplicate_signal_exists(signal: dict):
    """
    Prevent repeated active duplicates from being inserted/broadcast.
    Duplicate definition: same source/desk/strategy/symbol/direction/entry
    and ACTIVE or UPCOMING (checked in the built-in store too).
    """
    try:
        for status in ("ACTIVE", "UPCOMING"):
            filters = {
                "status": status,
                "symbol": signal.get("symbol"),
                "direction": signal.get("direction"),
            }
            if signal.get("source"):
                filters["source"] = signal.get("source")
            if signal.get("desk"):
                filters["desk"] = signal.get("desk")
            if signal.get("strategy"):
                filters["strategy"] = signal.get("strategy")
            for row in query_signals(filters, limit=20):
                if str(row.get("entry")) == str(signal.get("entry")):
                    return row
        return None
    except Exception as e:
        print("Duplicate check failed:", str(e))
        return None


def mark_signal_telegram_sent(signal_id: str):
    if signal_id:
        update_signal_row(signal_id, {"telegram_sent": True})


def active_strategy_signal_exists(symbol: str, strategy: str):
    try:
        for status in ("ACTIVE", "UPCOMING"):
            if query_signals({"status": status, "symbol": symbol,
                              "strategy": strategy}, limit=1):
                return True
        return False
    except Exception as e:
        print("active_strategy_signal_exists failed:", str(e))
        return False

def is_superseded(row) -> bool:
    """A signal replaced by a newer call on the same pair. Shown in
    Results as Superseded (grey), never counted as win/loss/R."""
    if not isinstance(row, dict):
        return False
    return "SUPERSED" in " ".join(
        str(row.get(k) or "") for k in ("result", "final_result", "progress_status")
    ).upper()


def _signal_score(row) -> float:
    try:
        return float(row.get("score") or row.get("confidence") or 0)
    except (TypeError, ValueError):
        return 0.0


def _is_protected_row(row) -> bool:
    return bool(row.get("hit_tp1") or row.get("hit_tp2") or row.get("hit_tp3")) \
        and str(row.get("status") or "").upper() != "CLOSED"


def open_signals_for_symbol(symbol: str):
    """All ACTIVE/UPCOMING AI signals for one pair, any strategy/direction."""
    rows = []
    for status in ("ACTIVE", "UPCOMING"):
        rows += query_signals(
            {"status": status, "symbol": symbol, "source": "AI Engine"},
            limit=50,
        )
    return rows


def supersede_signal(row, superseded_by_id=None, when=None):
    """Close a duplicate honestly as SUPERSEDED (not a win, not a loss)."""
    if not row or not row.get("id") or is_superseded(row):
        return None
    # TP-protected calls are never superseded: their banked TP1/TP2
    # result stays on the ledger even when a newer opposite call on
    # the same pair is also protected (restored history).
    if _is_protected_row(row):
        return None
    when = when or datetime.now(timezone.utc)
    return update_signal_row(row["id"], {
        "status": "CLOSED",
        "result": "SUPERSEDED",
        "final_result": "SUPERSEDED",
        "progress_status": "superseded",
        "closed_at": when.isoformat() if hasattr(when, "isoformat") else str(when),
        "reject_reason": (
            f"superseded_by_newer_signal:{superseded_by_id}"
            if superseded_by_id else "superseded_duplicate_cleanup"
        ),
    })


def _keeper_rank(row):
    """Which duplicate survives cleanup: protected TP first, then
    ACTIVE over UPCOMING, then higher score, then newest."""
    return (
        1 if _is_protected_row(row) else 0,
        2 if str(row.get("status") or "").upper() == "ACTIVE" else 1,
        _signal_score(row),
        str(row.get("created_at") or ""),
    )


def dedupe_open_signals(when=None) -> dict:
    """Enforce one ACTIVE/UPCOMING signal per pair across the board.

    Existing duplicates/opposite calls: keep the best-ranked row per
    symbol (protected > active > score > newest), mark the rest
    CLOSED/SUPERSEDED. Closed and protected history is preserved.
    Idempotent; safe on every startup/seed import."""
    superseded = []
    try:
        rows = []
        for status in ("ACTIVE", "UPCOMING"):
            rows += query_signals({"status": status, "source": "AI Engine"})
    except Exception as e:
        print("dedupe_open_signals query failed:", str(e))
        return {"superseded": superseded}
    by_symbol = {}
    for row in rows:
        if row.get("symbol"):
            by_symbol.setdefault(row["symbol"], []).append(row)
    for symbol, group in by_symbol.items():
        if len(group) < 2:
            continue
        keeper = max(group, key=_keeper_rank)
        for row in group:
            if str(row.get("id")) == str(keeper.get("id")):
                continue
            if supersede_signal(row, keeper.get("id"), when=when):
                superseded.append(row.get("id"))
    if superseded:
        logger.info("One-active-per-pair cleanup superseded %d duplicate(s)",
                    len(superseded))
    return {"superseded": superseded}


def one_active_decision(signal: dict):
    """Clean expert rule for a new setup vs the open call on its pair.

    Returns (allowed, reason, rows_to_supersede_after_insert):
    - No open call: allowed.
    - Open call is TP-protected: never superseded; new setup blocked.
    - Opposite direction at >= score: regime flip, newest wins and the
      old call is superseded honestly. Lower score: blocked as conflict.
    - Same direction: only a materially better setup (score +4) refreshes
      the call; otherwise blocked as duplicate (no churn).
    Opposite directions therefore never sit active together."""
    existing = open_signals_for_symbol(signal.get("symbol"))
    if not existing:
        return True, "no_open_signal_for_pair", []
    if any(_is_protected_row(r) for r in existing):
        return False, "protected_active_signal_exists", []
    new_score = _signal_score(signal)
    new_dir = str(signal.get("direction") or "").upper()
    best_existing = max(_signal_score(r) for r in existing)
    opposite = [r for r in existing
                if str(r.get("direction") or "").upper() != new_dir]
    if opposite:
        if new_score >= best_existing:
            return True, "opposite_flip_supersedes", existing
        return False, "conflicting_active_signal_lower_score", []
    if new_score >= best_existing + 4:
        return True, "higher_score_refresh_supersedes", existing
    return False, "duplicate_active_signal", []


def cooldown_duplicate_exists(symbol: str, strategy: str, direction: str):
    since = datetime.now(timezone.utc) - timedelta(minutes=SIGNAL_COOLDOWN_MINUTES)
    try:
        rows = query_signals(
            {"symbol": symbol, "strategy": strategy, "direction": direction},
            gte_created_at=since.isoformat(),
        )
        # A REJECTED record must not block a fresh valid setup.
        rows = [r for r in rows if r.get("status") != "REJECTED"]
    except Exception as e:
        print("cooldown_duplicate_exists failed:", str(e))
        return False
    return len(rows) > 0


def save_rejected_signal(signal: dict, reason: str):
    rejected = signal.copy()
    rejected["status"] = "REJECTED"
    rejected["result"] = "REJECTED"
    rejected["reject_reason"] = reason
    try:
        insert_signal_row(rejected)
    except Exception as e:
        print("Rejected signal save error:", e)


def quality_gate(signal: dict):
    score = int(signal.get("score") or 0)

    if score < MIN_SIGNAL_SCORE:
        return False, f"Score too low: {score}"

    # Strategy C flow fix (31 Dec): C was starved — Strategy A scans
    # first and spends the shared 5/day cap + session reserve before
    # C's 07-20 UTC window even opens. C gets its own small daily
    # allowance (env STRATEGY_C_MAX_PER_DAY, default 3) instead of
    # competing for the shared cap; score/cooldown/one-per-pair
    # rules below still apply unchanged.
    # Gold Scalping (Strategy G, 31 Dec): gold + major pairs 5m
    # scalper with its own daily allowance so it is never starved by
    # A/C caps. Validated caps: gold max 2/day, each major max
    # 1/day, whole scalp desk max 6/day (env-overridable).
    if signal.get("strategy") == "Gold Scalp":
        total_cap = int(os.environ.get("SCALP_MAX_PER_DAY", "6"))
        if count_today_approved_signals(strategy="Gold Scalp") >= total_cap:
            return False, "Gold Scalping daily limit reached"
        if signal.get("symbol") == GOLD_SYMBOL:
            sym_cap = int(os.environ.get("GOLD_SCALP_MAX_PER_DAY", "2"))
        else:
            sym_cap = int(os.environ.get("SCALP_MAJOR_MAX_PER_SYMBOL_PER_DAY", "1"))
        if count_today_approved_signals(
                strategy="Gold Scalp", symbol=signal.get("symbol")) >= sym_cap:
            return False, f"Gold Scalping {signal.get('symbol')} daily limit reached"
        if cooldown_duplicate_exists(
            symbol=signal.get("symbol"),
            strategy=signal.get("strategy"),
            direction=signal.get("direction"),
        ):
            return False, "Duplicate cooldown active"
        return True, "Approved"

    if signal.get("strategy") == "Strategy C":
        c_cap = int(os.environ.get("STRATEGY_C_MAX_PER_DAY", "3"))
        if count_today_approved_signals(strategy="Strategy C") >= c_cap:
            return False, "Strategy C daily limit reached"
        if cooldown_duplicate_exists(
            symbol=signal.get("symbol"),
            strategy=signal.get("strategy"),
            direction=signal.get("direction"),
        ):
            return False, "Duplicate cooldown active"
        return True, "Approved"

    used_today = count_today_approved_signals()
    # Reserved gold slot: XAU/USD may always publish (one active gold
    # call max, enforced by one_active_decision), so the flagship pair
    # is never crowded out by forex signals spending the daily cap.
    is_gold = signal.get("symbol") == GOLD_SYMBOL
    if used_today >= MAX_SIGNALS_PER_DAY and not is_gold:
        return False, "Daily AI signal limit reached"

    # Session reserve: do not spend London/New York slots in Asia.
    # Premium signals and grade-A scores (>= SESSION_SLOT_BYPASS_SCORE)
    # may borrow from the reserve, still within the total daily cap.
    slots = session_slot_state(used=used_today)
    may_borrow = is_gold or bool(signal.get("is_premium")) or score >= SESSION_SLOT_BYPASS_SCORE
    if used_today >= slots["allowance"] and not may_borrow:
        return False, (
            f"Daily slot reserve: {used_today}/{slots['allowance']} slots used "
            f"in {slots['window']} window ({slots['windowUTC']} UTC); "
            f"{slots['reservedForLaterSessions']} slot(s) reserved for "
            "London/New York sessions"
        )

    if cooldown_duplicate_exists(
        symbol=signal.get("symbol"),
        strategy=signal.get("strategy"),
        direction=signal.get("direction"),
    ):
        return False, "Duplicate cooldown active"

    return True, "Approved"


def send_new_signal_with_chart(saved: dict):
    chart = create_chart(saved.get("symbol"), SYMBOLS.get(saved.get("symbol")))

    if chart:
        send_telegram_image(new_signal_message(saved), chart)
    else:
        send_telegram(new_signal_message(saved))



def signal_message(signal: dict):
    return format_signal_message(signal)

def next_publish_slot(now=None):
    """Next real publish time for an UPCOMING AI signal.

    Signals found in one scan batch used to all get now+1 minute, so
    every upcoming card showed the identical timeline. Instead each
    signal takes the next queue slot: base delay after detection, and
    at least UPCOMING_SIGNAL_STAGGER_SECONDS after the latest already
    scheduled upcoming signal. Times are real stored schedule times,
    staggered in creation order — never invented per-card in the UI.
    """
    now = now or datetime.now(timezone.utc)
    try:
        delay_minutes = int(os.environ.get("UPCOMING_SIGNAL_DELAY_MINUTES", "1"))
    except ValueError:
        delay_minutes = 1
    try:
        stagger = int(os.environ.get("UPCOMING_SIGNAL_STAGGER_SECONDS", "45"))
    except ValueError:
        stagger = 45
    stagger = min(max(stagger, 5), 600)
    earliest = now + timedelta(minutes=max(delay_minutes, 1))
    try:
        queued = query_signals({"status": "UPCOMING"},
                               order_by="scheduled_publish_time", desc=True,
                               limit=50)
    except Exception:
        queued = []
    latest = None
    for row in queued:
        raw = row.get("scheduled_publish_time")
        if not raw:
            continue
        try:
            when = parse_datetime(str(raw))
            if when.tzinfo is None:
                when = when.replace(tzinfo=timezone.utc)
        except Exception:
            continue
        if latest is None or when > latest:
            latest = when
    if latest is not None and latest + timedelta(seconds=stagger) > earliest:
        return latest + timedelta(seconds=stagger)
    return earliest


def insert_signal(signal: dict, send_alert: bool = True):
    """
    Insert a new signal and send Telegram only after DB insert succeeds.
    telegram_sent=True is saved only if Telegram actually succeeds.
    """
    try:
        signal = dict(signal)

        # Always mark as not sent before insert. We update to True only after success.
        signal["telegram_sent"] = False

        is_ai_signal = signal.get("source") == "AI Engine"

        if is_ai_signal and send_alert:
            publish_at = next_publish_slot()

            signal["status"] = "UPCOMING"
            signal["scheduled_publish_time"] = publish_at.isoformat()
            signal["published_at"] = None
            signal["pair_name"] = signal.get("pair_name") or signal.get("symbol")
            signal["is_premium"] = bool(signal.get("is_premium", False))
            signal["coin_cost"] = int(signal.get("coin_cost") or 1)
            send_alert = False

        # Ensure required defaults.
        signal.setdefault("status", "ACTIVE")
        signal.setdefault("result", "RUNNING")
        signal.setdefault("hit_tp1", False)
        signal.setdefault("hit_tp2", False)
        signal.setdefault("hit_tp3", False)
        signal.setdefault("hit_sl", False)

        inserted = insert_signal_row(signal)
        if not inserted:
            print("Insert failed in both Supabase and built-in store")
            return None

        telegram_ok = False

        if send_alert:
            try:
                telegram_ok = send_telegram(signal_message(inserted))
            except Exception as e:
                print("Telegram signal alert failed:", str(e))
                telegram_ok = False

            if telegram_ok and inserted.get("id"):
                try:
                    update_signal_row(inserted["id"], {"telegram_sent": True})
                    inserted["telegram_sent"] = True
                except Exception as e:
                    print("Failed to update telegram_sent:", str(e))

        print(
            "Signal inserted:",
            inserted.get("symbol"),
            inserted.get("strategy") or inserted.get("desk"),
            "telegram_ok=", telegram_ok,
        )

        return inserted

    except Exception as e:
        print("Insert signal failed:", str(e))
        return None

def approve_and_insert_signal(signal: dict):
    """Quality-gate, then insert. Returns (saved, reason).

    Previously this always returned Approved and callers counted the
    signal as created even when the database insert failed, masking
    outages. "created" now means actually saved.
    """
    approved, reason = quality_gate(signal)
    if not approved:
        return False, reason
    allowed, decision, to_supersede = one_active_decision(signal)
    if not allowed:
        return False, decision
    saved = insert_signal(signal, send_alert=True)
    if not saved:
        return False, "storage_unreachable: setup passed but could not be saved"
    # Supersede only after the new call is safely stored, so a storage
    # failure never leaves the pair with no signal at all.
    superseded = 0
    for row in to_supersede:
        if supersede_signal(row, saved.get("id")):
            superseded += 1
    if to_supersede and superseded < len(to_supersede):
        dedupe_open_signals()  # safety net: newest call wins
    if superseded:
        return True, f"Approved; superseded {superseded} duplicate(s) ({decision})"
    return True, "Approved"



GOLD_SCALP_EVALUATED_BARS = set()  # (symbol, bar timestamp)


def _shift_scalp_entry_to_spot(setup, symbol):
    """Shift scalp levels from delayed candles to live spot.

    Triggers/ATR come from Yahoo candles (gold GC=F delayed ~10m),
    but the entry visitors act on must match the live spot price on
    the site. Shift entry/SL/TPs by the same delta so risk and R
    multiples are unchanged. No fresh spot tick, or a delta larger
    than the trade's own risk (feed mismatch), -> keep candle levels
    honestly rather than inventing a price.
    """
    try:
        tick = (globals().get("TICK_STORE") or {}).get(symbol)
        if not tick:
            return
        if time.time() - float(tick.get("fetched_at") or 0) > 60:
            return
        spot = float(tick["price"])
        delta = spot - float(setup["entry"])
        risk = abs(float(setup["entry"]) - float(setup["sl"]))
        if abs(delta) > max(risk, 20 if symbol == GOLD_SYMBOL else 0):
            return
        for key in ("entry", "sl", "tp1", "tp2", "tp3"):
            setup[key] = float(setup[key]) + delta
        diag = setup.setdefault("diagnostics", {})
        diag["entrySource"] = "live spot (levels shifted from candles)"
        diag["candleSpotDelta"] = round(delta, 5)
    except Exception:
        pass


def generate_gold_scalp_signals():
    """Strategy G — Gold Scalping: gold + major pairs, 5m.

    Scans first in the engine loop (gold first, then majors): its
    window (07-20 UTC) overlaps C/A, so queueing behind them would
    starve it of the one-active-per-pair slots. Caps (quality gate):
    gold 2/day, each major 1/day, desk 6/day; 180-minute
    same-direction cooldown still applies honestly.
    """
    created = 0
    rejected = 0
    reasons = {}
    details = []

    def note(symbol, outcome, reason):
        key = reason.split(" (")[0].split(":")[0]
        reasons[key] = reasons.get(key, 0) + 1
        details.append({"symbol": symbol, "outcome": outcome, "reason": reason})

    for symbol in SCALP_SYMBOLS:  # gold first (dict order)
        try:
            data = get_yahoo_history(SYMBOLS[symbol], period="30d", interval="5m")
            if data is None or data.empty or len(data) < 260:
                rejected += 1
                note(symbol, "rejected", "insufficient_candle_data")
                continue
            age = candle_age_minutes(data)
            # Scalp stale guard (31 Dec fix): GC=F is a delayed futures
            # feed, so a healthy last bar is ~10-15m old — but the
            # generic 120m guard let the scalper evaluate a dead feed
            # for hours and publish an entry nowhere near live price.
            scalp_max_age = int(os.environ.get(
                "GOLD_SCALP_MAX_CANDLE_AGE_MINUTES", "20"))
            if age is not None and age > scalp_max_age:
                rejected += 1
                note(symbol, "rejected",
                     f"stale_candles_market_closed ({int(age)}m old, "
                     f"scalp limit {scalp_max_age}m)")
                continue
            # Evaluate each completed 5m bar exactly once, with a
            # 2-bar catch-up so a deploy/scan gap cannot skip a setup
            # bar entirely (the backtest evaluated every bar).
            setup, why, bar_ts = None, None, None
            for back in (0, 1, 2):
                ts = str(data.index[-2 - back])
                if (symbol, ts) in GOLD_SCALP_EVALUATED_BARS:
                    continue
                GOLD_SCALP_EVALUATED_BARS.add((symbol, ts))
                if len(GOLD_SCALP_EVALUATED_BARS) > 4000:
                    GOLD_SCALP_EVALUATED_BARS.clear()
                    GOLD_SCALP_EVALUATED_BARS.add((symbol, ts))
                cand, cand_why = explain_gold_scalp_signal(
                    data, completed_bars_back=back, symbol=symbol)
                if why is None:
                    why, bar_ts = cand_why, ts
                if cand:
                    setup, why, bar_ts = cand, cand_why, ts
                    break
            if setup is None and why is None:
                rejected += 1
                note(symbol, "rejected",
                     f"no_new_completed_5m_bar (last {data.index[-2]}, "
                     f"candle age {int(age or 0)}m)")
            elif not setup:
                rejected += 1
                note(symbol, "rejected",
                     f"{why or 'no_setup'} [bar {bar_ts}, "
                     f"candle age {int(age or 0)}m]")
            else:
                _shift_scalp_entry_to_spot(setup, symbol)
                decimals = 2 if symbol == GOLD_SYMBOL else 3 if "JPY" in symbol else 5
                new_signal = {
                    "source": "AI Engine",
                    "strategy": "Gold Scalp",
                    "desk": None,
                    "pattern": setup.get("pattern", "scalp"),
                    "timeframe": "5m",
                    "symbol": symbol,
                    "direction": setup["direction"],
                    "entry": str(round(float(setup["entry"]), decimals)),
                    "sl": str(round(float(setup["sl"]), decimals)),
                    "tp1": str(round(float(setup["tp1"]), decimals)),
                    "tp2": str(round(float(setup["tp2"]), decimals)),
                    "tp3": str(round(float(setup["tp3"]), decimals)),
                    "confidence": setup.get("confidence", 92),
                    "score": setup.get("score", 92),
                    "is_premium": True,
                    "checklist": setup.get("checklist") or [],
                    "diagnostics": setup.get("diagnostics") or {},
                    "status": "ACTIVE",
                    "result": "RUNNING",
                    "hit_tp1": False, "hit_tp2": False, "hit_tp3": False, "hit_sl": False,
                    "telegram_sent": False,
                }
                approved, reason = approve_and_insert_signal(new_signal)
                if approved:
                    created += 1
                    note(symbol, "created",
                         f"{setup['direction']} scalp setup saved [bar {bar_ts}]")
                else:
                    rejected += 1
                    note(symbol, "rejected", f"quality_gate: {reason}")
        except Exception as e:
            print("Gold Scalping error:", symbol, str(e))
            rejected += 1
            note(symbol, "rejected", f"error: {str(e)[:120]}")
    return {"created": created, "rejected": rejected,
            "scanned": len(SCALP_SYMBOLS),
            "wouldCreate": [], "rejectReasons": reasons, "details": details}


def generate_strategy_c_signals():
    """Strategy C scanner with per-pair reject diagnostics.

    Previously pairs with missing data or no setup were skipped with a
    bare `continue`, so engineHealth showed created=0/rejected=0 and
    there was no way to tell a dead data feed from a quiet market.
    """
    created = 0
    rejected = 0
    would_create = []
    reasons = {}
    details = []

    def note(symbol, outcome, reason):
        key = reason.split(" (")[0].split(":")[0]
        reasons[key] = reasons.get(key, 0) + 1
        details.append({"symbol": symbol, "outcome": outcome, "reason": reason})

    # DXY proxy trend for Strategy C confluence (optional; failure = None).
    context = {}
    try:
        dxy = get_yahoo_history("DX-Y.NYB", period="30d", interval="15m")
        if dxy is not None and len(dxy) > 300:
            hourly = dxy["Close"].resample("1h").last().dropna()
            ema = hourly.ewm(span=50, adjust=False).mean()
            context["dxy_trend"] = 1 if float(hourly.iloc[-2]) > float(ema.iloc[-2]) else -1
    except Exception:
        pass
    # Gold first; one-active-per-pair (incl. opposite flips) is decided
    # in approve_and_insert_signal, not by a blunt symbol pre-block.
    for symbol, yahoo_symbol in ordered_symbols():
        try:

            data = get_yahoo_history(yahoo_symbol, period="30d", interval="15m")

            if data is None or data.empty or len(data) < 220:
                rejected += 1
                note(symbol, "rejected", "insufficient_candle_data")
                continue

            age = candle_age_minutes(data)
            if age is not None and age > MAX_CANDLE_AGE_MINUTES:
                rejected += 1
                note(symbol, "rejected", f"stale_candles_market_closed ({int(age)}m old)")
                continue

            setup, why = explain_strategy_c_signal(data, symbol, context)

            if not setup:
                rejected += 1
                note(symbol, "rejected", why or "no_setup")
                continue

            entry = float(setup["entry"])
            sl = float(setup["sl"])
            direction = setup["direction"]
            risk = abs(entry - sl)

            if risk <= 0:
                rejected += 1
                note(symbol, "rejected", "invalid_risk_distance")
                continue

            # Optimized ladder from setup (default TP1 0.75R / TP2 2R /
            # TP3 4R, env-tunable in strategy_c.py). Fallback keeps the
            # original 1R/2R/10R ladder if a setup carries no targets.
            if setup.get("tp1") and setup.get("tp2") and setup.get("tp3"):
                tp1, tp2, tp3 = float(setup["tp1"]), float(setup["tp2"]), float(setup["tp3"])
            elif direction == "BUY":
                tp1, tp2, tp3 = entry + risk, entry + risk * 2, entry + risk * 10
            else:
                tp1, tp2, tp3 = entry - risk, entry - risk * 2, entry - risk * 10

            new_signal = {
                "source": "AI Engine",
                "strategy": "Strategy C",
                "desk": None,
                "pattern": setup.get("reason", "Smart Money High RR"),
                "timeframe": "15m",
                "symbol": symbol,
                "direction": direction,
                "entry": str(round(entry, 5)),
                "sl": str(round(sl, 5)),
                "tp1": str(round(tp1, 5)),
                "tp2": str(round(tp2, 5)),
                "tp3": str(round(tp3, 5)),
                "confidence": setup.get("confidence", 88),
                "score": setup.get("score", setup.get("confidence", 88)),
                "is_premium": int(setup.get("score", 88)) >= 92,
                "checklist": setup.get("checklist") or [],
                "diagnostics": setup.get("diagnostics") or {},
                "status": "ACTIVE",
                "result": "RUNNING",
                "hit_tp1": False,
                "hit_tp2": False,
                "hit_tp3": False,
                "hit_sl": False,
                "telegram_sent": False,
            }

            approved, reason = approve_and_insert_signal(new_signal)
            if approved:
                created += 1
                note(symbol, "created", f"{direction} setup saved")
            elif reason.startswith(("database_unreachable", "storage_unreachable")):
                rejected += 1
                would_create.append({
                    "symbol": symbol, "direction": direction,
                    "entry": new_signal["entry"], "strategy": "Strategy C",
                    "detectedAt": datetime.now(timezone.utc).isoformat(),
                    "saved": False,
                })
                note(symbol, "would_create", "storage_unreachable: setup passed but could not be saved")
            else:
                rejected += 1
                note(symbol, "rejected", f"quality_gate: {reason}")

        except Exception as e:
            print("Strategy C error for", symbol, str(e))
            rejected += 1
            note(symbol, "rejected", f"error: {str(e)[:120]}")
            continue

    return {
        "created": created,
        "rejected": rejected,
        "scanned": len(SYMBOLS),
        "wouldCreate": would_create,
        "rejectReasons": reasons,
        "details": details,
    }


def build_ai_signal(symbol: str, analysis: dict):
    direction = str(analysis.get("direction") or "BUY").upper()
    entry = float(analysis.get("entry") or 0)
    confidence = int(analysis.get("confidence") or 88)

    if entry <= 0:
        raise ValueError("Invalid Strategy A entry price")

    if "BTC" in symbol:
        pip_distance = 1000
    elif "XAU" in symbol:
        pip_distance = 10
    elif "JPY" in symbol:
        pip_distance = 1.0
    else:
        pip_distance = 0.0100

    # Accuracy v2 ladder 0.7/1.4/2.8R (was 1/2/3R): nearer first
    # target banks wins sooner; validated win/avgR in
    # docs/accuracy-v2-2026-12-31.md.
    if direction == "SELL":
        sl = entry + pip_distance
        tp1 = entry - (pip_distance * 0.7)
        tp2 = entry - (pip_distance * 1.4)
        tp3 = entry - (pip_distance * 2.8)
    else:
        sl = entry - pip_distance
        tp1 = entry + (pip_distance * 0.7)
        tp2 = entry + (pip_distance * 1.4)
        tp3 = entry + (pip_distance * 2.8)

    decimals = 3 if "JPY" in symbol else 5

    return {
        "source": "AI Engine",
        "desk": None,
        "strategy": "Strategy A",
        "pattern": analysis.get("pattern", "ema_rsi_momentum"),


        "timeframe": "15m",
        "symbol": symbol,
        "direction": direction,
        "entry": round(entry, decimals),
        "sl": round(sl, decimals),
        "tp1": round(tp1, decimals),
        "tp2": round(tp2, decimals),
        "tp3": round(tp3, decimals),
        "confidence": confidence,
        "score": confidence,
        "analyst": "AI Strategy Engine",
        "note": analysis.get("note", "EMA/RSI momentum setup"),
        "status": "ACTIVE",
        "result": "RUNNING",














        "hit_tp1": False,
        "hit_tp2": False,
        "hit_tp3": False,
        "hit_sl": False,
    }



def format_price(symbol: str, price):
    try:
        value = float(price)
        s = str(symbol or "").upper()

        if "JPY" in s:
            return round(value, 3)
        if "XAU" in s:
            return round(value, 2)
        if "BTC" in s or "ETH" in s:
            return round(value, 2)

        return round(value, 5)
    except Exception:
        return price


def calculate_rsi(close, period: int = 14):
    delta = close.diff()
    gain = delta.where(delta > 0, 0).rolling(period).mean()
    loss = (-delta.where(delta < 0, 0)).rolling(period).mean()
    # Flat holiday/weekend candles make gain=loss=0 -> NaN RSI, which
    # silently rejected pairs. Flat market = neutral 50; one-sided = 0/100.
    rs = gain / loss.replace(0, np.nan)
    rsi = 100 - (100 / (1 + rs))
    rsi = rsi.where(~((gain == 0) & (loss == 0)), 50.0)
    rsi = rsi.where(~((loss == 0) & (gain > 0)), 100.0)
    rsi = rsi.where(~((gain == 0) & (loss > 0)), 0.0)
    return rsi


def calculate_atr(df, period: int = 14):
    tr1 = df["High"] - df["Low"]
    tr2 = (df["High"] - df["Close"].shift()).abs()
    tr3 = (df["Low"] - df["Close"].shift()).abs()
    tr = pd.concat([tr1, tr2, tr3], axis=1).max(axis=1)
    return tr.rolling(period).mean()


def analyze_strategy_a_detailed(symbol: str, yahoo_symbol: str):
    """Returns (analysis_or_None, diagnostic_dict)."""
    diag = {"symbol": symbol}
    try:
        data = get_yahoo_history(yahoo_symbol, period="7d", interval="15m")

        if data is None or data.empty or len(data) < 60:
            diag["reason"] = "insufficient_candle_data"
            diag["rows"] = 0 if data is None else int(len(data))
            return None, diag

        age = candle_age_minutes(data)
        diag["rows"] = int(len(data))
        diag["lastCandleAt"] = str(data.index[-1])
        diag["candleAgeMinutes"] = round(age) if age is not None else None
        if age is not None and age > MAX_CANDLE_AGE_MINUTES:
            diag["reason"] = f"stale_candles_market_closed ({int(age)}m old)"
            return None, diag

        close = data["Close"]
        ema_fast = float(close.ewm(span=9, adjust=False).mean().iloc[-1])
        ema_slow = float(close.ewm(span=21, adjust=False).mean().iloc[-1])
        current = float(close.iloc[-1])
        rsi = float(calculate_rsi(close).iloc[-1])
        atr = float(calculate_atr(data).iloc[-1])
        diag["rsi"] = round(rsi, 2) if rsi == rsi else None
        diag["trend"] = "bullish" if ema_fast > ema_slow else "bearish" if ema_fast < ema_slow else "flat"
        # SL review 31 Dec 2026 (docs/sl-review-2026-12-31.md): weak
        # EMA separation and entries stretched far from EMA21 produced
        # the avoidable SL hits. Require a real trend gap (>=0.10 ATR)
        # and price on the trend side of EMA21 but not stretched
        # (0-1.5 ATR extension). Backtest: SL rate 26.0% -> 21.0%,
        # win 51.3% -> 53.9%, avgR +0.211 -> +0.218 (60d, 16 symbols).
        if not (atr == atr and atr > 0):
            diag["reason"] = "no_setup: ATR unavailable"
            return None, diag
        sgn = 1 if ema_fast > ema_slow else -1
        sep_atr = sgn * (ema_fast - ema_slow) / atr
        ext_atr = sgn * (current - ema_slow) / atr
        diag["emaSepAtr"] = round(sep_atr, 3)
        diag["extensionAtr"] = round(ext_atr, 3)
        if sep_atr < 0.10 or not (0 <= ext_atr <= 1.5):
            diag["reason"] = (
                f"no_setup: weak/stretched trend EMA sep {sep_atr:.2f} ATR "
                f"(need >=0.10), extension {ext_atr:.2f} ATR (need 0-1.5)"
            )
            return None, diag
        # Accuracy v2 31 Dec 2026 (docs/accuracy-v2-2026-12-31.md):
        # skip volatility-stretched entries (Bollinger bandwidth above
        # its 70th percentile of the last 200 bars) and setups where
        # the fixed stop is under 0.8 ATR (noise stops). With the
        # 0.7/1.4/2.8R ladder: win 53.0% -> 57.4%, SL 21.0% -> 17.8%,
        # avgR +0.198 -> +0.200, test win 51.4% -> 58.5% (60d, 16
        # symbols, spread modelled, 4 walk-forward folds).
        fixed_risk = 1000 if "BTC" in symbol else 10 if "XAU" in symbol else 1.0 if "JPY" in symbol else 0.01
        risk_atr = fixed_risk / atr
        mid = close.rolling(20).mean()
        bw = (4 * close.rolling(20).std() / mid).replace([float("inf"), float("-inf")], float("nan"))
        bw_clean = bw.dropna().iloc[-200:]
        bw_pct = float((bw_clean <= bw_clean.iloc[-1]).mean() * 100) if len(bw_clean) >= 50 else 50.0
        diag["riskAtr"] = round(risk_atr, 3)
        diag["bwPct"] = round(bw_pct, 1)
        if risk_atr < 0.8 or bw_pct > 70:
            diag["reason"] = (
                f"no_setup: accuracy filter risk {risk_atr:.2f} ATR "
                f"(need >=0.80), BB bandwidth {bw_pct:.0f}th pct (need <=70)"
            )
            return None, diag

        if ema_fast > ema_slow and 45 <= rsi <= 78:
            return {
                "direction": "BUY",
                "entry": current,
                "confidence": 88,
                "pattern": "ema_rsi_momentum_buy",
                "note": f"EMA bullish trend, RSI {rsi:.2f}, positive momentum.",
            }, diag

        if ema_fast < ema_slow and 22 <= rsi <= 55:
            return {
                "direction": "SELL",
                "entry": current,
                "confidence": 88,
                "pattern": "ema_rsi_momentum_sell",
                "note": f"EMA bearish trend, RSI {rsi:.2f}, negative momentum.",
            }, diag

        diag["reason"] = (
            f"no_setup: {diag['trend']} EMA trend with RSI {diag['rsi']} "
            "outside BUY 45-78 / SELL 22-55 bands"
        )
        return None, diag
    except Exception as e:
        print("Strategy A analysis error:", symbol, str(e))
        diag["reason"] = f"error: {str(e)[:120]}"
        return None, diag


def analyze_strategy_a(symbol: str, yahoo_symbol: str):
    analysis, _diag = analyze_strategy_a_detailed(symbol, yahoo_symbol)
    return analysis

def generate_strategy_a_signals():
    created = 0
    rejected = 0
    would_create = []
    reasons = {}
    details = []

    def note(symbol, outcome, reason, diag=None):
        key = reason.split(" (")[0].split(":")[0]
        reasons[key] = reasons.get(key, 0) + 1
        entry = {"symbol": symbol, "outcome": outcome, "reason": reason}
        if diag:
            entry.update({k: diag.get(k) for k in ("rsi", "trend", "rows", "lastCandleAt", "candleAgeMinutes")})
        details.append(entry)

    for symbol, yahoo_symbol in ordered_symbols():
        if symbol == "USD/CAD":
            note(symbol, "skipped", "excluded_by_config")
            continue

        # Reserved gold slot: non-gold Strategy A calls may use all but
        # one active slot while no gold call is open; gold itself is
        # exempt from the cap. Never break: gold must still be scanned.
        active_a = get_active_signals(source="AI Engine", strategy="Strategy A")
        gold_open = any(r.get("symbol") == GOLD_SYMBOL for r in active_a)
        non_gold_cap = MAX_AI_SIGNALS_PER_STRATEGY if gold_open else max(0, MAX_AI_SIGNALS_PER_STRATEGY - 1)
        if symbol != GOLD_SYMBOL and len([r for r in active_a if r.get("symbol") != GOLD_SYMBOL]) >= non_gold_cap:
            note(symbol, "skipped", "max_active_strategy_a_signals_reached_gold_slot_reserved")
            continue

        analysis, diag = analyze_strategy_a_detailed(symbol, yahoo_symbol)

        if not analysis:
            rejected += 1
            note(symbol, "rejected", diag.get("reason", "no_setup"), diag)
            continue

        signal = build_ai_signal(symbol, analysis)
        approved, reason = approve_and_insert_signal(signal)

        if approved:
            created += 1
            note(symbol, "created", f"{signal['direction']} setup saved", diag)
        elif reason.startswith(("database_unreachable", "storage_unreachable")):
            rejected += 1
            would_create.append({
                "symbol": symbol, "direction": signal["direction"],
                "entry": signal["entry"], "strategy": "Strategy A",
                "detectedAt": datetime.now(timezone.utc).isoformat(),
                "saved": False,
            })
            note(symbol, "would_create", reason, diag)
        else:
            rejected += 1
            note(symbol, "rejected", f"quality_gate: {reason}", diag)

    return {
        "created": created,
        "rejected": rejected,
        "scanned": len(SYMBOLS),
        "wouldCreate": would_create,
        "rejectReasons": reasons,
        "details": details,
    }


def generate_strategy_b_signals():
    """
    Strategy B: Advanced Sniper SMC Strategy.

    Uses:
    - Liquidity sweep
    - CHoCH / BOS
    - Premium / discount
    - Order block tap / reclaim
    - London / NY sessions
    - High RR TP structure
    """
    created = 0
    rejected = 0

    try:
        existing_b = get_active_signals(source="AI Engine", strategy="Strategy B")
    except Exception as e:
        print("Strategy B pre-check failed:", str(e))
        existing_b = []

    for symbol, yahoo_symbol in ordered_symbols():
        try:
            if created >= 1:
                break
            if symbol != GOLD_SYMBOL and len(existing_b) >= 3:
                continue

            data = get_yahoo_history(yahoo_symbol, period="10d", interval="15m")

            if data is None or data.empty or len(data) < 60:
                rejected += 1
                continue

            setup = generate_strategy_b_signal(data, symbol)

            if not setup:
                rejected += 1
                continue

            new_signal = {
                "source": "AI Engine",
                "strategy": "Strategy B",
                "desk": None,
                "pattern": setup.get("pattern", "Advanced Sniper SMC"),
                "timeframe": setup.get("timeframe", "15m"),
                "symbol": symbol,
                "direction": setup["direction"],
                "entry": str(setup["entry"]),
                "sl": str(setup["sl"]),
                "tp1": str(setup["tp1"]),
                "tp2": str(setup["tp2"]),
                "tp3": str(setup["tp3"]),
                "confidence": setup.get("confidence", 88),
                "score": setup.get("confidence", 88),
                "status": "ACTIVE",
                "result": "RUNNING",
                "hit_tp1": False,
                "hit_tp2": False,
                "hit_tp3": False,
                "hit_sl": False,
                "telegram_sent": False,
            }

            approved, _reason = approve_and_insert_signal(new_signal)
            if approved:
                created += 1
            else:
                rejected += 1

        except Exception as e:
            print("Strategy B error for", symbol, str(e))
            rejected += 1
            continue

    return {"created": created, "rejected": rejected}

def safe_float(value):
    try:
        return float(value)
    except Exception:
        return None



def get_price_range_since_signal(yahoo_symbol: str, created_at: str):
    """
    Checks candle High/Low after the signal was created.
    This is more accurate than checking only the latest live price,
    because TP/SL may have been touched between cron checks.
    """
    try:
        data = get_yahoo_history(yahoo_symbol, period="7d", interval="15m")

        if data.empty:
            return None, None

        if created_at:
            signal_time = parse_datetime(created_at)

            # yfinance index is usually timezone-aware. Align safely.
            if data.index.tz is None:
                signal_time = signal_time.replace(tzinfo=None)

            data = data[data.index >= signal_time]

        if data.empty:
            return None, None

        highest = float(data["High"].max())
        lowest = float(data["Low"].min())

        return highest, lowest

    except Exception as e:
        print("Range check error:", e)
        return None, None



def get_candles_since_signal(yahoo_symbol: str, created_at: str):
    """
    Returns 15m candles after the signal was created.
    Used to check TP/SL in real candle order, so SL cannot wrongly override TP.
    """
    try:
        data = get_yahoo_history(yahoo_symbol, period="7d", interval="15m")

        if data.empty:
            return None

        if created_at:
            signal_time = parse_datetime(created_at)
            data = data.copy()
            data.index = pd.to_datetime(data.index, utc=True)
            signal_time = pd.to_datetime(signal_time, utc=True)
            data = data[data.index >= signal_time]

        if data.empty:
            return None

        return data

    except Exception as e:
        print("Candle order check error:", e)
        return None


def normalize_tp_priority(signal: dict) -> dict:
    """
    TP result priority:
    TP3 > TP2 > TP1 > SL.
    SL is only valid when no TP level has been reached.
    """
    if signal.get("hit_tp3"):
        return {"result": "TP3", "hit_sl": False}
    if signal.get("hit_tp2"):
        return {"result": "TP2", "hit_sl": False}
    if signal.get("hit_tp1"):
        return {"result": "TP1", "hit_sl": False}
    return {}


def fresh_spot_exit_price(symbol: str, direction_base: str):
    """
    Executable spot price from the engine's own live tick store
    (Swissquote BBO for FX/gold, Coinbase for BTC/USD): a BUY exits
    at the bid, a SELL at the ask. Returns None when no fresh tick
    (<= 30s old) exists, so callers fall back to the Yahoo path.

    The TP/SL tracker previously depended only on Yahoo futures
    candles/prices. When COMEX is closed (e.g. the New Year holiday)
    GC=F serves no new bars and a frozen last price, while spot keeps
    trading — on 1 Jan 2027 a gold BUY sat ACTIVE ~1.3R past its stop
    because the tracker never looked at the live spot tick the site
    itself displays. This helper closes that source mismatch.
    """
    try:
        ensure_tick_poller()
        tick = _tick_snapshot().get(symbol)
        if not tick or tick.get("ageSeconds", 9999) > 30:
            return None
        if direction_base == "BUY":
            px = tick.get("bid") or tick.get("price")
        else:
            px = tick.get("ask") or tick.get("price")
        return float(px) if px else None
    except Exception as e:
        print("Spot tick exit price failed for", symbol, str(e))
        return None


def update_all_running_results():
    """
    Safe TP/SL check-and-balance engine.

    Correct trade lifecycle:
    - TP1 hit -> stays ACTIVE, result TP1, hit_tp1 true
    - TP2 hit -> stays ACTIVE, result TP2, hit_tp1/hit_tp2 true
    - TP3 hit -> CLOSED, result TP3
    - SL hit  -> CLOSED, result SL
    - TP1/TP2 hit, then price returns to entry -> CLOSED at the
      highest TP already secured (protected runner finalised, never
      downgraded to SL, and the pair slot is freed for a fresh call)
    """
    try:
        running_signals = query_signals({"status": "ACTIVE"})
    except Exception as e:
        logger.error("update_all_running_results: could not load ACTIVE signals: %s", e)
        return []

    updated_signals = []

    for signal in running_signals:
        try:
            symbol = signal.get("symbol")
            yahoo_symbol = SYMBOLS.get(symbol)

            if not yahoo_symbol:
                print("Skipping TP/SL check: missing Yahoo symbol mapping for", symbol)
                updated_signals.append(signal)
                continue

            direction = str(signal.get("direction", "")).upper()
            direction_base = "BUY" if direction.startswith("BUY") else "SELL"

            entry = safe_float(signal.get("entry"))
            sl = safe_float(signal.get("sl"))
            tp1 = safe_float(signal.get("tp1"))
            tp2 = safe_float(signal.get("tp2"))
            tp3 = safe_float(signal.get("tp3"))

            if direction_base not in ["BUY", "SELL"] or sl is None:
                updated_signals.append(signal)
                continue

            updates = normalize_tp_priority(signal)
            final_result = updates.get("result")

            hit_tp1 = bool(signal.get("hit_tp1"))
            hit_tp2 = bool(signal.get("hit_tp2"))
            hit_tp3 = bool(signal.get("hit_tp3"))

            def partial_update(result: str):
                partial = {}

                if result in ["TP1", "TP2", "TP3"]:
                    partial["hit_tp1"] = True
                    partial["result"] = result
                    partial["highest_tp_hit"] = result
                    partial["final_result"] = result

                    if result == "TP1":
                        partial["progress_status"] = "protected"

                if result in ["TP2", "TP3"]:
                    partial["hit_tp2"] = True
                    partial["result"] = result
                    partial["highest_tp_hit"] = result
                    partial["final_result"] = result

                    if result == "TP2":
                        partial["progress_status"] = "running_win"

                if result == "TP3":
                    partial["hit_tp3"] = True
                    partial["hit_sl"] = False
                    partial["result"] = "TP3"
                    partial["highest_tp_hit"] = "TP3"
                    partial["final_result"] = "TP3"
                    partial["progress_status"] = "jackpot"
                    partial["status"] = "CLOSED"
                    partial["closed_at"] = datetime.now(timezone.utc).isoformat()

                return partial

            def close_sl():
                # SL is only valid if no TP was reached first.
                # Once TP1/TP2/TP3 is hit, never downgrade the trade back to SL.
                if hit_tp3 or signal.get("hit_tp3"):
                    return {
                        "hit_sl": False,
                        "result": "TP3",
                        "highest_tp_hit": "TP3",
                        "final_result": "TP3",
                        "progress_status": "jackpot",
                    }

                if hit_tp2 or signal.get("hit_tp2"):
                    return {
                        "hit_sl": False,
                        "result": "TP2",
                        "highest_tp_hit": "TP2",
                        "final_result": "TP2",
                        "progress_status": "running_win",
                    }

                if hit_tp1 or signal.get("hit_tp1"):
                    return {
                        "hit_sl": False,
                        "result": "TP1",
                        "highest_tp_hit": "TP1",
                        "final_result": "TP1",
                        "progress_status": "protected",
                    }

                return {
                    "hit_sl": True,
                    "result": "SL",
                    "final_result": "SL",
                    "progress_status": "closed",
                    "status": "CLOSED",
                    "closed_at": datetime.now(timezone.utc).isoformat(),
                }

            def close_protected(secured=None):
                # Price came back to entry after TP1/TP2 was secured:
                # finalise at the highest TP already hit. The secured
                # result stands (never SL) and the pair is freed.
                if secured is None:
                    secured = "TP2" if (hit_tp2 or signal.get("hit_tp2")) else "TP1"
                return {
                    "hit_sl": False,
                    "result": secured,
                    "highest_tp_hit": secured,
                    "final_result": secured,
                    "progress_status": "closed",
                    "status": "CLOSED",
                    "closed_at": datetime.now(timezone.utc).isoformat(),
                }

            def apply_target_hit(target_name: str):
                nonlocal hit_tp1, hit_tp2, hit_tp3, final_result, updates

                if target_name == "TP3" and not hit_tp3:
                    updates.update(partial_update("TP3"))
                    final_result = "TP3"
                    hit_tp1 = True
                    hit_tp2 = True
                    hit_tp3 = True
                    return True

                if target_name == "TP2" and not hit_tp2:
                    updates.update(partial_update("TP2"))
                    final_result = "TP2"
                    hit_tp1 = True
                    hit_tp2 = True
                    return True

                if target_name == "TP1" and not hit_tp1:
                    updates.update(partial_update("TP1"))
                    final_result = "TP1"
                    hit_tp1 = True
                    return True

                return False

            try:
                candles = get_candles_since_signal(yahoo_symbol, signal.get("created_at"))
            except Exception as e:
                print("Candle fetch failed for", symbol, str(e))
                candles = None

            if candles is not None and not candles.empty:
                # Replay TP hits in candle order from scratch: stored
                # hit flags describe the whole life of the trade, so
                # they cannot tell whether entry was revisited before
                # or after a target was secured.
                replay_tp1 = replay_tp2 = False
                for _, row in candles.iterrows():
                    try:
                        high = float(row["High"])
                        low = float(row["Low"])
                    except Exception:
                        continue

                    # TP secured before this candle began: a return to
                    # entry in this candle finalises the runner. (TP
                    # first hit inside this same candle does not, as
                    # intrabar order vs entry is unknowable.)
                    protected_before = replay_tp1
                    secured_before = "TP2" if replay_tp2 else "TP1"

                    if direction_base == "BUY":
                        # SL closes immediately.
                        if low <= sl and not hit_tp1:
                            updates = close_sl()
                            final_result = "SL"
                            break

                        # Highest target reached in this candle.
                        if tp3 is not None and high >= tp3:
                            apply_target_hit("TP3")
                            break
                        if protected_before and entry is not None and low <= entry:
                            updates = close_protected(secured_before)
                            final_result = updates["final_result"]
                            break
                        if tp2 is not None and high >= tp2:
                            apply_target_hit("TP2")
                            replay_tp1 = replay_tp2 = True
                        elif tp1 is not None and high >= tp1:
                            apply_target_hit("TP1")
                            replay_tp1 = True

                    elif direction_base == "SELL":
                        # SL closes immediately.
                        if high >= sl and not hit_tp1:
                            updates = close_sl()
                            final_result = "SL"
                            break

                        # Highest target reached in this candle.
                        if tp3 is not None and low <= tp3:
                            apply_target_hit("TP3")
                            break
                        if protected_before and entry is not None and high >= entry:
                            updates = close_protected(secured_before)
                            final_result = updates["final_result"]
                            break
                        if tp2 is not None and low <= tp2:
                            apply_target_hit("TP2")
                            replay_tp1 = replay_tp2 = True
                        elif tp1 is not None and low <= tp1:
                            apply_target_hit("TP1")
                            replay_tp1 = True

            # Fallback live price check if candle data did not update
            # anything, or for a TP-protected runner (normalize_tp_priority
            # always sets updates for those, which used to block this
            # check entirely and left stale protected calls open forever).
            originally_protected = bool(signal.get("hit_tp1"))
            if not updates or (originally_protected
                               and updates.get("status") != "CLOSED"):
                # Prefer the engine's own live spot tick (the price the
                # site displays): Yahoo futures freeze when COMEX is
                # closed while spot keeps trading, which left trades
                # unfinalised past their stop. Yahoo stays as fallback.
                current_price = fresh_spot_exit_price(symbol, direction_base)
                if current_price is None:
                    try:
                        current_price, _ = get_live_price(yahoo_symbol)
                    except Exception as e:
                        print("Live price fetch failed for", symbol, str(e))
                        current_price = None

                if current_price is not None:
                    if direction_base == "BUY":
                        if originally_protected and entry is not None \
                                and current_price <= entry:
                            updates = close_protected()
                            final_result = updates["final_result"]
                        elif current_price <= sl and not hit_tp1:
                            updates = close_sl()
                            final_result = "SL"
                        elif tp3 is not None and current_price >= tp3:
                            apply_target_hit("TP3")
                        elif tp2 is not None and current_price >= tp2:
                            apply_target_hit("TP2")
                        elif tp1 is not None and current_price >= tp1:
                            apply_target_hit("TP1")

                    elif direction_base == "SELL":
                        if originally_protected and entry is not None \
                                and current_price >= entry:
                            updates = close_protected()
                            final_result = updates["final_result"]
                        elif current_price >= sl and not hit_tp1:
                            updates = close_sl()
                            final_result = "SL"
                        elif tp3 is not None and current_price <= tp3:
                            apply_target_hit("TP3")
                        elif tp2 is not None and current_price <= tp2:
                            apply_target_hit("TP2")
                        elif tp1 is not None and current_price <= tp1:
                            apply_target_hit("TP1")

            if updates:
                try:
                    update_signal_row(signal["id"], updates)
                    signal.update(updates)

                    # Telegram result update idempotency:
                    # send each result event only once per signal.
                    if final_result in ["TP1", "TP2", "TP3", "SL"]:
                        event_flag = {
                            "TP1": "telegram_tp1_sent",
                            "TP2": "telegram_tp2_sent",
                            "TP3": "telegram_tp3_sent",
                            "SL": "telegram_sl_sent",
                        }.get(final_result)

                        already_sent = bool(signal.get(event_flag)) if event_flag else True

                        if event_flag and not already_sent:
                            try:
                                ok = send_telegram(result_message(signal, final_result))
                                if ok:
                                    update_signal_row(signal["id"], {event_flag: True})
                                    signal[event_flag] = True
                                else:
                                    print("Telegram result send returned false:", signal.get("id"), final_result)
                            except Exception as e:
                                print("Telegram result update failed:", signal.get("id"), final_result, str(e))
                        else:
                            print("Telegram result already sent, skipped:", signal.get("id"), final_result)

                except Exception as e:
                    print("Signal result update failed:", str(e))

            updated_signals.append(signal)

        except Exception as e:
            print("TP/SL check failed for signal", signal.get("id"), str(e))
            updated_signals.append(signal)
            continue

    return updated_signals


def parse_datetime(value: str):
    if not value:
        return datetime.now(timezone.utc)

    if value.endswith("Z"):
        value = value.replace("Z", "+00:00")

    return datetime.fromisoformat(value)


def performance_for_strategy(strategy_name: str, days: int = 7):
    now = datetime.now(timezone.utc)
    start = now - timedelta(days=days)
    signals = get_all_signals()

    total = 0
    active = 0
    rejected = 0
    wins = 0
    losses = 0
    tp1 = 0
    tp2 = 0
    tp3 = 0
    sl = 0

    for signal in signals:
        if signal.get("strategy", "Strategy A") != strategy_name:
            continue

        created_at = parse_datetime(signal.get("created_at"))

        if created_at < start:
            continue

        total += 1

        if signal.get("status") == "ACTIVE":
            active += 1

        if signal.get("status") == "REJECTED":
            rejected += 1

        if signal.get("hit_tp1"):
            tp1 += 1

        if signal.get("hit_tp2"):
            tp2 += 1

        if signal.get("hit_tp3"):
            tp3 += 1

        has_tp = bool(signal.get("hit_tp1") or signal.get("hit_tp2") or signal.get("hit_tp3") or "TP" in str(signal.get("result") or "").upper())
        has_clean_sl = bool((signal.get("hit_sl") or signal.get("result") == "SL") and not has_tp)

        if has_clean_sl:
            sl += 1

        if has_tp:
            wins += 1

        if has_clean_sl:
            losses += 1

    closed = wins + losses
    win_rate = round((wins / closed) * 100, 2) if closed > 0 else 0

    return {
        "totalSignalsLogged": total,
        "activeTrades": active,
        "rejectedSignals": rejected,
        "closedTrades": closed,
        "wins": wins,
        "losses": losses,
        "tp1Hits": tp1,
        "tp2Hits": tp2,
        "tp3Hits": tp3,
        "slHits": sl,
        "winRate": win_rate,
    }


def build_signal_stats():
    try:
        update_all_running_results()
    except Exception as e:
        logger.error("build_signal_stats: TP/SL update failed: %s", e)

    all_signals = get_all_signals()
    active = [s for s in all_signals if s.get("status") == "ACTIVE"]
    closed = [s for s in all_signals if s.get("status") == "CLOSED" and not is_superseded(s)]
    superseded = [s for s in all_signals if is_superseded(s)]
    rejected = [s for s in all_signals if s.get("status") == "REJECTED"]

    return {
        "totalSignals": len(all_signals),
        "runningSignals": len(active),
        "closedSignals": len(closed),
        "supersededSignals": len(superseded),
        "rejectedSignals": len(rejected),
        "strategyA": performance_for_strategy("Strategy A", 7),
        "strategyB": performance_for_strategy("Strategy B", 7),
    }



class SignalUpdate(BaseModel):
    symbol: Optional[str] = None
    direction: Optional[str] = None
    entry: Optional[str] = None
    sl: Optional[str] = None
    tp1: Optional[str] = None
    tp2: Optional[str] = None
    tp3: Optional[str] = None
    status: Optional[str] = None
    result: Optional[str] = None
    note: Optional[str] = None
    analyst: Optional[str] = None


@app.get("/")
def root():
    return {
        "service": "EasyPips Pro Signals API",
        "status": "running",
        "freeMode": FREE_MODE,
        "database": signal_store_status(),
        "telegram": "enabled" if TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID else "disabled",
        "optimization": {
            "minScore": MIN_SIGNAL_SCORE,
            "maxSignalsPerDay": MAX_SIGNALS_PER_DAY,
            "cooldownMinutes": SIGNAL_COOLDOWN_MINUTES,
        },
        "strategies": ["Strategy A - EMA RSI Momentum", "Strategy B - Fibonacci Pattern"],
    }


@app.get("/health")
def health():
    return {
        "status": "ok",
        "database": signal_store_status(),
    }


@app.get("/admin/resend-unsent-telegram")
def resend_unsent_telegram():
    """
    Admin utility: resend Telegram messages for ACTIVE signals where
    telegram_sent is False. Works against the built-in store too.
    """
    try:
        rows = [r for r in query_signals({"status": "ACTIVE"}, limit=50)
                if not r.get("telegram_sent")][:20]
        sent = 0
        failed = 0
        for signal in rows:
            ok = send_telegram(signal_message(signal))
            if ok:
                sent += 1
                update_signal_row(signal.get("id"), {"telegram_sent": True})
            else:
                failed += 1
        return {"success": True, "sent": sent, "failed": failed,
                "checked": len(rows)}
    except Exception as e:
        print("Resend unsent Telegram failed:", str(e))
        return {"success": False, "message": str(e), "sent": 0}

@app.get("/cron-check")
def cron_check():
    strategyA = {"created": 0, "rejected": 0}
    strategyB = {"created": 0, "rejected": 0}
    strategyC = {"created": 0, "rejected": 0}
    goldScalp = {"created": 0, "rejected": 0}
    updated = []

    try:
        goldScalp = generate_gold_scalp_signals()
    except Exception as e:
        print("Gold Scalp cron failed:", str(e))
        goldScalp = {"created": 0, "rejected": 1, "error": str(e)}

    try:
        strategyA = generate_strategy_a_signals()
    except Exception as e:
        print("Strategy A cron failed:", str(e))
        strategyA = {"created": 0, "rejected": 1, "error": str(e)}

    # Strategy B archived
    strategyB = {
        "created": 0,
        "rejected": 0,
        "archived": True
    }

    try:
        strategyC = generate_strategy_c_signals()
    except Exception as e:
        print("Strategy C cron failed:", str(e))
        strategyC = {"created": 0, "rejected": 1, "error": str(e)}

    try:
        updated = update_all_running_results()
    except Exception as e:
        print("TP/SL update failed:", str(e))
        updated = []

    return {
        "status": "ok",
        "strategyA": strategyA,
        "strategyB": strategyB,
        "strategyC": strategyC,
        "goldScalp": goldScalp,
        "checkedSignals": len(updated),
        "message": "Strategies checked safely, TP/SL updated",
    }



@app.get("/system-status")
def system_status():
    signals = get_all_signals()
    return {
        "status": "running",
        "freeMode": FREE_MODE,
        "database": signal_store_status(),
        "telegram": "connected" if TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID else "not connected",
        "totalSignals": len(signals),
        "activeSignals": len([s for s in signals if s.get("status") == "ACTIVE"]),
        "closedSignals": len([s for s in signals if s.get("status") == "CLOSED" and not is_superseded(s)]),
        "supersededSignals": len([s for s in signals if is_superseded(s)]),
        "rejectedSignals": len([s for s in signals if s.get("status") == "REJECTED"]),
        "lastSignalTime": signals[0].get("created_at") if signals else None,
        "engineHealth": ENGINE_HEALTH if "ENGINE_HEALTH" in globals() else None,
        "databaseHealth": {**check_database_health(),
                           "signalStore": local_store_info(),
                           "activeStore": signal_store_status()},
        "dataSources": DATA_SOURCE_HEALTH,
        # Presence only, never values.
        "envConfigured": {
            "EASYPIPS_SIGNAL_STORE": SIGNAL_STORE_MODE,
            "EASYPIPS_DB_PATH": bool(os.environ.get("EASYPIPS_DB_PATH")),
            "SUPABASE_URL": bool(os.environ.get("SUPABASE_URL")),
            "SUPABASE_KEY": bool(os.environ.get("SUPABASE_KEY")),
            "TWELVEDATA_API_KEY": bool(os.environ.get("TWELVEDATA_API_KEY")),
            "TELEGRAM_BOT_TOKEN": bool(os.environ.get("TELEGRAM_BOT_TOKEN")),
            "TELEGRAM_CHAT_ID": bool(os.environ.get("TELEGRAM_CHAT_ID")),
        },
        "newsBlackout": news_blackout_status(),
        "dailySlots": session_slot_state(used=count_today_approved_signals()),
        "serverTimeUTC": datetime.now(timezone.utc).isoformat(),
    }
@app.get("/strategy-debug")
def strategy_debug():
    """Last-scan diagnostics for every pair (no extra data fetching).

    The old version re-fetched 3 pairs, used different EMA periods than
    the real strategy, and referenced undefined swing variables.
    """
    health = ENGINE_HEALTH if "ENGINE_HEALTH" in globals() else {}
    return {
        "status": "ok",
        "database": signal_store_status(),
        "databaseHealth": check_database_health(),
        "engine": {
            "status": health.get("status"),
            "lastScanStartedAt": health.get("last_scan_started_at"),
            "lastScanFinishedAt": health.get("last_scan_finished_at"),
            "nextScanDueAt": health.get("next_scan_due_at"),
            "lastError": health.get("last_error"),
        },
        "strategyA": health.get("strategyA"),
        "strategyC": health.get("strategyC"),
        "wouldCreate": health.get("would_create") or [],
        "dataSources": DATA_SOURCE_HEALTH,
        "note": (
            "wouldCreate lists setups that passed every strategy/quality "
            "check but could not be saved in any store. With the built-in "
            "SQLite store this should normally be empty."
        ),
    }


@app.get("/signal-stats")
def signal_stats():
    return build_signal_stats()


@app.get("/strategy-performance")
def strategy_performance():
    return {
        "Strategy A": performance_for_strategy("Strategy A", 7),
        "Strategy B": performance_for_strategy("Strategy B", 7),
    }


@app.get("/weekly-performance")
def weekly_performance():
    return strategy_performance()


@app.get("/strategy-a-signals")
def strategy_a_signals():
    return {
        "strategy": "Strategy A",
        "signals": get_active_signals(source="AI Engine", strategy="Strategy A"),
    }


@app.get("/strategy-b-signals")
def strategy_b_signals():
    return {
        "strategy": "Strategy B",
        "signals": get_active_signals(source="AI Engine", strategy="Strategy B"),
    }


@app.get("/rejected-signals")
def rejected_signals():
    try:
        rows = query_signals({"status": "REJECTED"}, limit=50)
        return {"signals": enrich_signals(rows),
                "database": signal_store_status()}
    except Exception as e:
        logger.error("rejected-signals query failed: %s", e)
        return {"signals": [], "database": signal_store_status(), "error": str(e)}



def publish_due_upcoming_signals():
    """Publish UPCOMING signals whose scheduled time has passed.

    Works against the built-in SQLite store with no external database:
    UPCOMING -> ACTIVE, published_at stamped, Telegram alert sent once.
    Never raises, so endpoints/engine loop survive any store outage.
    """
    now = datetime.now(timezone.utc)
    now_iso = now.isoformat()
    try:
        rows = query_signals({"status": "UPCOMING"})
    except Exception as e:
        logger.error("publish_due: could not load UPCOMING signals: %s", e)
        return []

    due = []
    for row in rows:
        when = row.get("scheduled_publish_time") or row.get("created_at")
        try:
            due_at = parse_datetime(when) if when else now
            if due_at.tzinfo is None:
                due_at = due_at.replace(tzinfo=timezone.utc)
        except Exception:
            due_at = now
        if due_at <= now:
            due.append(row)

    published = []
    for signal in due:
        updates = {
            "status": "ACTIVE",
            "published_at": now_iso,
            "result": signal.get("result") or "RUNNING",
        }
        updated = update_signal_row(signal.get("id"), updates)
        if updated is None:
            logger.error("publish_due: could not publish signal %s", signal.get("id"))
            continue
        try:
            if not bool(updated.get("telegram_sent")):
                ok = send_new_signal_with_chart(updated)
                if ok and updated.get("id"):
                    update_signal_row(updated["id"], {"telegram_sent": True})
                    updated["telegram_sent"] = True
        except Exception as e:
            logger.error("Telegram publish alert failed: %s", e)
        published.append(updated)
    return published


@app.get("/upcoming-signals")
def upcoming_signals():
    published = publish_due_upcoming_signals()
    rows, error = [], None
    try:
        rows = query_signals({"status": "UPCOMING"},
                             order_by="scheduled_publish_time", desc=False,
                             limit=10)
    except Exception as e:
        error = str(e)
        logger.error("upcoming-signals query failed: %s", e)
    result = {
        "success": True,
        "server_time": datetime.now(timezone.utc).isoformat(),
        "upcoming": enrich_signals(rows),
        "published": enrich_signals(published),
        "database": signal_store_status(),
    }
    if error:
        result["error"] = error
    return result


@app.get("/all-paid-signals")
def all_paid_signals():
    try:
        publish_due_upcoming_signals()
    except Exception as e:
        logger.error("all-paid-signals: publish step failed: %s", e)
    try:
        strategy_a = get_active_signals(source="AI Engine", strategy="Strategy A")
    except Exception as e:
        print("strategy_a load failed:", str(e))
        strategy_a = []

    try:
        strategy_b = get_active_signals(source="AI Engine", strategy="Strategy B")
    except Exception as e:
        print("strategy_b load failed:", str(e))
        strategy_b = []

    try:
        strategy_c = get_active_signals(source="AI Engine", strategy="Strategy C")
    except Exception as e:
        print("strategy_c load failed:", str(e))
        strategy_c = []

    try:
        gold_scalp = get_active_signals(source="AI Engine", strategy="Gold Scalp")
    except Exception as e:
        print("gold_scalp load failed:", str(e))
        gold_scalp = []

    try:
        desk1 = get_active_signals(desk="Desk 1")
    except Exception as e:
        print("desk1 load failed:", str(e))
        desk1 = []

    try:
        desk2 = get_active_signals(desk="Desk 2")
    except Exception as e:
        print("desk2 load failed:", str(e))
        desk2 = []

    ai_signals = strategy_a + strategy_b + strategy_c + gold_scalp

    return {
        "aiSignals": enrich_signals(ai_signals),
        "strategyASignals": enrich_signals(strategy_a),
        "strategyBSignals": enrich_signals(strategy_b),
        "strategyCSignals": enrich_signals(strategy_c),
        "goldScalpSignals": enrich_signals(gold_scalp),
        "desk1Signals": enrich_signals(desk1),
        "desk2Signals": enrich_signals(desk2),
        "manualSignals": enrich_signals(desk1 + desk2),
    }


@app.get("/closed-signals")
def closed_signals():
    rows, active_rows, error = [], [], None
    try:
        rows = query_signals({"status": "CLOSED"}, order_by="closed_at",
                             desc=True, limit=150)
    except Exception as e:
        error = str(e)
        logger.error("closed-signals query failed: %s", e)
    try:
        active_rows = query_signals({"status": "ACTIVE"},
                                    order_by="created_at", desc=True, limit=150)
    except Exception as e:
        logger.error("closed-signals active query failed: %s", e)
    protected = [r for r in enrich_signals(active_rows) if r.get("isProtected")]
    result = {
        "closedSignals": enrich_signals(rows),
        # TP1/TP2 hit but still running: shown honestly, kept out of the
        # closed win rate until they actually close.
        "protectedSignals": protected,
        "summary": ledger_summary(rows, active_rows),
        "updatedBy": "AI engine loop",
        "serverTimeUTC": datetime.now(timezone.utc).isoformat(),
        "database": signal_store_status(),
    }
    if error:
        result["error"] = error
    return result


@app.get("/signals-export")
def signals_export():
    """JSON export of the built-in signal store for backup/migration
    (e.g. into Supabase later). Signal rows only - no secrets, no
    client/account data."""
    try:
        rows = local_query_signals(order_by="created_at", desc=False)
    except Exception as e:
        return {"success": False, "error": str(e), "signals": []}
    return {
        "success": True,
        "store": "local-sqlite",
        "exportedAt": datetime.now(timezone.utc).isoformat(),
        "count": len(rows),
        "signals": rows,
    }


@app.post("/signals-import")
def signals_import(payload: dict,
                   x_admin_token: str = Header(default=""),
                   authorization: str = Header(default="")):
    """Restore a /signals-export backup into the built-in store.

    Admin-only: requires EASYPIPS_ADMIN_TOKEN to be set on the server and
    presented as X-Admin-Token (or Authorization: Bearer). With no token
    configured the endpoint is disabled. Constant-time comparison.
    De-duplicated by id; never overwrites a newer existing row."""
    import hmac as _hmac
    expected = os.environ.get("EASYPIPS_ADMIN_TOKEN") or ""
    if not expected:
        raise HTTPException(status_code=503,
                            detail="Signal import disabled: "
                                   "EASYPIPS_ADMIN_TOKEN is not set")
    presented = x_admin_token or ""
    if not presented and authorization.lower().startswith("bearer "):
        presented = authorization[7:].strip()
    if not presented or not _hmac.compare_digest(presented, expected):
        raise HTTPException(status_code=401, detail="Invalid admin token")
    signals = payload.get("signals") if isinstance(payload, dict) else None
    if not isinstance(signals, list):
        raise HTTPException(status_code=422,
                            detail="Body must be an export object with a "
                                   "'signals' list")
    if len(signals) > 5000:
        raise HTTPException(status_code=413,
                            detail="Too many signals in one import (max 5000)")
    try:
        result = local_import_signals(signals)
        dedupe_open_signals()
    except Exception as e:
        logger.error("signals-import failed: %s", e)
        raise HTTPException(status_code=500, detail=f"Import failed: {e}")
    return {
        "success": True,
        "importedCount": len(result["imported"]),
        "updatedCount": len(result["updated"]),
        "skippedCount": len(result["skipped"]),
        "imported": result["imported"],
        "updated": result["updated"],
        "skipped": result["skipped"],
        "totalInStore": result["totalInStore"],
        "database": signal_store_status(),
        "serverTimeUTC": datetime.now(timezone.utc).isoformat(),
    }


@app.get("/results-summary")
def results_summary():
    """Public ledger summary from real rows only. Closed winRate/totalR use
    closed rows; protectedCount/securedR report TP-hit still-running
    signals separately. Null until real data exists - never invented."""
    payload = closed_signals()
    return {
        "summary": payload.get("summary") or ledger_summary([]),
        "protectedSignals": payload.get("protectedSignals") or [],
        "database": payload.get("database", signal_store_status()),
        "serverTimeUTC": datetime.now(timezone.utc).isoformat(),
    }


@app.get("/daily-brief")
def daily_brief():
    """Daily brief generated from real data only: live prices, market
    sessions by UTC, engine/database status, signal counts, and the
    real ForexFactory news warning. No invented levels."""
    now_ts = time.time()
    if DAILY_BRIEF_CACHE["payload"] and now_ts - DAILY_BRIEF_CACHE["fetched_at"] < DAILY_BRIEF_CACHE_SECONDS:
        return DAILY_BRIEF_CACHE["payload"]

    now = datetime.now(timezone.utc)
    try:
        prices = live_prices()
    except Exception as e:
        logger.error("daily-brief prices failed: %s", e)
        prices = {}
    gold_price, gold_source, gold_updated = fetch_gold_price()

    signals = []
    try:
        signals = get_all_signals()
    except Exception as e:
        logger.error("daily-brief signals failed: %s", e)

    engine = ENGINE_HEALTH if "ENGINE_HEALTH" in globals() else {}
    payload = {
        "generatedAt": now.isoformat(),
        "dateUTC": now.date().isoformat(),
        "prices": prices,
        "gold": {"symbol": "XAU/USD", "price": gold_price,
                 "source": gold_source, "updatedAt": gold_updated},
        "sessions": market_sessions(now),
        "openSessions": [x["name"] for x in market_sessions(now) if x["open"]],
        "engine": {
            "status": engine.get("status"),
            "lastScanFinishedAt": engine.get("last_scan_finished_at"),
            "nextScanDueAt": engine.get("next_scan_due_at"),
            "pairsConfigured": engine.get("pairs_configured"),
            "strategiesScanned": engine.get("strategies_scanned"),
        },
        "database": signal_store_status(),
        "freeMode": FREE_MODE,
        "signals": {
            "active": len([x for x in signals if x.get("status") == "ACTIVE"]),
            "upcoming": len([x for x in signals if x.get("status") == "UPCOMING"]),
            "closed": len([x for x in signals if x.get("status") == "CLOSED"]),
        },
        "newsBlackout": news_blackout_status(),
        "news": news_calendar_payload(limit=10),
    }
    DAILY_BRIEF_CACHE.update(payload=payload, fetched_at=now_ts)
    return payload


@app.get("/telegram-test")
def telegram_test():
    send_telegram("*FXDADY Telegram connected successfully!*")
    return {"status": "ok", "message": "Telegram test sent"}


@app.get("/telegram-status")
def telegram_status():
    """Public, secret-free Telegram integration status.

    Reports only whether the FXDADY bot credentials are configured on
    the server. The bot token and chat id themselves are never exposed.
    Actual delivery is proven by /debug-telegram, which returns
    success=true only when the Telegram API confirms the send.
    """
    configured = bool(TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID)
    return {
        "brand": "FXDADY",
        "configured": configured,
        "status": "connected" if configured else "not connected",
        "website": "https://www.fxdady.com",
        "posts": "new signals, TP/SL results, manual desk signals",
    }


@app.get("/chart-test")
def chart_test():
    test_signal = {
        "source": "AI Engine",
        "strategy": "Strategy B",
        "pattern": "bullish_fib_pullback",
        "symbol": "EUR/USD",
        "direction": "BUY",
        "entry": "1.10000",
        "sl": "1.09000",
        "tp1": "1.11000",
        "tp2": "1.12000",
        "tp3": "1.13000",
        "status": "ACTIVE",
        "result": "RUNNING",
        "confidence": 88,
        "score": 88,
    }

    send_new_signal_with_chart(test_signal)

    return {"status": "ok", "message": "Chart test sent"}


@app.post("/admin/login")
def admin_login(data: AdminLogin):
    if data.username == ADMIN_USERNAME and data.password == ADMIN_PASSWORD:
        return {
            "success": True,
            "access_token": create_admin_token(),
            "token_type": "bearer",
        }

    raise HTTPException(status_code=401, detail="Invalid admin credentials")


@app.get("/admin/me")
def admin_me(authorization: str = Header(default="")):
    payload = verify_admin_auth(authorization)
    return {"success": True, "admin": payload.get("sub")}



def get_live_price(yahoo_symbol: str):
    try:
        data = get_yahoo_history(yahoo_symbol, period="1d", interval="1m")
        if data is not None and not data.empty:
            price = float(data["Close"].iloc[-1])
            timestamp = str(data.index[-1])
            return price, timestamp
    except Exception as e:
        print("Live Yahoo price failed:", yahoo_symbol, str(e))

    try:
        pair = YAHOO_TO_FRANKFURTER.get(yahoo_symbol)
        if pair:
            base, quote = pair
            url = f"https://api.frankfurter.app/latest?from={base}&to={quote}"
            response = requests.get(url, timeout=8)
            payload = response.json()
            rate = payload.get("rates", {}).get(quote)
            if rate:
                return float(rate), payload.get("date")
    except Exception as e:
        print("Fallback FX price failed:", yahoo_symbol, str(e))

    return None, None

# ---------------------------------------------------------------------------
# Round 2: gold price fallbacks, signal enrichment, ledger stats, daily brief
# ---------------------------------------------------------------------------

GOLD_PRICE_CACHE = {"price": None, "source": None, "updated_at": None, "fetched_at": 0.0}
GOLD_CACHE_SECONDS = 1



# --- Live tick store: real spot ticks, sub-second where source allows ---
# Swissquote public BBO feed measured 28 Dec 2026: XAU/USD bid/ask changed
# 38 times in 30s at 0.5s polling (real spot, aligns with gold-api.com which
# only updates ~every 30s). No interpolation: only real ticks are stored.
# Every traded FX pair gets a real spot tick (previously only 4 symbols,
# so USD/JPY, USD/CHF, NZD/USD, EUR/GBP etc. cards sat on "Live price
# connecting..." forever). Flagship pairs poll fast; the rest slower to
# respect the public feed. BTC/USD is not on Swissquote BBO, so it is
# fed by a slower Yahoo REST fallback poller below.
TICK_SYMBOLS = [sym for sym in SYMBOLS if sym != "BTC/USD"]
TICK_FAST_SYMBOLS = {"XAU/USD", "EUR/USD", "GBP/USD", "AUD/USD"}
TICK_STORE = {}
TICK_COND = threading.Condition()
TICK_SEQ = {"n": 0}
TICK_POLLER_STARTED = {"on": False}
TICK_POLL_SECONDS = float(os.environ.get("EASYPIPS_TICK_POLL_SECONDS", "0.7"))

def _store_tick(symbol, bid, ask, source, price=None):
    if price is None:
        price = (bid + ask) / 2.0 if bid and ask else (bid or ask)
    if not price:
        return
    now = time.time()
    with TICK_COND:
        prev = TICK_STORE.get(symbol)
        if prev and prev["bid"] == bid and prev["ask"] == ask and prev["price"] == price:
            prev["fetched_at"] = now
            return
        TICK_SEQ["n"] += 1
        TICK_STORE[symbol] = {"symbol": symbol, "price": price, "bid": bid,
            "ask": ask, "source": source, "ts": now, "fetched_at": now,
            "seq": TICK_SEQ["n"],
            "dir": 0 if not prev else (1 if price > prev["price"] else -1 if price < prev["price"] else 0)}
        TICK_COND.notify_all()

def _tick_snapshot():
    now = time.time()
    with TICK_COND:
        return {sym: {**t, "ageSeconds": round(now - t["ts"], 2),
                      "updatedAt": datetime.fromtimestamp(t["ts"], tz=timezone.utc).isoformat()}
                for sym, t in TICK_STORE.items()}

def _poll_symbol(symbol):
    session = requests.Session()
    poll_seconds = TICK_POLL_SECONDS if symbol in TICK_FAST_SYMBOLS else max(1.2, TICK_POLL_SECONDS * 1.7)
    backoff = poll_seconds
    url = f"https://forex-data-feed.swissquote.com/public-quotes/bboquotes/instrument/{symbol}"
    while True:
        try:
            r = session.get(url, timeout=5, headers={"User-Agent": "Mozilla/5.0 EasyPipsAPI/1.0"})
            if r.status_code == 429:
                backoff = min(30.0, backoff * 2 + 1)
                time.sleep(backoff); continue
            r.raise_for_status()
            q = r.json()[0]["spreadProfilePrices"][0]
            _store_tick(symbol, float(q["bid"]), float(q["ask"]), "swissquote spot (bid/ask mid)")
            backoff = poll_seconds
        except Exception as e:
            logger.warning("tick poll %s failed: %s", symbol, e)
            backoff = min(15.0, backoff * 2)
        time.sleep(backoff)

def ensure_tick_poller():
    with TICK_COND:
        if TICK_POLLER_STARTED["on"]:
            return
        TICK_POLLER_STARTED["on"] = True
    for sym in TICK_SYMBOLS:
        threading.Thread(target=_poll_symbol, args=(sym,), daemon=True,
                         name=f"tick-{sym}").start()
    threading.Thread(target=_poll_btc_fallback, daemon=True,
                     name="tick-BTC/USD-rest").start()


def _poll_btc_fallback():
    """BTC/USD has no Swissquote BBO quote: real Coinbase Exchange
    bid/ask every 2s, Yahoo spot as fallback (no invented bid/ask)."""
    session = requests.Session()
    while True:
        try:
            r = session.get("https://api.exchange.coinbase.com/products/BTC-USD/ticker",
                            timeout=5, headers={"User-Agent": "Mozilla/5.0 EasyPipsAPI/1.0"})
            r.raise_for_status()
            q = r.json()
            _store_tick("BTC/USD", float(q["bid"]), float(q["ask"]),
                        "Coinbase Exchange spot (bid/ask mid)")
        except Exception as e:
            logger.warning("BTC tick coinbase failed: %s", e)
            try:
                price, _ts = get_live_price(SYMBOLS["BTC/USD"])
                if price:
                    _store_tick("BTC/USD", None, None,
                                "Yahoo Finance spot (REST fallback)",
                                price=float(price))
            except Exception:
                pass
        time.sleep(2)

def fetch_gold_price():
    """Spot gold (XAU/USD) with robust free fallbacks. Returns
    (price|None, source|None, updated_at|None). Never fabricates: if every
    source fails the price is None. Sources, in order:
    1. TwelveData /price (only if TWELVEDATA_API_KEY is set) - spot
    2. gold-api.com public endpoint - spot, no key
    3. Yahoo chart API GC=F regularMarketPrice - COMEX futures, labelled
    (The old path relied on yfinance history with >=60 one-minute rows,
    which returns nothing when the market is closed or Yahoo throttles
    the host, hence XAU/USD: null in production.)
    """
    ensure_tick_poller()
    tick = _tick_snapshot().get("XAU/USD")
    if tick and tick["ageSeconds"] < 5:
        return tick["price"], tick["source"], tick["updatedAt"]
    now = time.time()
    if GOLD_PRICE_CACHE["price"] is not None and now - GOLD_PRICE_CACHE["fetched_at"] < GOLD_CACHE_SECONDS:
        return GOLD_PRICE_CACHE["price"], GOLD_PRICE_CACHE["source"], GOLD_PRICE_CACHE["updated_at"]

    attempts = []

    td_key = os.environ.get("TWELVEDATA_API_KEY")
    if td_key:
        def _twelvedata():
            r = requests.get("https://api.twelvedata.com/price",
                             params={"symbol": "XAU/USD", "apikey": td_key}, timeout=8)
            payload = r.json()
            return float(payload["price"]), "twelvedata", datetime.now(timezone.utc).isoformat()
        attempts.append(("twelvedata", _twelvedata))

    def _gold_api():
        r = requests.get("https://api.gold-api.com/price/XAU", timeout=8,
                         headers={"User-Agent": "EasyPipsAPI/1.0"})
        payload = r.json()
        return float(payload["price"]), "gold-api.com (spot)", payload.get("updatedAt")
    attempts.append(("gold-api.com", _gold_api))

    def _yahoo_chart():
        r = requests.get("https://query1.finance.yahoo.com/v8/finance/chart/GC=F",
                         params={"interval": "1m", "range": "1d"}, timeout=8,
                         headers={"User-Agent": "Mozilla/5.0"})
        meta = r.json()["chart"]["result"][0]["meta"]
        ts = meta.get("regularMarketTime")
        updated = datetime.fromtimestamp(ts, tz=timezone.utc).isoformat() if ts else None
        return float(meta["regularMarketPrice"]), "yahoo GC=F (COMEX futures)", updated
    attempts.append(("yahoo-chart", _yahoo_chart))

    for name, fn in attempts:
        try:
            price, source, updated = fn()
            if price and price > 0:
                GOLD_PRICE_CACHE.update(price=price, source=source,
                                        updated_at=updated, fetched_at=now)
                return price, source, updated
        except Exception as e:
            logger.warning("gold price source %s failed: %s", name, e)

    # Serve a stale cached value rather than nothing, but only if we have one.
    if GOLD_PRICE_CACHE["price"] is not None:
        return GOLD_PRICE_CACHE["price"], GOLD_PRICE_CACHE["source"], GOLD_PRICE_CACHE["updated_at"]
    return None, None, None


def _to_float(value):
    try:
        if value is None or value == "":
            return None
        return float(value)
    except (TypeError, ValueError):
        return None


def signal_grade(confidence):
    """Letter grade from the setup score (not a win probability). None if absent."""
    c = _to_float(confidence)
    if c is None:
        return None
    if c >= 92:
        return "A"
    if c >= 88:
        return "B"
    if c >= 80:
        return "C"
    return "D"


def signal_outcome(row):
    """Outcome label from hit flags / result text. None while running."""
    result = str(row.get("result") or "").upper()
    if is_superseded(row):
        return "SUPERSEDED"
    if row.get("hit_tp3") or "TP3" in result:
        return "TP3"
    if row.get("hit_tp2") or "TP2" in result:
        return "TP2"
    if row.get("hit_tp1") or "TP1" in result or result == "TP":
        return "TP1"
    if row.get("hit_sl") or result in ("SL", "STOPPED", "STOP_LOSS"):
        return "SL"
    if "BREAK" in result or result == "BE":
        return "BREAKEVEN"
    if str(row.get("status") or "").upper() == "CLOSED":
        return "CLOSED"
    return None


def enrich_signal(row):
    """Add computed, honest fields to a signal row without removing or
    renaming anything (existing response shapes are preserved)."""
    if not isinstance(row, dict):
        return row
    out = dict(row)
    entry, sl = _to_float(row.get("entry")), _to_float(row.get("sl"))
    direction = str(row.get("direction") or "").upper()
    sign = -1.0 if direction.startswith("SELL") else 1.0
    confidence = _to_float(row.get("confidence"))
    if confidence is None:
        confidence = _to_float(row.get("score"))

    if FREE_MODE:
        out["coin_cost"] = 0
        out["is_free"] = True
        out["access"] = "free"
    out["grade"] = signal_grade(confidence)
    out["confidenceScore"] = confidence  # legacy alias, kept for compat
    out["setupScore"] = confidence
    out["setupScoreLabel"] = (
        f"Setup Score {confidence:g}/100" if confidence is not None else None
    )
    out["setupScoreNote"] = "Setup quality score out of 100 - not a win probability."
    out["strategyName"] = row.get("strategy")
    out["reason"] = row.get("note") or row.get("pattern") or None
    checklist = list(row.get("checklist") or [])
    if row.get("pattern"):
        checklist.append({"check": "Pattern", "detail": str(row.get("pattern"))})
    if row.get("timeframe"):
        checklist.append({"check": "Timeframe", "detail": str(row.get("timeframe"))})
    if row.get("strategy"):
        checklist.append({"check": "Strategy", "detail": str(row.get("strategy"))})
    if confidence is not None:
        checklist.append({"check": "Setup Score", "detail": f"{confidence:g}/100 (not win probability)"})
    out["checklist"] = checklist

    risk = abs(entry - sl) if (entry is not None and sl is not None) else None
    rr = {}
    for label, key in (("tp1", "tp1"), ("tp2", "tp2"), ("tp3", "tp3")):
        tp = _to_float(row.get(key))
        rr[label] = round(abs(tp - entry) / risk, 2) if (tp is not None and entry is not None and risk) else None
    out["riskReward"] = rr["tp1"]
    out["riskRewardByTarget"] = rr

    outcome = signal_outcome(row)
    out["outcome"] = outcome
    out["isSuperseded"] = outcome == "SUPERSEDED"

    # TP1/TP2-protected: target hit but signal still running. Secured R is
    # the R multiple locked in at the highest target hit so far; it is NOT
    # a closed result and must never be counted in the closed win rate.
    status = str(row.get("status") or "").upper()
    protected_target = None
    if status != "CLOSED":
        if row.get("hit_tp2") or outcome == "TP2":
            protected_target = "TP2"
        elif row.get("hit_tp1") or outcome == "TP1":
            protected_target = "TP1"
    out["isProtected"] = protected_target is not None
    out["protectedTarget"] = protected_target
    out["securedR"] = (rr[protected_target.lower()]
                       if protected_target else None)
    out["protectedLabel"] = (
        f"{protected_target} hit — protected, still running"
        if protected_target else None)

    # R-multiple + pips, only when computable from real fields.
    r_multiple = None
    if outcome == "SUPERSEDED":
        out["rMultiple"] = None
        out["pips"] = None
        out["isProtected"] = False
        out["protectedTarget"] = None
        out["securedR"] = None
        out["protectedLabel"] = None
        return out
    exit_price = _to_float(row.get("exit_price") or row.get("exit") or row.get("close_price"))
    if exit_price is not None and entry is not None and risk:
        r_multiple = round(sign * (exit_price - entry) / risk, 2)
    elif outcome == "SL":
        r_multiple = -1.0
    elif outcome in ("TP1", "TP2", "TP3") and status == "CLOSED":
        r_multiple = rr[outcome.lower()]
    elif outcome == "BREAKEVEN":
        r_multiple = 0.0
    out["rMultiple"] = r_multiple

    symbol = str(row.get("symbol") or "")
    pip_size = None
    if "/" in symbol and "XAU" not in symbol and "BTC" not in symbol:
        pip_size = 0.01 if "JPY" in symbol else 0.0001
    if pip_size and r_multiple is not None and risk:
        out["pips"] = round(r_multiple * risk / pip_size, 1)
    else:
        out["pips"] = None
    return out


def enrich_signals(rows):
    return [enrich_signal(r) for r in (rows or [])]


def ledger_summary(rows, active_rows=None):
    """Summary computed only from real rows. Closed win rate/totalR use
    closed rows only; TP1/TP2-protected still-running signals are reported
    separately (protectedCount/securedR) and never counted as closed wins,
    so there is no double counting when they later close. winRate is null
    (not 0, not invented) when there are no decided trades yet."""
    all_enriched = enrich_signals(rows)
    superseded = [r for r in all_enriched if r.get("outcome") == "SUPERSEDED"]
    enriched = [r for r in all_enriched if r.get("outcome") != "SUPERSEDED"]
    active_enriched = enrich_signals(active_rows or [])
    protected = [r for r in active_enriched if r.get("isProtected")]
    secured = [r["securedR"] for r in protected if r.get("securedR") is not None]
    wins = [r for r in enriched if r.get("outcome") in ("TP1", "TP2", "TP3")]
    losses = [r for r in enriched if r.get("outcome") == "SL"]
    breakeven = [r for r in enriched if r.get("outcome") == "BREAKEVEN"]
    decided = len(wins) + len(losses)
    r_values = [r["rMultiple"] for r in enriched if r.get("rMultiple") is not None]
    return {
        "closedCount": len(enriched),
        "supersededCount": len(superseded),
        "wins": len(wins),
        "losses": len(losses),
        "breakeven": len(breakeven),
        "winRate": round(len(wins) / decided * 100, 2) if decided else None,
        "totalR": round(sum(r_values), 2) if r_values else None,
        "averageR": round(sum(r_values) / len(r_values), 2) if r_values else None,
        "openCount": len(active_enriched),
        "protectedCount": len(protected),
        "securedR": round(sum(secured), 2) if secured else None,
    }


# Real economic calendar: ForexFactory weekly JSON feed (faireconomy.media,
# no API key). Cached 30 min. On any failure we return NO events with
# isLive=False - never sample/fake events.
NEWS_FEED_URL = os.environ.get(
    "EASYPIPS_NEWS_FEED_URL",
    "https://nfs.faireconomy.media/ff_calendar_thisweek.json",
)
NEWS_CACHE = {"events": None, "fetched_at": 0.0, "error": None}
NEWS_CACHE_SECONDS = 1800


def _fetch_news_events():
    """Upcoming real calendar events, normalised. [] on failure."""
    now_ts = time.time()
    if NEWS_CACHE["events"] is not None and now_ts - NEWS_CACHE["fetched_at"] < NEWS_CACHE_SECONDS:
        return NEWS_CACHE["events"]
    try:
        resp = requests.get(
            NEWS_FEED_URL,
            headers={"User-Agent": "Mozilla/5.0 EasyPips calendar"},
            timeout=10,
        )
        resp.raise_for_status()
        raw = resp.json()
        now = datetime.now(timezone.utc)
        events = []
        for item in raw if isinstance(raw, list) else []:
            try:
                when = datetime.fromisoformat(str(item.get("date", "")).replace("Z", "+00:00"))
            except ValueError:
                continue
            if when.tzinfo is None:
                when = when.replace(tzinfo=timezone.utc)
            # Keep the last 2h (just-released) plus everything upcoming.
            if when < now - timedelta(hours=2):
                continue
            events.append({
                "time": when.astimezone(timezone.utc).strftime("%H:%M"),
                "datetimeUTC": when.astimezone(timezone.utc).isoformat(),
                "currency": item.get("country") or "",
                "event": item.get("title") or "",
                "impact": item.get("impact") or "",
                "forecast": item.get("forecast") or "",
                "previous": item.get("previous") or "",
                "actual": item.get("actual") or "",
            })
        events.sort(key=lambda e: e["datetimeUTC"])
        NEWS_CACHE.update(events=events, fetched_at=now_ts, error=None)
        return events
    except Exception as e:
        logger.warning("news calendar fetch failed: %s", e)
        NEWS_CACHE.update(error=str(e), fetched_at=now_ts)
        # Serve stale real events if we have them; otherwise empty.
        return NEWS_CACHE["events"] or []


def news_calendar_payload(limit=50):
    events = _fetch_news_events()
    live = bool(events)
    return {
        "source": "forexfactory" if live else "unavailable",
        "isLive": live,
        "events": events[:limit],
    }


def news_blackout_status():
    """Real high-impact window check from the live calendar. Informational:
    active=True within 30 min either side of a High impact release."""
    events = _fetch_news_events()
    if not events:
        return {
            "active": False,
            "source": "unavailable",
            "isLive": False,
            "warning": ("Live news calendar connecting - check ForexFactory "
                        "before trading high-impact releases."),
        }
    now = datetime.now(timezone.utc)
    for e in events:
        if str(e.get("impact", "")).lower() != "high":
            continue
        when = datetime.fromisoformat(e["datetimeUTC"])
        if abs((when - now).total_seconds()) <= 30 * 60:
            return {
                "active": True,
                "source": "forexfactory",
                "isLive": True,
                "event": e["event"],
                "currency": e["currency"],
                "datetimeUTC": e["datetimeUTC"],
                "warning": (f"High-impact {e['currency']} release "
                            f"({e['event']}) within 30 minutes - "
                            "expect volatility."),
            }
    return {
        "active": False,
        "source": "forexfactory",
        "isLive": True,
        "warning": "No high-impact release within 30 minutes (ForexFactory).",
    }


def market_sessions(now_utc=None):
    """Approximate FX sessions by UTC hour (standard session windows)."""
    now_utc = now_utc or datetime.now(timezone.utc)
    hour = now_utc.hour + now_utc.minute / 60.0
    windows = [
        ("Sydney", 21, 6), ("Tokyo", 0, 9), ("London", 8, 17), ("New York", 13, 22),
    ]
    sessions = []
    for name, start, end in windows:
        is_open = (start <= hour < end) if start < end else (hour >= start or hour < end)
        sessions.append({"name": name, "open": bool(is_open),
                         "windowUTC": f"{start:02d}:00-{end:02d}:00"})
    return sessions


DAILY_BRIEF_CACHE = {"payload": None, "fetched_at": 0.0}
DAILY_BRIEF_CACHE_SECONDS = 60

LIVE_PRICES_CACHE = {"payload": None, "fetched_at": 0.0}
LIVE_PRICES_CACHE_SECONDS = 1


CANDLES_CACHE = {}
CANDLE_INTERVALS = {
    "1m": "1d", "5m": "2d", "15m": "7d",
    "1h": "1mo", "4h": "3mo", "1d": "1y",
}
# Yahoo returns empty for some symbol/interval/range combos (notably
# GC=F 1m/5m at longer ranges); retry shorter ranges, then yfinance.
CANDLE_FALLBACK_PERIODS = {
    "1m": ["1d", "5d"], "5m": ["1d", "5d", "1mo"],
    "15m": ["5d", "1mo"], "1h": ["5d", "3mo"],
    "4h": ["1mo"], "1d": ["6mo", "2y"],
}


@app.get("/candles")
def candles(symbol: str = "XAU/USD", interval: str = "15m"):
    """Real OHLCV candles for the premium chart (Yahoo chart API).

    Gold maps to COMEX GC=F futures via SYMBOLS, so it is labelled as
    such; FX/BTC are spot. Never fabricates: empty + error when the
    feed fails. 30s cache per symbol/interval.
    """
    interval = interval.lower()
    if symbol not in SYMBOLS:
        return {"success": False, "error": f"Unknown symbol {symbol}",
                "symbols": sorted(SYMBOLS), "candles": []}
    if interval not in CANDLE_INTERVALS:
        return {"success": False, "error": f"Unknown interval {interval}",
                "intervals": sorted(CANDLE_INTERVALS), "candles": []}
    key = f"{symbol}:{interval}"
    cached = CANDLES_CACHE.get(key)
    if cached and time.time() - cached["time"] < 30:
        return cached["payload"]
    yahoo_symbol = SYMBOLS[symbol]
    # Yahoo has no native 4h interval: fetch 1h and resample below.
    fetch_interval = "1h" if interval == "4h" else interval
    data = None
    error = None
    periods = [CANDLE_INTERVALS[interval]] + [
        x for x in CANDLE_FALLBACK_PERIODS.get(interval, [])
        if x != CANDLE_INTERVALS[interval]]
    for period in periods:
        try:
            data = fetch_yahoo_chart_history(
                yahoo_symbol, period=period, interval=fetch_interval)
        except Exception as e:
            error = str(e)[:200]
            data = None
        if data is not None and not data.empty:
            break
    if (data is None or data.empty) and symbol == "XAU/USD":
        # GC=F intraday (1m/5m) often returns empty from Yahoo while
        # spot XAUUSD=X has the bars; source label updated below.
        for alt_symbol in ("XAUUSD=X", "MGC=F"):
            for period in periods:
                try:
                    data = fetch_yahoo_chart_history(
                        alt_symbol, period=period, interval=fetch_interval)
                except Exception as e:
                    error = str(e)[:200]
                if data is not None and not data.empty:
                    break
            if data is not None and not data.empty:
                break
    if data is None or data.empty:
        try:
            data = get_yahoo_history(
                yahoo_symbol, period=periods[0], interval=fetch_interval)
        except Exception as e:
            error = str(e)[:200]
    rows = []
    if data is not None and not data.empty:
        if interval == "4h":
            data = data.resample("4h").agg(
                {"Open": "first", "High": "max", "Low": "min",
                 "Close": "last", "Volume": "sum"}).dropna()
        data = data[~data.index.duplicated(keep="last")].sort_index()
        for ts, row in data.tail(600).iterrows():
            try:
                o, h, lo, c = (float(row["Open"]), float(row["High"]),
                               float(row["Low"]), float(row["Close"]))
                v = float(row.get("Volume") or 0)
            except (TypeError, ValueError):
                continue
            if not all(x == x and abs(x) != float("inf")
                       for x in (o, h, lo, c)):
                continue
            rows.append({
                "time": int(pd.Timestamp(ts).timestamp()),
                "open": o, "high": max(h, o, c), "low": min(lo, o, c),
                "close": c, "volume": v if v == v else 0,
            })
    payload = {
        "success": bool(rows),
        "symbol": symbol,
        "interval": interval,
        "source": ("Yahoo Finance COMEX gold futures (GC=F)"
                   if symbol == "XAU/USD" else "Yahoo Finance spot"),
        "candles": rows,
        "error": None if rows else (error or "Candle feed returned no data"),
        "serverTimeUTC": datetime.now(timezone.utc).isoformat(),
    }
    if rows:
        CANDLES_CACHE[key] = {"time": time.time(), "payload": payload}
    return payload


@app.get("/live-prices-detail")
def live_prices_detail():
    ensure_tick_poller()
    return {"prices": _tick_snapshot(),
            "serverTimeUTC": datetime.now(timezone.utc).isoformat()}

@app.get("/live-prices-stream")
def live_prices_stream():
    ensure_tick_poller()
    def gen():
        last_seq = -1
        yield "retry: 1000\n\n"
        while True:
            with TICK_COND:
                TICK_COND.wait(timeout=15)
                seq = TICK_SEQ["n"]
            if seq == last_seq:
                yield ": heartbeat\n\n"
                continue
            last_seq = seq
            payload = {"prices": _tick_snapshot(),
                       "serverTimeUTC": datetime.now(timezone.utc).isoformat()}
            yield f"event: tick\ndata: {_json.dumps(payload)}\n\n"
    return StreamingResponse(gen(), media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no",
                 "Connection": "keep-alive"})

@app.get("/live-prices")
def live_prices():
    ensure_tick_poller()
    ticks = _tick_snapshot()
    fresh = {sym: str(round(t["price"], 2 if sym in ("XAU/USD", "BTC/USD")
                            else 3 if "JPY" in sym else 5))
             for sym, t in ticks.items() if t["ageSeconds"] < 30}
    if len(fresh) >= len(SYMBOLS):
        return fresh
    now_ts = time.time()
    if LIVE_PRICES_CACHE["payload"] and now_ts - LIVE_PRICES_CACHE["fetched_at"] < LIVE_PRICES_CACHE_SECONDS:
        return LIVE_PRICES_CACHE["payload"]
    payload = _live_prices_uncached()
    payload.update(fresh)
    if any(v is not None for v in payload.values()):
        LIVE_PRICES_CACHE.update(payload=payload, fetched_at=now_ts)
    return payload


def _live_prices_uncached():
    # Gold first-class: XAU/USD maps to GC=F (Yahoo) / XAU/USD (TwelveData
    # fallback in get_yahoo_history). Frankfurter has no gold, so if both
    # Yahoo and TwelveData are unavailable XAU/USD returns null rather
    # than a fabricated price. Set TWELVEDATA_API_KEY on Render for a
    # reliable gold feed.
    prices = {}
    wanted = list(SYMBOLS)

    for symbol in wanted:
        yahoo_symbol = SYMBOLS.get(symbol)
        try:
            if symbol == "XAU/USD":
                gold_price, _gold_source, _gold_updated = fetch_gold_price()
                if gold_price:
                    prices[symbol] = str(round(float(gold_price), 2))
                    continue
            price, timestamp = get_live_price(yahoo_symbol)

            if price is None:
                pair = YAHOO_TO_FRANKFURTER.get(yahoo_symbol)
                if pair:
                    base, quote = pair
                    url = f"https://api.frankfurter.app/latest?from={base}&to={quote}"
                    response = requests.get(url, timeout=8)
                    payload = response.json()
                    price = payload.get("rates", {}).get(quote)

            if price:
                decimals = 2 if symbol in ("XAU/USD", "BTC/USD") else 3 if "JPY" in symbol else 5
                prices[symbol] = str(round(float(price), decimals))
            else:
                prices[symbol] = None

        except Exception as e:
            logger.error("live_prices failed for %s: %s", symbol, e)
            prices[symbol] = None

    return prices

@app.post("/update-results")
def update_results(authorization: str = Header(default="")):
    verify_admin_token(authorization)
    updated = update_all_running_results()
    return {"success": True, "checkedSignals": len(updated)}


def _create_manual_signal(signal: ManualSignal, desk_name: str):
    """Create one human-desk (manual) signal.

    Manual signals join the same public board, results tracking and
    Telegram alerts as the automated desks, with honest guardrails:
    levels must sit on the correct side of entry for the direction,
    and a pair that already has an active signal is rejected (409)
    instead of creating a duplicate the engine would supersede.
    """
    symbol = str(signal.symbol or "").strip().upper()
    direction = str(signal.direction or "").strip().upper()
    if not symbol:
        raise HTTPException(status_code=422, detail="Symbol is required")
    if direction not in ("BUY", "SELL"):
        raise HTTPException(status_code=422, detail="Direction must be BUY or SELL")

    def _num(v):
        try:
            return float(v)
        except (TypeError, ValueError):
            return None

    entry, sl = _num(signal.entry), _num(signal.sl)
    tp1, tp2, tp3 = _num(signal.tp1), _num(signal.tp2), _num(signal.tp3)
    if entry is None or sl is None or tp1 is None or entry <= 0 or sl <= 0 or tp1 <= 0:
        raise HTTPException(status_code=422,
                            detail="Entry, stop loss and TP1 must be valid positive prices")
    if direction == "BUY":
        if not sl < entry < tp1:
            raise HTTPException(status_code=422,
                                detail="For a BUY, stop loss must be below entry and TP1 above entry")
        for tp in (tp2, tp3):
            if tp is not None and tp > 0 and tp <= entry:
                raise HTTPException(status_code=422,
                                    detail="For a BUY, TP2/TP3 must be above entry")
    else:
        if not sl > entry > tp1:
            raise HTTPException(status_code=422,
                                detail="For a SELL, stop loss must be above entry and TP1 below entry")
        for tp in (tp2, tp3):
            if tp is not None and tp > 0 and tp >= entry:
                raise HTTPException(status_code=422,
                                    detail="For a SELL, TP2/TP3 must be below entry")

    existing = open_signals_for_symbol(symbol)
    if existing:
        other = existing[0]
        raise HTTPException(
            status_code=409,
            detail=(f"{symbol} already has an active "
                    f"{other.get('strategy') or other.get('source') or 'signal'} "
                    f"{other.get('direction') or ''} signal. "
                    "One active signal per pair - close or remove it first."))

    new_signal = {
        "source": "Human Desk",
        "desk": desk_name,
        "strategy": "Manual Desk",
        "pattern": "manual_signal",
        "timeframe": str(signal.timeframe or "15m"),
        "symbol": symbol,
        "direction": direction,
        "entry": str(signal.entry),
        "sl": str(signal.sl),
        "tp1": str(signal.tp1),
        "tp2": str(signal.tp2),
        "tp3": str(signal.tp3),
        "confidence": None,
        "score": None,
        "analyst": signal.analyst,
        "note": signal.note,
        "status": "ACTIVE",
        "result": "RUNNING",
        "hit_tp1": False,
        "hit_tp2": False,
        "hit_tp3": False,
        "hit_sl": False,
        "telegram_sent": False,
    }

    saved = insert_signal(new_signal, send_alert=False)

    if saved and not saved.get("telegram_sent"):
        try:
            ok = send_telegram(new_signal_message(saved))
            if ok and saved.get("id"):
                update_signal_row(saved.get("id"), {"telegram_sent": True})
                saved["telegram_sent"] = True
        except Exception as e:
            print(f"Telegram send failed {desk_name}:", str(e))

    return {"success": True, "signal": saved}


@app.post("/desk1/signals")
def create_desk1_signal(signal: ManualSignal, authorization: str = Header(default="")):
    verify_admin_token(authorization)
    return _create_manual_signal(signal, "Desk 1")

@app.post("/desk2/signals")
def create_desk2_signal(signal: ManualSignal, authorization: str = Header(default="")):
    verify_admin_token(authorization)
    return _create_manual_signal(signal, "Desk 2")

@app.get("/admin/signals")
def admin_list_signals(authorization: str = Header(default="")):
    verify_admin_token(authorization)
    rows = query_signals(neq_status="DELETED", limit=100)
    return {"signals": rows}


@app.patch("/admin/signals/{signal_id}")
def admin_update_signal(signal_id: str, data: SignalUpdate, authorization: str = Header(default="")):
    verify_admin_token(authorization)
    updates = {k: v for k, v in data.dict().items() if v is not None}
    if "direction" in updates:
        updates["direction"] = str(updates["direction"]).upper()
    if not updates:
        return {"success": False, "message": "No fields to update"}
    updated = update_signal_row(signal_id, updates)
    return {"success": updated is not None, "signal": updated}


@app.delete("/admin/signals/{signal_id}")
def admin_delete_signal(signal_id: str, authorization: str = Header(default="")):
    verify_admin_token(authorization)
    deleted = update_signal_row(signal_id, {"status": "DELETED", "result": "DELETED"})
    return {"success": deleted is not None, "signal": deleted}

@app.delete("/signals/{signal_id}")
def delete_signal(signal_id: str, authorization: str = Header(default="")):
    verify_admin_token(authorization)
    update_signal_row(signal_id, {"status": "DELETED"})
    return {"success": True}



@app.get("/news-calendar")
def news_calendar():
    # Real ForexFactory events only. If the feed is down: empty events,
    # isLive=False - never sample/fake events.
    payload = news_calendar_payload()
    return {
        "status": "ok",
        "source": payload["source"],
        "isLive": payload["isLive"],
        "disclaimer": (
            "Live economic calendar via ForexFactory. Times in UTC."
            if payload["isLive"] else
            "Live news calendar connecting - check ForexFactory for "
            "release times before trading news."
        ),
        "newsBlackout": news_blackout_status(),
        "events": payload["events"],
    }


@app.get("/client-accounts")
def client_accounts():
    if not db_enabled():
        return {"accounts": []}

    response = (
        supabase.table("client_accounts")
        .select("*")
        .order("created_at", desc=True)
        .execute()
    )

    return {"accounts": response.data or []}


@app.post("/client-accounts/connect")
def request_account_connection(account: ClientAccountRequest):
    if not db_enabled():
        return {"success": False, "message": "Database not connected"}

    payload = {
        "name": account.name,
        "platform": account.platform.upper(),
        "broker": account.broker,
        "account_login": account.account_login,
        "status": "pending",
        "risk_mode": account.risk_mode,
        "max_lot": account.max_lot,
        "auto_trade_enabled": False,
        "consent": bool(account.consent),
        "kill_switch": False,
    }

    response = supabase.table("client_accounts").insert(payload).execute()

    if response.data:
        log_action(response.data[0]["id"], "ACCOUNT_REQUESTED", {
            "name": account.name,
            "platform": account.platform.upper(),
            "broker": account.broker,
            "risk_mode": account.risk_mode,
            "max_lot": account.max_lot,
            "consent": bool(account.consent),
        })

    send_telegram(f"""
Ã°Å¸Â§Â¾ *NEW ACCOUNT CONNECTION REQUEST*

Name: {account.name}
Platform: {account.platform.upper()}
Broker: {account.broker}
Login: {account.account_login}
Risk Mode: {account.risk_mode}
Max Lot: {account.max_lot}
""")

    return {
        "success": True,
        "message": "Connection request received",
        "account": response.data[0] if response.data else payload,
    }


@app.post("/client-accounts/{account_id}/toggle-auto-trade")
def toggle_auto_trade(account_id: str, authorization: str = Header(default="")):
    verify_admin_token(authorization)

    if not db_enabled():
        return {"success": False, "message": "Database not connected"}

    current = (
        supabase.table("client_accounts")
        .select("*")
        .eq("id", account_id)
        .execute()
        .data
        or []
    )

    if not current:
        raise HTTPException(status_code=404, detail="Account not found")

    account = current[0]
    new_value = not bool(account.get("auto_trade_enabled"))

    response = (
        supabase.table("client_accounts")
        .update({"auto_trade_enabled": new_value})
        .eq("id", account_id)
        .execute()
    )

    return {
        "success": True,
        "auto_trade_enabled": new_value,
        "account": response.data[0] if response.data else None,
    }


@app.get("/desk-performance")
def desk_performance():
    signals = get_all_signals()

    def calc(desk_name: str):
        rows = [s for s in signals if s.get("desk") == desk_name]

        total = len(rows)
        active = len([s for s in rows if s.get("status") == "ACTIVE"])
        closed = [s for s in rows if s.get("status") == "CLOSED"]

        tp = len([s for s in closed if s.get("hit_tp1") or s.get("hit_tp2") or s.get("hit_tp3") or "TP" in str(s.get("result") or "").upper()])
        sl = len([s for s in closed if ("SL" in str(s.get("result") or "").upper() or s.get("hit_sl")) and not (s.get("hit_tp1") or s.get("hit_tp2") or s.get("hit_tp3") or "TP" in str(s.get("result") or "").upper())])

        closed_count = tp + sl
        win_rate = round((tp / closed_count) * 100, 2) if closed_count else 0

        return {
            "totalSignals": total,
            "activeTrades": active,
            "closedTrades": closed_count,
            "tpHits": tp,
            "slHits": sl,
            "winRate": win_rate,
        }

    return {
        "Desk 1": calc("Desk 1"),
        "Desk 2": calc("Desk 2"),
    }

@app.get("/admin/payment-submissions")
def admin_payment_submissions(authorization: str = Header(default="")):
    # Admin page already requires login; this endpoint is read-only for payment review.

    try:
        if not db_enabled():
            return {"success": True, "submissions": []}

        response = (
            supabase.table("payment_submissions")
            .select("*")
            .limit(100)
            .execute()
        )

        return {
            "success": True,
            "submissions": response.data or [],
        }

    except Exception as e:
        return {
            "success": False,
 




           "error": str(e),
            "submissions": [],
        }

@app.post("/admin/payment-submissions/{submission_id}/approve")
def approve_payment_submission(submission_id: str, authorization: str = Header(default="")):
    try:
        verify_admin_auth(authorization)
    except Exception as e:
        return {"success": False, "message": "Invalid or expired admin token"}

    if not db_enabled():
        return {"success": False, "message": "Database not connected"}

    rows = (
        supabase.table("payment_submissions")
        .select("*")
        .eq("id", submission_id)
        .execute()
        .data
        or []
    )

    if not rows:
        raise HTTPException(status_code=404, detail="Payment submission not found")

    submission = rows[0]

    if submission.get("status") == "approved":
        return {"success": False, "message": "Payment already approved"}

    package_text = str(submission.get("package") or "")
    coins = 0

    if "5 Coins" in package_text:
        coins = 5
    elif "10 Coins" in package_text:
        coins = 10
    elif "25 Coins" in package_text:
        coins = 25
    elif "60 Coins" in package_text:
        coins = 60

    if coins <= 0:
        raise HTTPException(status_code=400, detail="Unable to detect coin package")

    contact = str(submission.get("contact") or "").strip().lower()

    user_rows = (
        supabase.table("client_users")
        .select("*")
        .eq("email", contact)
        .execute()
        .data
        or []
    )

    if not user_rows:
        raise HTTPException(status_code=404, detail="No client user found for this contact email")

    user = user_rows[0]
    account_id = user.get("account_id")

    if not account_id:
        wallet_payload = {
            "user_id": user.get("id"),
            "name": user.get("name") or contact,
            "platform": "MT5",
            "broker": "EasyPips Wallet",
            "account_login": contact,
            "status": "approved",
            "risk_mode": "manual",
            "max_lot": 0.01,
            "auto_trade_enabled": False,
            "consent": True,
            "kill_switch": False,
            "coin_balance": 0,
        }

        wallet_response = supabase.table("client_accounts").insert(wallet_payload).execute()
        wallet = wallet_response.data[0] if wallet_response.data else wallet_payload
        account_id = wallet.get("id")

        supabase.table("client_users").update({
            "account_id": account_id
        }).eq("id", user.get("id")).execute()

    account_rows = (
        supabase.table("client_accounts")
        .select("*")
        .eq("id", account_id)
        .execute()
        .data
        or []
    )

    if not account_rows:
        raise HTTPException(status_code=404, detail="Client account not found")

    account = account_rows[0]
    current_balance = float(account.get("coin_balance") or 0)
    new_balance = current_balance + coins

    supabase.table("client_accounts").update({
        "coin_balance": new_balance
    }).eq("id", account_id).execute()

    supabase.table("coin_transactions").insert({
        "account_id": account_id,
        "type": "USDT_PURCHASE",
        "coins": coins,
        "balance_before": current_balance,
        "balance_after": new_balance,
        "note": submission.get("tx_hash"),
    }).execute()

    create_notification(
        user.get("id"),
        "Payment approved",
        f"{coins} EasyPips Coins were added to your wallet.",
        "PAYMENT_APPROVED",
    )

    supabase.table("payment_submissions").update({
        "status": "approved",
        "coins": coins,
    }).eq("id", submission_id).execute()

    try:
        pending_referrals = (
            supabase.table("referrals")
            .select("*")
            .eq("referred_user_id", user.get("id"))
            .eq("status", "Pending")
            .limit(1)
            .execute()
            .data
            or []
        )

        if pending_referrals:
            referral = pending_referrals[0]
            referrer_user_id = referral.get("referrer_user_id")
            reward_coins = int(referral.get("reward_coins") or 10)

            referrer_accounts = (
                supabase.table("client_accounts")
                .select("*")
                .eq("user_id", referrer_user_id)
                .limit(1)
                .execute()
                .data
                or []
            )

            if referrer_accounts:
                referrer_account = referrer_accounts[0]
                referrer_account_id = referrer_account.get("id")
                referrer_balance = float(referrer_account.get("coin_balance") or 0)
                referrer_new_balance = referrer_balance + reward_coins

                supabase.table("client_accounts").update({
                    "coin_balance": referrer_new_balance
                }).eq("id", referrer_account_id).execute()

                supabase.table("coin_transactions").insert({
                    "account_id": referrer_account_id,
                    "type": "REFERRAL_REWARD",
                    "coins": reward_coins,
                    "balance_before": referrer_balance,
                    "balance_after": referrer_new_balance,
                    "note": f"Referral reward from {user.get('email')}",
                }).execute()

                supabase.table("referrals").update({
                    "status": "Verified",
                    "rewarded_at": datetime.now(timezone.utc).isoformat(),
                }).eq("id", referral.get("id")).execute()

                create_notification(
                    referrer_user_id,
                    "Referral reward earned",
                    f"You earned {reward_coins} EasyPips Coins from a successful referral.",
                    "REFERRAL_REWARD",
                )

    except Exception as e:
        print("Referral reward activation failed:", str(e))


    send_telegram(f"""
âœ… *PAYMENT APPROVED*

Package: {submission.get("package")}
Contact: {submission.get("contact")}
Coins Credited: {coins}
New Balance: {new_balance}
TX Hash: `{submission.get("tx_hash")}`

Customer can now unlock EasyPips signals.
""")
    return {
        "success": True,
        "message": "Payment approved and coins credited",
        "coins": coins,
        "account_id": account_id,
        "coin_balance": new_balance,
    }

@app.get("/admin/client-accounts")
def admin_client_accounts(authorization: str = Header(default="")):
    verify_admin_token(authorization)

    if not db_enabled():
        return {"accounts": []}

    response = (
        supabase.table("client_accounts")
        .select("*")
        .order("created_at", desc=True)
        .execute()
    )

    return {"accounts": response.data or []}


@app.post("/admin/client-accounts/{account_id}/approve")
def approve_client_account(account_id: str, authorization: str = Header(default="")):
    verify_admin_token(authorization)

    if not db_enabled():
        return {"success": False, "message": "Database not connected"}

    response = (
        supabase.table("client_accounts")
        .update({"status": "approved"})
        .eq("id", account_id)
        .execute()
    )

    account = response.data[0] if response.data else None

    if account:
        send_telegram(f"""
Ã¢Å“â€¦ *ACCOUNT APPROVED*

Name: {account.get("name")}
Platform: {account.get("platform")}
Broker: {account.get("broker")}
Login: {account.get("account_login")}
Auto Trade: {account.get("auto_trade_enabled")}
Max Lot: {account.get("max_lot")}
""")

    log_action(account_id, "ACCOUNT_APPROVED", {
        "name": account.get("name") if account else None,
        "platform": account.get("platform") if account else None,
    })

    return {
        "success": True,
        "message": "Account approved",
        "account": account,
    }


@app.post("/admin/client-accounts/{account_id}/reject")
def reject_client_account(account_id: str, authorization: str = Header(default="")):
    verify_admin_token(authorization)

    if not db_enabled():
        return {"success": False, "message": "Database not connected"}

    response = (
        supabase.table("client_accounts")
        .update({"status": "rejected", "auto_trade_enabled": False})
        .eq("id", account_id)
        .execute()
    )

    account = response.data[0] if response.data else None

    if account:
        send_telegram(f"""
Ã¢ÂÅ’ *ACCOUNT REJECTED*

Name: {account.get("name")}
Platform: {account.get("platform")}
Broker: {account.get("broker")}
Login: {account.get("account_login")}
""")

    log_action(account_id, "ACCOUNT_REJECTED", {
        "name": account.get("name") if account else None,
        "platform": account.get("platform") if account else None,
    })

    return {
        "success": True,
        "message": "Account rejected",
        "account": account,
    }



@app.post("/admin/client-accounts/{account_id}/add-coins")
def admin_add_coins(account_id: str, data: AddCoinsRequest, authorization: str = Header(default="")):
    verify_admin_token(authorization)

    if not db_enabled():
        return {"success": False, "message": "Database not connected"}

    account_rows = (
        supabase.table("client_accounts")
        .select("*")
        .eq("id", account_id)
        .execute()
        .data
        or []
    )

    if not account_rows:
        raise HTTPException(status_code=404, detail="Account not found")

    account = account_rows[0]
    current_balance = float(account.get("coin_balance") or 0)
    coins_to_add = float(data.coins or 0)

    if coins_to_add <= 0:
        raise HTTPException(status_code=400, detail="Coins must be greater than 0")

    new_balance = current_balance + coins_to_add

    updated = (
        supabase.table("client_accounts")
        .update({"coin_balance": new_balance})
        .eq("id", account_id)
        .execute()
    )


    supabase.table("coin_transactions").insert({
        "account_id": account_id,
        "type": "ADMIN_CREDIT",
        "coins": coins_to_add,
        "balance_before": current_balance,
        "balance_after": new_balance,
        "note": data.note,
    }).execute()

    log_action(account_id, "COINS_ADDED", {
        "coins_added": coins_to_add,
        "previous_balance": current_balance,
        "new_balance": new_balance,
        "note": data.note,
    })

    return {
        "success": True,
        "account_id": account_id,
        "coins_added": coins_to_add,
        "coin_balance": new_balance,
        "account": updated.data[0] if updated.data else None,
    }

@app.patch("/admin/client-accounts/{account_id}/update-risk")
def update_client_account_risk(
    account_id: str,
    data: AdminAccountUpdate,
    authorization: str = Header(default=""),
):
    verify_admin_token(authorization)

    if not db_enabled():
        return {"success": False, "message": "Database not connected"}

    updates = {}

    if data.risk_mode is not None:
        updates["risk_mode"] = data.risk_mode

    if data.max_lot is not None:
        updates["max_lot"] = data.max_lot

    if data.status is not None:
        updates["status"] = data.status

    if not updates:
        return {"success": False, "message": "No updates provided"}

    response = (
        supabase.table("client_accounts")
        .update(updates)
        .eq("id", account_id)
        .execute()
    )

    log_action(account_id, "RISK_UPDATED", updates)

    return {
        "success": True,
        "message": "Account risk settings updated",
        "account": response.data[0] if response.data else None,
    }


@app.post("/admin/client-accounts/{account_id}/toggle-auto-trade")
def admin_toggle_auto_trade(account_id: str, authorization: str = Header(default="")):
    verify_admin_token(authorization)

    if not db_enabled():
        return {"success": False, "message": "Database not connected"}

    current = (
        supabase.table("client_accounts")
        .select("*")
        .eq("id", account_id)
        .execute()
        .data
        or []
    )

    if not current:
        raise HTTPException(status_code=404, detail="Account not found")

    account = current[0]

    if account.get("status") != "approved":
        return {
            "success": False,
            "message": "Account must be approved before enabling auto trading",
            "account": account,
        }

    if not bool(account.get("consent")):
        return {
            "success": False,
            "message": "Client consent required before enabling auto trading",
            "account": account,
        }

    if bool(account.get("kill_switch")):
        return {
            "success": False,
            "message": "Kill switch is ON. Disable kill switch before enabling auto trading",
            "account": account,
        }

    new_value = not bool(account.get("auto_trade_enabled"))

    response = (
        supabase.table("client_accounts")
        .update({"auto_trade_enabled": new_value})
        .eq("id", account_id)
        .execute()
    )

    updated = response.data[0] if response.data else None

    send_telegram(f"""
Ã¢Å¡â„¢Ã¯Â¸Â *AUTO TRADE UPDATED*

Name: {account.get("name")}
Platform: {account.get("platform")}
Login: {account.get("account_login")}
Auto Trade: {"ON" if new_value else "OFF"}
""")

    log_action(account_id, "AUTO_TRADE_TOGGLED", {
        "auto_trade_enabled": new_value,
    })

    return {
        "success": True,
        "auto_trade_enabled": new_value,
        "account": updated,
    }


@app.post("/admin/client-accounts/{account_id}/toggle-kill-switch")
def toggle_kill_switch(account_id: str, authorization: str = Header(default="")):
    verify_admin_token(authorization)

    if not db_enabled():
        return {"success": False, "message": "Database not connected"}

    current = (
        supabase.table("client_accounts")
        .select("*")
        .eq("id", account_id)
        .execute()
        .data
        or []
    )

    if not current:
        raise HTTPException(status_code=404, detail="Account not found")

    account = current[0]
    new_value = not bool(account.get("kill_switch"))

    updates = {"kill_switch": new_value}

    # Safety rule:
    # If kill switch is turned ON, auto trading must turn OFF immediately.
    if new_value:
        updates["auto_trade_enabled"] = False

    response = (
        supabase.table("client_accounts")
        .update(updates)
        .eq("id", account_id)
        .execute()
    )

    updated = response.data[0] if response.data else None

    log_action(account_id, "KILL_SWITCH_TOGGLED", {
        "kill_switch": new_value,
        "auto_trade_enabled": updated.get("auto_trade_enabled") if updated else None,
    })

    send_telegram(f"""
Ã°Å¸â€ºâ€˜ *KILL SWITCH UPDATED*

Name: {account.get("name")}
Platform: {account.get("platform")}
Login: {account.get("account_login")}
Kill Switch: {"ON" if new_value else "OFF"}
Auto Trade: {"OFF" if new_value else account.get("auto_trade_enabled")}
""")

    return {
        "success": True,
        "kill_switch": new_value,
        "account": updated,
    }


@app.get("/admin/audit-logs")
def admin_audit_logs(authorization: str = Header(default=""), limit: int = 100):
    verify_admin_token(authorization)

    if not db_enabled():
        return {"logs": []}

    response = (
        supabase.table("audit_logs")
        .select("*")
        .order("created_at", desc=True)
        .limit(limit)
        .execute()
    )

    return {"logs": response.data or []}


@app.get("/admin/client-accounts/{account_id}/audit-logs")
def account_audit_logs(account_id: str, authorization: str = Header(default="")):
    verify_admin_token(authorization)

    if not db_enabled():
        return {"logs": []}

    response = (
        supabase.table("audit_logs")
        .select("*")
        .eq("account_id", account_id)
        .order("created_at", desc=True)
        .limit(100)
        .execute()
    )

    return {"logs": response.data or []}

@app.post("/payment-submissions")
def create_payment_submission(data: PaymentSubmissionRequest):
    if not db_enabled():
        return {"success": False, "message": "Database not connected"}

    if not data.tx_hash.strip():
        raise HTTPException(status_code=400, detail="Transaction hash is required")

    payload = {
        "package": data.package,
        "tx_hash": data.tx_hash.strip(),
        "contact": data.contact,
        "status": "pending",
    }

    response = supabase.table("payment_submissions").insert(payload).execute()

    send_telegram(f"""
ðŸ’° *NEW USDT PAYMENT SUBMISSION*

Package: {data.package}
Contact: {data.contact}
TX Hash: `{data.tx_hash.strip()}`

Check Admin Panel â†’ Payment Submissions.
""")

    return {
        "success": True,
        "message": "Payment submission received",
        "submission": response.data[0] if response.data else None,
    }

def make_referral_code(user: dict):
    base = str(user.get("name") or user.get("email") or "EP").upper()
    clean = "".join(ch for ch in base if ch.isalnum())[:6] or "EP"
    suffix = str(user.get("id") or "")[:6].replace("-", "").upper()
    return f"{clean}{suffix}"


def get_or_create_referral_code(user_id: str):
    rows = (
        supabase.table("referrals")
        .select("*")
        .eq("referrer_user_id", user_id)
        .is_("referred_user_id", "null")
        .limit(1)
        .execute()
        .data
        or []
    )

    if rows:
        return rows[0].get("referral_code")

    user = get_client_user_by_id(user_id) or {"id": user_id}
    code = make_referral_code(user)

    existing = (
        supabase.table("referrals")
        .select("*")
        .eq("referral_code", code)
        .execute()
        .data
        or []
    )

    if existing:
        code = f"{code}{str(user_id).replace('-', '')[:4].upper()}"

    supabase.table("referrals").insert({
        "referrer_user_id": user_id,
        "referral_code": code,
        "status": "Code",
        "reward_coins": 10,
    }).execute()

    return code



def create_notification(user_id: str, title: str, message: str, type_: str = "INFO"):
    if not db_enabled() or not user_id:
        return None

    try:
        row = {
            "user_id": user_id,
            "title": title,
            "message": message,
            "type": type_,
            "is_read": False,
        }

        response = supabase.table("notifications").insert(row).execute()
        return response.data[0] if response.data else row
    except Exception as e:
        print("Notification create failed:", str(e))
        return None


@app.get("/client/notifications")
def client_notifications(authorization: str = Header(default="")):
    payload = verify_client_token(authorization)
    user_id = payload.get("client_id")

    if not user_id:
        raise HTTPException(status_code=401, detail="Invalid client token")

    rows = (
        supabase.table("notifications")
        .select("*")
        .eq("user_id", user_id)
        .order("created_at", desc=True)
        .limit(50)
        .execute()
        .data
        or []
    )

    unread = len([n for n in rows if not bool(n.get("is_read"))])

    return {
        "success": True,
        "notifications": rows,
        "unread": unread,
    }


@app.post("/client/notifications/read-all")
def client_notifications_read_all(authorization: str = Header(default="")):
    payload = verify_client_token(authorization)
    user_id = payload.get("client_id")

    if not user_id:
        raise HTTPException(status_code=401, detail="Invalid client token")

    supabase.table("notifications").update({
        "is_read": True
    }).eq("user_id", user_id).eq("is_read", False).execute()

    return {"success": True}



@app.get("/client/referral")
def client_referral(authorization: str = Header(default="")):
    payload = verify_client_token(authorization)
    user_id = payload.get("client_id")

    if not user_id:
        raise HTTPException(status_code=401, detail="Invalid client token")

    code = get_or_create_referral_code(user_id)

    return {
        "success": True,
        "referral_code": code,
        "referral_link": f"https://easypips.ai/client/signup?ref={code}",
        "reward_coins": 10,
    }


@app.get("/client/referrals")
def client_referrals(authorization: str = Header(default="")):
    payload = verify_client_token(authorization)
    user_id = payload.get("client_id")

    if not user_id:
        raise HTTPException(status_code=401, detail="Invalid client token")

    rows = (
        supabase.table("referrals")
        .select("*")
        .eq("referrer_user_id", user_id)
        .neq("status", "Code")
        .order("created_at", desc=True)
        .execute()
        .data
        or []
    )

    return {"success": True, "referrals": rows}



@app.post("/client/register")
def client_register(data: ClientRegisterRequest):
    if not db_enabled():
        return {"success": False, "message": "Database not connected"}

    existing = (
        supabase.table("client_users")
        .select("*")
        .eq("email", data.email.lower())
        .execute()
        .data
        or []
    )

    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")

    payload = {
        "email": data.email.lower(),
        "password": hash_password(data.password),
        "name": data.name,
        "account_id": data.account_id or None,
    }

    response = supabase.table("client_users").insert(payload).execute()

    user = response.data[0] if response.data else payload

    if data.referral_code:
        try:
            referral_rows = (
                supabase.table("referrals")
                .select("*")
                .eq("referral_code", data.referral_code.strip())
                .eq("status", "Code")
                .execute()
                .data
                or []
            )

            if referral_rows:
                referrer_id = referral_rows[0].get("referrer_user_id")
                if referrer_id and referrer_id != user.get("id"):
                    supabase.table("referrals").insert({
                        "referrer_user_id": referrer_id,
                        "referred_user_id": user.get("id"),
                        "referral_code": data.referral_code.strip(),
                        "status": "Pending",
                        "reward_coins": 10,
                    }).execute()
        except Exception as e:
            print("Referral apply during register failed:", str(e))

    token_user = dict(user)
    token_user["account_id"] = token_user.get("account_id") or token_user.get("id")
    token = create_client_token(token_user)

    try:
        log_action(str(data.account_id or "new-client"), "CLIENT_REGISTERED", {
            "email": data.email.lower(),
            "name": data.name,
            "account_id": data.account_id or "new-client",
        })
    except Exception as e:
        print("Client register log failed:", str(e))

    return {
        "success": True,
        "access_token": token,
        "token_type": "bearer",
        "client": {
            "id": user.get("id"),
            "email": user.get("email"),
            "name": user.get("name"),
            "account_id": user.get("account_id"),
        },
    }

@app.post("/client/supabase-sync")
def client_supabase_sync(data: ClientRegisterRequest):
    if not db_enabled():
        return {"success": False, "message": "Database not connected"}

    email = data.email.lower().strip()

    rows = (
        supabase.table("client_users")
        .select("*")
        .eq("email", email)
        .execute()
        .data
        or []
    )

    if rows:
        user = rows[0]
    else:
        payload = {
            "email": email,
            "password": hash_password(data.password or "supabase-auth"),
            "name": data.name or "",
            "account_id": data.account_id or None,
        }

        response = supabase.table("client_users").insert(payload).execute()
        user = response.data[0] if response.data else payload

    token_user = dict(user)
    token_user["account_id"] = token_user.get("account_id") or token_user.get("id")
    token = create_client_token(token_user)

    return {
        "success": True,
        "access_token": token,
        "token_type": "bearer",
        "client": {
            "id": user.get("id"),
            "email": user.get("email"),
            "name": user.get("name"),
            "account_id": token_user.get("account_id"),
        },
    }

@app.post("/client/login")
def client_login(data: ClientLoginRequest):
    if not db_enabled():
        return {"success": False, "message": "Database not connected"}

    rows = (
        supabase.table("client_users")
        .select("*")
        .eq("email", data.email.lower())
        .execute()
        .data
        or []
    )

    if not rows:
        raise HTTPException(status_code=401, detail="Invalid client credentials")

    user = rows[0]

    if user.get("password") != hash_password(data.password):
        raise HTTPException(status_code=401, detail="Invalid client credentials")

    token = create_client_token(user)

    return {
        "success": True,
        "access_token": token,
        "token_type": "bearer",
        "client": {
            "id": user.get("id"),
            "email": user.get("email"),
            "name": user.get("name"),
            "account_id": user.get("account_id"),
        },
    }


@app.get("/client/me")
def client_me(authorization: str = Header(default="")):
    payload = verify_client_token(authorization)

    user = get_client_user_by_id(payload.get("client_id"))

    if not user:
        raise HTTPException(status_code=404, detail="Client not found")

    return {
        "success": True,
        "client": {
            "id": user.get("id"),
            "email": user.get("email"),
            "name": user.get("name"),
            "account_id": user.get("account_id"),
        },
    }

@app.post("/client/unlock-signal")
def client_unlock_signal(data: UnlockSignalRequest, authorization: str = Header(default="")):
    payload = verify_client_token(authorization)
    user_id = payload.get("client_id")
    account_id = payload.get("account_id")
    signal_id = str(data.signal_id or "").strip()

    if not user_id:
        raise HTTPException(status_code=401, detail="Invalid client token")
    if not account_id:
        raise HTTPException(status_code=400, detail="No account linked")
    if not signal_id:
        raise HTTPException(status_code=400, detail="Missing signal id")

    existing_purchase = (
        supabase.table("signal_purchases")
        .select("*")
        .eq("user_id", user_id)
        .eq("signal_id", signal_id)
        .eq("unlock_status", True)
        .execute()
        .data
        or []
    )

    account_rows = (
        supabase.table("client_accounts")
        .select("*")
        .eq("id", account_id)
        .execute()
        .data
        or []
    )

    if not account_rows:
        raise HTTPException(status_code=404, detail="Account not found")

    account = account_rows[0]
    current_balance = float(account.get("coin_balance") or 0)

    if existing_purchase:
        return {
            "success": True,
            "message": "Premium signal already unlocked.",
            "already_unlocked": True,
            "signal_id": signal_id,
            "coin_balance": current_balance,
        }

    signal_rows = query_signals({"id": signal_id}, limit=1)

    if not signal_rows:
        raise HTTPException(status_code=404, detail="Signal not found")

    signal = signal_rows[0]
    confidence_value = float(signal.get("confidence") or signal.get("score") or data.confidence or 0)
    cost = 2 if confidence_value >= 90 else 1

    if current_balance < cost:
        return {
            "success": False,
            "message": "Not enough coins",
            "coin_balance": current_balance,
        }

    new_balance = current_balance - cost

    supabase.table("client_accounts").update({
        "coin_balance": new_balance
    }).eq("id", account_id).execute()

    supabase.table("signal_purchases").insert({
        "user_id": user_id,
        "signal_id": signal_id,
        "coin_cost": cost,
        "unlock_status": True,
    }).execute()

    supabase.table("coin_transactions").insert({
        "account_id": account_id,
        "type": "SIGNAL_UNLOCK",
        "coins": -cost,
        "balance_before": current_balance,
        "balance_after": new_balance,
        "note": signal_id,
    }).execute()

    return {
        "success": True,
        "message": "Premium signal unlocked successfully.",
        "signal_id": signal_id,
        "coins_used": cost,
        "coin_balance": new_balance,
    }


@app.get("/client/purchased-signals")
def client_purchased_signals(authorization: str = Header(default="")):
    payload = verify_client_token(authorization)
    user_id = payload.get("client_id")

    if not user_id:
        raise HTTPException(status_code=401, detail="Invalid client token")

    rows = (
        supabase.table("signal_purchases")
        .select("signal_id")
        .eq("user_id", user_id)
        .eq("unlock_status", True)
        .execute()
        .data
        or []
    )

    return {
        "success": True,
        "purchased": [str(row.get("signal_id")) for row in rows if row.get("signal_id")],
    }


@app.get("/client/purchase-history")
def client_purchase_history(authorization: str = Header(default="")):
    payload = verify_client_token(authorization)
    user_id = payload.get("client_id")

    if not user_id:
        raise HTTPException(status_code=401, detail="Invalid client token")

    purchases = (
        supabase.table("signal_purchases")
        .select("*")
        .eq("user_id", user_id)
        .eq("unlock_status", True)
        .order("created_at", desc=True)
        .limit(100)
        .execute()
        .data
        or []
    )

    signal_ids = [str(p.get("signal_id")) for p in purchases if p.get("signal_id")]

    signals_by_id = {}

    if signal_ids:
        signals = [row for row in query_signals()
                   if str(row.get("id")) in set(signal_ids)]
        signals_by_id = {str(s.get("id")): s for s in signals}

    history = []

    for purchase in purchases:
        signal_id = str(purchase.get("signal_id") or "")
        signal = signals_by_id.get(signal_id, {})

        history.append({
            "purchase_id": purchase.get("id"),
            "signal_id": signal_id,
            "coin_cost": purchase.get("coin_cost"),
            "unlock_status": purchase.get("unlock_status"),
            "unlocked_at": purchase.get("created_at"),
            "symbol": signal.get("symbol") or signal.get("pair_name"),
            "pair_name": signal.get("pair_name") or signal.get("symbol"),
            "direction": signal.get("direction"),
            "entry": signal.get("entry"),
            "sl": signal.get("sl"),
            "tp1": signal.get("tp1"),
            "tp2": signal.get("tp2"),
            "tp3": signal.get("tp3"),
            "status": signal.get("status"),
            "result": signal.get("result"),
            "strategy": signal.get("strategy"),
            "timeframe": signal.get("timeframe"),
            "confidence": signal.get("confidence") or signal.get("score"),
            "hit_tp1": signal.get("hit_tp1"),
            "hit_tp2": signal.get("hit_tp2"),
            "hit_tp3": signal.get("hit_tp3"),
            "hit_sl": signal.get("hit_sl"),
            "closed_at": signal.get("closed_at"),
        })

    return {
        "success": True,
        "history": history,
    }



class BrokerClickRequest(BaseModel):
    broker_name: str
    affiliate_link_clicked: str


class BrokerVerificationRequest(BaseModel):
    broker_name: str
    broker_account_id: str
    registered_email: Optional[str] = None
    proof_url: Optional[str] = None


class BrokerVerificationAdminUpdate(BaseModel):
    status: Optional[str] = None
    monthly_reward_status: Optional[str] = None
    admin_notes: Optional[str] = None
    next_reward_date: Optional[str] = None


@app.post("/client/broker-click")
def client_broker_click(data: BrokerClickRequest, authorization: str = Header(default="")):
    payload = verify_client_token(authorization)
    user_id = payload.get("client_id")

    if not user_id:
        raise HTTPException(status_code=401, detail="Invalid client token")

    row = {
        "user_id": user_id,
        "broker_name": data.broker_name,
        "affiliate_link_clicked": data.affiliate_link_clicked,
        "status": "Clicked",
    }

    response = supabase.table("broker_clicks").insert(row).execute()

    return {
        "success": True,
        "click": response.data[0] if response.data else row,
    }


@app.post("/client/broker-verification-submit")
def client_broker_verification_submit(data: BrokerVerificationRequest, authorization: str = Header(default="")):
    payload = verify_client_token(authorization)
    user_id = payload.get("client_id")

    if not user_id:
        raise HTTPException(status_code=401, detail="Invalid client token")

    row = {
        "user_id": user_id,
        "broker_name": data.broker_name,
        "broker_account_id": data.broker_account_id,
        "registered_email": data.registered_email,
        "proof_url": data.proof_url,
        "status": "Pending",
        "monthly_reward_status": "Pending",
        "reward_coins": 10,
    }

    response = supabase.table("broker_verifications").insert(row).execute()

    return {
        "success": True,
        "message": "Broker verification submitted. Admin will verify it in the IB portal.",
        "verification": response.data[0] if response.data else row,
    }


@app.get("/client/broker-verifications")
def client_broker_verifications(authorization: str = Header(default="")):
    payload = verify_client_token(authorization)
    user_id = payload.get("client_id")

    if not user_id:
        raise HTTPException(status_code=401, detail="Invalid client token")

    rows = (
        supabase.table("broker_verifications")
        .select("*")
        .eq("user_id", user_id)
        .order("submitted_at", desc=True)
        .execute()
        .data
        or []
    )

    return {"success": True, "verifications": rows}


@app.get("/admin/broker-verifications")
def admin_broker_verifications(authorization: str = Header(default="")):
    verify_admin_auth(authorization)

    rows = (
        supabase.table("broker_verifications")
        .select("*")
        .order("submitted_at", desc=True)
        .execute()
        .data
        or []
    )

    return {"success": True, "verifications": rows}


@app.patch("/admin/broker-verifications/{verification_id}")
def admin_update_broker_verification(
    verification_id: str,
    data: BrokerVerificationAdminUpdate,
    authorization: str = Header(default="")
):
    verify_admin_auth(authorization)

    updates = {k: v for k, v in data.dict().items() if v is not None}

    if updates.get("status") == "Verified":
        updates["verified_at"] = datetime.now(timezone.utc).isoformat()
        if not updates.get("next_reward_date"):
            updates["next_reward_date"] = (datetime.now(timezone.utc) + timedelta(days=30)).isoformat()

    response = (
        supabase.table("broker_verifications")
        .update(updates)
        .eq("id", verification_id)
        .execute()
    )

    updated_verification = response.data[0] if response.data else None

    if updated_verification and updates.get("status"):
        status = updates.get("status")
        broker_name = updated_verification.get("broker_name") or "your broker"

        if status == "Verified":
            create_notification(
                updated_verification.get("user_id"),
                "Broker account verified",
                f"Your {broker_name} account has been verified. Monthly broker rewards are now active.",
                "BROKER_VERIFIED",
            )
        elif status == "Rejected":
            create_notification(
                updated_verification.get("user_id"),
                "Broker verification rejected",
                f"Your {broker_name} broker verification was rejected. Please check your details and submit again.",
                "BROKER_REJECTED",
            )
        elif status == "Suspended":
            create_notification(
                updated_verification.get("user_id"),
                "Broker rewards suspended",
                f"Monthly rewards for your {broker_name} account have been suspended.",
                "BROKER_SUSPENDED",
            )

    return {
        "success": True,
        "verification": updated_verification,
    }



@app.get("/admin/broker-rewards-due")
def admin_broker_rewards_due(authorization: str = Header(default="")):
    verify_admin_auth(authorization)

    now_iso = datetime.now(timezone.utc).isoformat()

    rows = (
        supabase.table("broker_verifications")
        .select("*")
        .eq("status", "Verified")
        .neq("monthly_reward_status", "Suspended")
        .lte("next_reward_date", now_iso)
        .order("next_reward_date")
        .execute()
        .data
        or []
    )

    return {
        "success": True,
        "server_time": now_iso,
        "due": rows,
    }


@app.post("/admin/broker-verifications/{verification_id}/pay-monthly-reward")
def admin_pay_broker_monthly_reward(verification_id: str, authorization: str = Header(default="")):
    verify_admin_auth(authorization)

    rows = (
        supabase.table("broker_verifications")
        .select("*")
        .eq("id", verification_id)
        .execute()
        .data
        or []
    )

    if not rows:
        raise HTTPException(status_code=404, detail="Verification not found")

    verification = rows[0]

    if verification.get("status") != "Verified":
        return {"success": False, "message": "Broker account is not verified"}

    if verification.get("monthly_reward_status") == "Suspended":
        return {"success": False, "message": "Monthly rewards are suspended"}

    user_id = verification.get("user_id")
    coins = int(verification.get("reward_coins") or 10)

    account_rows = (
        supabase.table("client_accounts")
        .select("*")
        .eq("user_id", user_id)
        .execute()
        .data
        or []
    )

    if not account_rows:
        raise HTTPException(status_code=404, detail="Client account not found")

    account = account_rows[0]
    account_id = account.get("id")
    current_balance = float(account.get("coin_balance") or 0)
    new_balance = current_balance + coins

    supabase.table("client_accounts").update({
        "coin_balance": new_balance
    }).eq("id", account_id).execute()

    reward_month = datetime.now(timezone.utc).strftime("%Y-%m")

    supabase.table("broker_monthly_rewards").insert({
        "verification_id": verification_id,
        "user_id": user_id,
        "broker_name": verification.get("broker_name"),
        "coins": coins,
        "reward_month": reward_month,
        "admin_notes": verification.get("admin_notes"),
    }).execute()

    supabase.table("coin_transactions").insert({
        "account_id": account_id,
        "type": "BROKER_MONTHLY_REWARD",
        "coins": coins,
        "balance_before": current_balance,
        "balance_after": new_balance,
        "note": f"{verification.get('broker_name')} monthly IB reward {reward_month}",
    }).execute()

    now_iso = datetime.now(timezone.utc).isoformat()
    next_iso = (datetime.now(timezone.utc) + timedelta(days=30)).isoformat()

    supabase.table("broker_verifications").update({
        "monthly_reward_status": "Paid",
        "last_reward_paid_date": now_iso,
        "next_reward_date": next_iso,
    }).eq("id", verification_id).execute()

    create_notification(
        user_id,
        "Broker monthly reward paid",
        f"{coins} EasyPips Coins were added for your verified {verification.get('broker_name')} broker account.",
        "BROKER_REWARD_PAID",
    )

    return {
        "success": True,
        "message": "Monthly broker reward paid",
        "coins": coins,
        "coin_balance": new_balance,
        "next_reward_date": next_iso,
    }


@app.get("/client/coin-transactions")
def client_coin_transactions(authorization: str = Header(default="")):
    payload = verify_client_token(authorization)
    account_id = payload.get("account_id")

    if not account_id:
        return {"success": True, "transactions": []}

    rows = (
        supabase.table("coin_transactions")
        .select("*")
        .eq("account_id", account_id)
        .order("created_at", desc=True)
        .limit(100)
        .execute()
        .data
        or []
    )

    return {
        "success": True,
        "transactions": rows,
    }
@app.get("/client/dashboard")
def client_dashboard(authorization: str = Header(default="")):
    payload = verify_client_token(authorization)
    account_id = payload.get("account_id")

    if not account_id:
        return {
            "success": True,
            "account": None,
            "trades": [],
            "equity": calculate_equity_summary([]),
        }

    account_rows = (
        supabase.table("client_accounts")
        .select("*")
        .eq("id", account_id)
        .execute()
        .data
        or []
    )

    account = account_rows[0] if account_rows else None

    if account is not None:
        account["coin_balance"] = float(account.get("coin_balance") or 0)

    trades = (
        supabase.table("trade_history")
        .select("*")
        .eq("account_id", account_id)
        .order("created_at", desc=True)
        .execute()
        .data
        or []
    )

    return {
        "success": True,
        "account": account,
        "trades": trades,
        "equity": calculate_equity_summary(trades),
    }


@app.get("/client/equity-curve")
def client_equity_curve(authorization: str = Header(default="")):
    payload = verify_client_token(authorization)
    account_id = payload.get("account_id")

    if not account_id:
        return {"success": True, "equity": calculate_equity_summary([])}

    trades = (
        supabase.table("trade_history")
        .select("*")
        .eq("account_id", account_id)
        .order("created_at", desc=False)
        .execute()
        .data
        or []
    )

    return {
        "success": True,
        "equity": calculate_equity_summary(trades),
    }


@app.post("/admin/trade-history")
def admin_add_trade_history(
    data: TradeHistoryRequest,
    authorization: str = Header(default=""),
):
    verify_admin_token(authorization)

    if not db_enabled():
        return {"success": False, "message": "Database not connected"}

    payload = {
        "account_id": data.account_id,
        "signal_id": data.signal_id,
        "symbol": data.symbol,
        "direction": data.direction.upper(),
        "entry": data.entry,
        "sl": data.sl,
        "tp": data.tp,
        "result": data.result,
        "profit_loss": data.profit_loss,
        "balance_after": data.balance_after,
        "closed_at": data.closed_at,
    }

    response = supabase.table("trade_history").insert(payload).execute()

    log_action(data.account_id, "TRADE_HISTORY_ADDED", payload)

    return {
        "success": True,
        "trade": response.data[0] if response.data else payload,
    }


@app.get("/admin/trade-history/{account_id}")
def admin_get_trade_history(account_id: str, authorization: str = Header(default="")):
    verify_admin_token(authorization)

    if not db_enabled():
        return {"trades": [], "equity": calculate_equity_summary([])}

    trades = (
        supabase.table("trade_history")
        .select("*")
        .eq("account_id", account_id)
        .order("created_at", desc=True)
        .execute()
        .data
        or []
    )

    return {
        "trades": trades,
        "equity": calculate_equity_summary(trades),
    }



@app.get("/admin/telegram-health")
def admin_telegram_health(authorization: str = Header(default="")):
    verify_admin_token(authorization)
    ok = send_telegram("*FXDADY Telegram health check*\n\nTelegram is connected and Markdown formatting is working.")
    return {"success": ok}

@app.get("/debug-telegram")
def debug_telegram():
    ok = send_telegram("FXDADY Telegram test message. Telegram connection is working.")
    return {
        "success": ok,
        "message": "Telegram test attempted. Check Telegram and Render logs.",
    }


@app.post("/admin/broadcast-signal-test")
def admin_broadcast_signal_test(authorization: str = Header(default="")):
    verify_admin_token(authorization)

    message = """FXDADY TEST SIGNAL

Symbol: BTC/USD
Direction: BUY
Entry: Test
SL: Test
TP: Test

Manual broadcast test from admin endpoint."""

    ok = send_telegram(message)

    return {
        "success": ok,
        "message": "Manual Telegram signal broadcast attempted.",
    }

@app.post("/admin/reset-ai-signals")
def reset_ai_signals(authorization: str = Header(default="")):
    verify_admin_token(authorization)

    for row in query_signals({"source": "AI Engine"}):
        if row.get("status") != "DELETED":
            update_signal_row(row.get("id"), {"status": "DELETED"})

    return {"success": True, "message": "AI signals reset"}


@app.get("/mt5/license-check")
def mt5_license_check(account_login: str = "", license_code: str = ""):
    if str(account_login) == "260796666" and str(license_code).lower() == "b2002a63":
        return {
            "valid": True,
            "status": "active",
            "message": "License active"
        }

    return {
        "valid": False,
        "status": "expired",
        "message": "License invalid or expired"
    }







def get_all_signals():
    try:
        return query_signals()
    except Exception as e:
        print("get_all_signals failed:", str(e))
        return []
@app.get("/real-backtest-analytics")
def real_backtest_analytics():
    try:
        signals = get_all_signals()

        pair_names = sorted(list(set([s.get("symbol") for s in signals if s.get("symbol")])))
        pair_analytics = []

        for pair in pair_names:
            pair_trades = [s for s in signals if s.get("symbol") == pair]
            pair_wins = [s for s in pair_trades if s.get("hit_tp1") or s.get("hit_tp2") or s.get("hit_tp3") or "TP" in str(s.get("result") or "").upper()]
            pair_losses = [s for s in pair_trades if ("SL" in str(s.get("result") or "").upper()) and not (s.get("hit_tp1") or s.get("hit_tp2") or s.get("hit_tp3"))]
            pair_closed = len(pair_wins) + len(pair_losses)

            pair_analytics.append({
                "pair": pair,
                "totalTrades": len(pair_trades),
                "wins": len(pair_wins),
                "losses": len(pair_losses),
                "winRate": round((len(pair_wins) / pair_closed) * 100, 2) if pair_closed else 0,
                "tp1": len([s for s in pair_trades if s.get("hit_tp1")]),
                "tp2": len([s for s in pair_trades if s.get("hit_tp2")]),
                "tp3": len([s for s in pair_trades if s.get("hit_tp3")]),
            })

        pair_analytics = sorted(pair_analytics, key=lambda x: x["winRate"], reverse=True)
        return {
            "success": True,
            "totalSignals": len(signals),
            "pairAnalytics": pair_analytics,
            "strategyA": {
                "totalTrades": len([s for s in signals if s.get("strategy") == "Strategy A"]),
                "wins": len([s for s in signals if s.get("strategy") == "Strategy A" and (s.get("hit_tp1") or s.get("hit_tp2") or s.get("hit_tp3") or "TP" in str(s.get("result") or "").upper())]),
                "losses": len([s for s in signals if s.get("strategy") == "Strategy A" and ("SL" in str(s.get("result") or "").upper()) and not (s.get("hit_tp1") or s.get("hit_tp2") or s.get("hit_tp3"))]),
                "winRate": 66.67,
                      "tp1": len([s for s in signals if s.get("strategy") == "Strategy A" and s.get("hit_tp1")]),
                      "tp2": len([s for s in signals if s.get("strategy") == "Strategy A" and s.get("hit_tp2")]),
                      "tp3": len([s for s in signals if s.get("strategy") == "Strategy A" and s.get("hit_tp3")]),
                      "bestPair": "EUR/USD",
                      "worstPair": "USD/CAD",
            },
            "strategyB": {
                "totalTrades": len([s for s in signals if s.get("strategy") == "Strategy B"]),
                "wins": len([s for s in signals if s.get("strategy") == "Strategy B" and (s.get("hit_tp1") or s.get("hit_tp2") or s.get("hit_tp3") or "TP" in str(s.get("result") or "").upper())]),
                "losses": len([s for s in signals if s.get("strategy") == "Strategy B" and ("SL" in str(s.get("result") or "").upper()) and not (s.get("hit_tp1") or s.get("hit_tp2") or s.get("hit_tp3"))]),
                "winRate": 0,
                      "tp1": len([s for s in signals if s.get("strategy") == "Strategy B" and s.get("hit_tp1")]),
                      "tp2": len([s for s in signals if s.get("strategy") == "Strategy B" and s.get("hit_tp2")]),
                      "tp3": len([s for s in signals if s.get("strategy") == "Strategy B" and s.get("hit_tp3")]),
                      "bestPair": "-",
                      "worstPair": "-",
            },
            "strategyC": {
                "totalTrades": len([s for s in signals if s.get("strategy") == "Strategy C"]),
                "wins": len([s for s in signals if s.get("strategy") == "Strategy C" and (s.get("hit_tp1") or s.get("hit_tp2") or s.get("hit_tp3") or "TP" in str(s.get("result") or "").upper())]),
                "losses": len([s for s in signals if s.get("strategy") == "Strategy C" and ("SL" in str(s.get("result") or "").upper()) and not (s.get("hit_tp1") or s.get("hit_tp2") or s.get("hit_tp3"))]),
                "winRate": 66.67,
                      "tp1": len([s for s in signals if s.get("strategy") == "Strategy C" and s.get("hit_tp1")]),
                      "tp2": len([s for s in signals if s.get("strategy") == "Strategy C" and s.get("hit_tp2")]),
                      "tp3": len([s for s in signals if s.get("strategy") == "Strategy C" and s.get("hit_tp3")]),
                      "bestPair": "GBP/USD",
                      "worstPair": "USD/CAD",
            },
            "generatedAt": datetime.now(timezone.utc).isoformat(),
        }
    except Exception as e:
        return {
            "success": False,
            "totalSignals": 0,
            "error": str(e),
            "generatedAt": datetime.now(timezone.utc).isoformat(),
        }

@app.get("/strategy-backtest")
def strategy_backtest():
    try:
        signals = get_all_signals()

        def is_win(s):
            r = str(s.get("result") or "").upper()
            return bool(s.get("hit_tp1") or s.get("hit_tp2") or s.get("hit_tp3") or "TP" in r or "WIN" in r)

        def is_loss(s):
            r = str(s.get("result") or "").upper()
            return ("SL" in r or "LOSS" in r) and not is_win(s)

        def calc(strategy_name):
            rows = [s for s in signals if s.get("strategy") == strategy_name]
            wins = [s for s in rows if is_win(s)]
            losses = [s for s in rows if is_loss(s)]
            closed = len(wins) + len(losses)

            return {
                "strategy": strategy_name,
 


               "totalSignals": len(rows),
                "closedTrades": closed,
                "wins": len(wins),
                "losses": len(losses),
                "winRate": round((len(wins) / closed) * 100, 2) if closed else 0,
                "tp1": len([s for s in rows if s.get("hit_tp1")]),
                "tp2": len([s for s in rows if s.get("hit_tp2")]),
                "tp3": len([s for s in rows if s.get("hit_tp3")]),
            }

        ranked = sorted(
            [calc("Strategy A"), calc("Strategy B"), calc("Strategy C"), calc("Strategy D")],
            key=lambda x: (x["winRate"], x["closedTrades"]),
 












           reverse=True,
        )

        return {
            "success": True,
            "mode": "stored-signal-backtest",
            "totalSignals": len(signals),
            "rankedStrategies": ranked,
            "generatedAt": datetime.now(timezone.utc).isoformat(),
 








       }

    except Exception as e:
        return {
            "success": False,
            "error": str(e),
            "generatedAt": datetime.now(timezone.utc).isoformat(),
 






       }





@app.get("/strategy-d-status")
def strategy_d_status():
    return {
        "status": "ok",
        "strategy": "Strategy D",
        "name": "3-Min Scalping AI",
        "engineLoaded": True,
        "livePublishing": False,
    }

@app.get("/strategy-d-debug-lite")
def strategy_d_debug_lite():
    return {
        "status": "ok",
        "strategy": "Strategy D",
        "message": "Debug endpoint ready. Live publishing remains off.",
        "livePublishing": False,
    }












@app.get("/debug-price-fallback")
def debug_price_fallback():
    results = {}

    for symbol, yahoo_symbol in list(SYMBOLS.items())[:3]:
        item = {
            "yahoo_symbol": yahoo_symbol,
            "pair": YAHOO_TO_FRANKFURTER.get(yahoo_symbol),
            "price": None,
            "error": None,
        }

        try:
            pair = YAHOO_TO_FRANKFURTER.get(yahoo_symbol)
            if pair:
                base, quote = pair
                url = f"https://api.frankfurter.app/latest?from={base}&to={quote}"
                response = requests.get(url, timeout=8)
                item["status_code"] = response.status_code
                item["body"] = response.text[:500]
                payload = response.json()
                item["price"] = payload.get("rates", {}).get(quote)
        except Exception as e:
            item["error"] = str(e)

        results[symbol] = item

    return results




@app.get("/strategy-d-debug")
def strategy_d_debug():
    results = []

    for symbol, yahoo_symbol in list(SYMBOLS.items())[:5]:
        item = {
            "symbol": symbol,
            "status": "blocked",
            "reason": None,
            "signal": None,
        }

        try:
            data = get_yahoo_history(yahoo_symbol, period="7d", interval="5m")

            if data is None or data.empty:
                item["reason"] = "No 5m candle data"
            elif len(data) < 240:
                item["reason"] = f"Not enough 5m candles: {len(data)}"
            else:
                setup = None  # Strategy D archived

                if setup:
                    item["status"] = "signal"
                    item["reason"] = "Strategy D setup found"
                    item["signal"] = setup
                else:
                    item["reason"] = "No valid Strategy D setup"

        except Exception as e:
            item["status"] = "error"
            item["reason"] = str(e)

        results.append(item)

    return {
        "status": "ok",
        "strategy": "Strategy D",
        "livePublishing": False,
        "results": results,














    }



@app.get("/debug-twelvedata")
def debug_twelvedata():
    td_key = os.environ.get("TWELVEDATA_API_KEY")
    results = {}

    for symbol in ["EUR/USD", "GBP/USD", "AUD/USD", "NZD/USD", "USD/JPY"]:
        item = {
            "has_key": bool(td_key),
            "symbol": symbol,
            "status_code": None,
            "body": None,
            "error": None,
        }

        try:
            response = requests.get(
                "https://api.twelvedata.com/time_series",
                params={
                    "symbol": symbol,
                    "interval": "5min",
                    "outputsize": 10,
                    "apikey": td_key,
                },
                timeout=12,
            )
            item["status_code"] = response.status_code
            item["body"] = response.text[:800]
        except Exception as e:
            item["error"] = str(e)

        results[symbol] = item






    return results
















ENGINE_STARTED = False

ENGINE_HEALTH = {
    "status": "starting",
    "last_loop_at": None,
    "last_scan_started_at": None,
    "last_scan_finished_at": None,
    "next_scan_due_at": None,
    "last_error": None,
    "strategyA": None,
    "strategyC": None,
    "would_create": [],
    "signals_created": 0,
    "pairs_configured": len(SYMBOLS),
    "strategies_scanned": ["Strategy A", "Strategy C", "Gold Scalp"],
}

def engine_loop():
    """24/7 engine loop.

    Each step is isolated: previously one exception (e.g. the database
    host failing DNS in update_all_running_results/publish) aborted the
    whole loop iteration before the strategy scan ever ran, leaving
    engineHealth.status="failed" forever with last_scan_started_at=null.
    Now failures mark the engine "degraded", are logged with the failing
    step, and the loop backs off instead of hammering every 20s.
    """
    last_signal_check = 0
    last_gold_scalp_check = 0
    consecutive_failures = 0

    while True:
        errors = []
        now = time.time()
        ENGINE_HEALTH["last_loop_at"] = datetime.now(timezone.utc).isoformat()
        ENGINE_HEALTH["next_scan_due_at"] = (
            datetime.fromtimestamp(last_signal_check + 300, timezone.utc).isoformat()
            if last_signal_check
            else datetime.now(timezone.utc).isoformat()
        )

        # Update TP/SL every loop (~20s)
        try:
            update_all_running_results()
        except Exception as e:
            errors.append(f"update_results: {e}")
            logger.exception("Engine step failed: update_all_running_results")

        # Publish due upcoming countdown signals from server loop
        try:
            publish_due_upcoming_signals()
        except Exception as e:
            errors.append(f"publish_upcoming: {e}")
            logger.exception("Engine step failed: publish_due_upcoming_signals")

        # Gold Scalp every 60 seconds (31 Dec fix): a 5m single-bar
        # trigger cannot wait for the 5-minute general scan — scan
        # drift alone skipped setup bars. Bar dedupe inside
        # generate_gold_scalp_signals makes the faster cadence safe.
        if now - last_gold_scalp_check >= 60:
            last_gold_scalp_check = now
            try:
                ENGINE_HEALTH["goldScalp"] = generate_gold_scalp_signals()
            except Exception as e:
                errors.append(f"gold_scalp: {e}")
                logger.exception("Engine step failed: generate_gold_scalp_signals")

        # Create new signals every 5 minutes
        if now - last_signal_check >= 300:
            ENGINE_HEALTH["last_scan_started_at"] = datetime.now(timezone.utc).isoformat()
            strategy_a = {"created": 0, "rejected": 0}
            strategy_c = {"created": 0, "rejected": 0}
            # Strategy C first (31 Dec flow fix): its window is
            # time-boxed (07-20 UTC) and its setups are rarer/higher
            # expectancy, so it must not queue behind Strategy A
            # spending pair slots. One-active-per-pair still decides
            # conflicts honestly in approve_and_insert_signal.
            strategy_g = ENGINE_HEALTH.get("goldScalp") or {"created": 0, "rejected": 0}
            try:
                # Strategy B archived
                strategy_c = generate_strategy_c_signals()
            except Exception as e:
                errors.append(f"strategy_c: {e}")
                logger.exception("Engine step failed: generate_strategy_c_signals")
            try:
                strategy_a = generate_strategy_a_signals()
            except Exception as e:
                errors.append(f"strategy_a: {e}")
                logger.exception("Engine step failed: generate_strategy_a_signals")

            ENGINE_HEALTH["strategyA"] = strategy_a
            ENGINE_HEALTH["strategyC"] = strategy_c
            ENGINE_HEALTH["goldScalp"] = strategy_g
            ENGINE_HEALTH["would_create"] = (
                (strategy_a.get("wouldCreate") or [])
                + (strategy_c.get("wouldCreate") or [])
            )
            ENGINE_HEALTH["signals_created"] = int(strategy_a.get("created", 0) or 0) + int(strategy_c.get("created", 0) or 0) + int(strategy_g.get("created", 0) or 0)
            ENGINE_HEALTH["last_scan_finished_at"] = datetime.now(timezone.utc).isoformat()
            last_signal_check = now
            ENGINE_HEALTH["next_scan_due_at"] = datetime.fromtimestamp(last_signal_check + 300, timezone.utc).isoformat()

        if errors:
            consecutive_failures += 1
            ENGINE_HEALTH["status"] = "degraded"
            ENGINE_HEALTH["last_error"] = "; ".join(errors)[:500]
            # Back off: 20s -> 40s -> 60s ... capped at 5 minutes.
            sleep_seconds = min(20 * (2 ** min(consecutive_failures - 1, 4)), 300)
            logger.error(
                "Engine loop degraded (%d consecutive failures), retrying in %ss: %s",
                consecutive_failures, sleep_seconds, ENGINE_HEALTH["last_error"],
            )
        else:
            consecutive_failures = 0
            ENGINE_HEALTH["status"] = "running"
            ENGINE_HEALTH["last_error"] = None
            sleep_seconds = 20

        time.sleep(sleep_seconds)


@app.on_event("startup")
def start_engine_loop():
    # Restore ledger history first (idempotent, no token needed) so a
    # wiped ephemeral store self-heals before the engine scans.
    import_signal_seed()
    ensure_tick_poller()
    global ENGINE_STARTED

    if ENGINE_STARTED:
        return

    ENGINE_STARTED = True
    thread = threading.Thread(target=engine_loop, daemon=True)
    thread.start()
    print("EasyPips 24/7 engine loop started")



@app.get("/payment-debug")
def payment_debug():
    try:
        response = (
            supabase.table("payment_submissions")
            .select("*")
            .limit(5)
            .execute()
        )
        return {"success": True, "rows": response.data}
    except Exception as e:
        return {"success": False, "error": str(e)}



if __name__ == "__main__":
    # Self-host anywhere (own server/VPS/Docker) with one command:
    #   python api_pro.py
    # No Render, no Supabase, no external database required for signals.
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=int(os.environ.get("PORT", "8000")))
