"""
ALGO ROBOT — Central Live Quote Snapshot & Telemetry Service
Caches real-time quote snapshots for all active instruments, calculates
daily changes, 52W breakouts, bid/ask depth, and freshness age.
"""

from __future__ import annotations
import logging
import threading
import time
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from sqlalchemy.orm import Session

from app.db.models import MarketQuote, Instrument, DataAuthenticityStatus
from app.db.session import SessionLocal
from app.market_data.exchange_calendar import exchange_calendar
from app.market_data.base_adapter import NormalizedTick

logger = logging.getLogger("algo_robot.market_data.live_quote")


class LiveQuoteService:
    """In-memory low-latency snapshot cache for equity quotes across NSE and BSE."""

    def __init__(self):
        self._lock = threading.RLock()
        self._quotes: Dict[str, Dict[str, Any]] = {} # key: instrument_id (e.g. "NSE_RELIANCE")
        self._last_db_sync: float = time.time()

    def process_tick(self, tick: NormalizedTick, db: Optional[Session] = None) -> Dict[str, Any]:
        """Ingests a normalized tick and updates the memory snapshot and optional DB quote."""
        with self._lock:
            inst_key = f"{tick.exchange.upper()}_{tick.symbol.upper()}"
            now = time.time()
            freshness_age_ms = max(0.0, (now - tick.timestamp) * 1000.0)

            # Determine authenticity status
            is_open = exchange_calendar.is_trading_session_open()
            if not is_open:
                status = DataAuthenticityStatus.EOD
            elif freshness_age_ms > 10000.0:
                status = DataAuthenticityStatus.STALE
            else:
                status = DataAuthenticityStatus.LIVE

            existing = self._quotes.get(inst_key)
            prev_close = existing.get("previous_close", tick.close) if existing else tick.close
            if tick.change != 0.0:
                change = tick.change
                pct_change = tick.percent_change if tick.percent_change != 0.0 else (round((change / prev_close) * 100.0, 2) if prev_close > 0 else 0.0)
            else:
                change = round(tick.ltp - prev_close, 2)
                pct_change = round((change / prev_close) * 100.0, 2) if prev_close > 0 else 0.0

            tick_h52 = getattr(tick, "high_52w", None)
            tick_l52 = getattr(tick, "low_52w", None)
            high_52w = tick_h52 if (tick_h52 is not None and tick_h52 > 0) else (max(existing.get("high_52w", 0.0), tick.high, tick.ltp) if existing else tick.high)
            low_52w = tick_l52 if (tick_l52 is not None and tick_l52 > 0) else (min(existing.get("low_52w", 9999999.0), tick.low, tick.ltp) if existing else tick.low)

            feed_source = getattr(tick, "feed_source", None) or "OFFICIAL_SNAPSHOT"

            snapshot = {
                "instrument_id": inst_key,
                "symbol": tick.symbol.upper(),
                "exchange": tick.exchange.upper(),
                "ltp": tick.ltp,
                "change": change,
                "percent_change": pct_change,
                "open": tick.open,
                "high": tick.high,
                "low": tick.low,
                "previous_close": prev_close,
                "volume": tick.volume,
                "bid": tick.bid,
                "ask": tick.ask,
                "bid_qty": tick.bid_qty,
                "ask_qty": tick.ask_qty,
                "last_trade_qty": 0,
                "avg_price": round((tick.high + tick.low + tick.ltp) / 3.0, 2),
                "high_52w": high_52w,
                "low_52w": low_52w,
                "feed_source": feed_source,
                "data_status": status.value,
                "freshness_age_ms": round(freshness_age_ms, 1),
                "timestamp": tick.timestamp,
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }
            self._quotes[inst_key] = snapshot
            if tick.symbol.upper() in ("NIFTY", "NIFTY 50", "NIFTY50"):
                self._quotes["NSE_NIFTY"] = snapshot
                self._quotes["NIFTY"] = snapshot
                try:
                    from app.tick_engine import tick_engine
                    tick_engine.update_nifty_quote(snapshot)
                except Exception:
                    pass

            # Synchronize to legacy tick_engine.stocks dictionary for downstream engines
            try:
                from app.tick_engine import tick_engine
                sym_upper = tick.symbol.upper()
                tick_engine.stocks[sym_upper] = {
                    "symbol": sym_upper,
                    "ltp": tick.ltp,
                    "change": change,
                    "percent_change": pct_change,
                    "open": tick.open,
                    "high": max(tick.high, tick.ltp),
                    "low": min(tick.low, tick.ltp) if tick.low > 0 else tick.ltp,
                    "high_52w": high_52w,
                    "low_52w": low_52w,
                    "previous_close": prev_close,
                    "volume": tick.volume,
                    "bid": tick.bid,
                    "ask": tick.ask,
                    "bid_qty": tick.bid_qty,
                    "ask_qty": tick.ask_qty,
                    "feed_source": feed_source,
                    "data_status": status.value,
                    "last_tick_direction": "UP" if change > 0 else ("DOWN" if change < 0 else "FLAT"),
                    # REST polls carry the poll wall-clock, not an exchange tick time: leave blank (UNAVAILABLE)
                    "last_tick_time": ("" if "REST" in str(feed_source).upper()
                                       else time.strftime("%H:%M:%S", time.localtime(tick.timestamp))),
                }
            except Exception:
                pass

            # Asynchronously enqueue dirty quote to batch persistence worker
            try:
                from app.market_data.batch_persistence_worker import batch_persistence_worker
                batch_persistence_worker.enqueue_quote(snapshot)
            except Exception:
                pass

            return snapshot

    def get_quote(self, instrument_key: str) -> Optional[Dict[str, Any]]:
        with self._lock:
            k = instrument_key.upper()
            if k in self._quotes:
                return self._quotes[k]
            if f"NSE_{k}" in self._quotes:
                return self._quotes[f"NSE_{k}"]
            if f"BSE_{k}" in self._quotes:
                return self._quotes[f"BSE_{k}"]
            for key, val in self._quotes.items():
                if key.endswith(f"_{k}"):
                    return val
            return None

    def get_quotes_batch(self, instrument_keys: List[str]) -> Dict[str, Dict[str, Any]]:
        with self._lock:
            result = {}
            for k in instrument_keys:
                key_upper = k.upper()
                if key_upper in self._quotes:
                    result[key_upper] = self._quotes[key_upper]
            return result

    def get_all_quotes(self) -> List[Dict[str, Any]]:
        with self._lock:
            return list(self._quotes.values())

    def get_nifty_quote(self, db: Optional[Session] = None) -> Dict[str, Any]:
        """
        Retrieves authentic real-time or last-traded NIFTY 50 quote from Paytm Money feed.
        Never returns synthetic or fabricated prices.
        """
        with self._lock:
            # 1. Check in-memory tick quote
            for key in ("NSE_NIFTY", "NIFTY", "NSE_NIFTY 50", "NIFTY 50"):
                if key in self._quotes:
                    q = self._quotes[key]
                    age_ms = max(0.0, (time.time() - q.get("timestamp", time.time())) * 1000.0)
                    return {
                        "symbol": "NIFTY",
                        "name": "NIFTY 50",
                        "exchange": "NSE",
                        "instrument_id": "NSE_NIFTY",
                        "security_id": "13",
                        "ltp": q.get("ltp"),
                        "change": q.get("change", 0.0),
                        "percent_change": q.get("percent_change", 0.0),
                        "open": q.get("open"),
                        "high": q.get("high"),
                        "low": q.get("low"),
                        "previous_close": q.get("previous_close"),
                        "timestamp": q.get("timestamp"),
                        "freshness_age_ms": round(age_ms, 1),
                        "data_status": "REAL_TIME_STREAMING" if age_ms < 60000 else "LAST_TRADED_PRICE",
                        "source": "PAYTM_MONEY_OFFICIAL_FEED",
                        "is_available": q.get("ltp") is not None and q.get("ltp") > 0,
                    }

        # 2. Check DB fallback for persistent Paytm quote
        close_db = False
        try:
            if db is None:
                from app.db.session import SessionLocal
                db = SessionLocal()
                close_db = True
            from app.db.models import MarketQuote, Instrument
            mq = db.query(MarketQuote).join(Instrument, MarketQuote.instrument_id == Instrument.id)\
                .filter(Instrument.trading_symbol.in_(["NIFTY", "NIFTY 50"])).first()
            if mq and mq.ltp and mq.ltp > 0:
                age_ms = max(0.0, (time.time() - (mq.timestamp or time.time())) * 1000.0)
                return {
                    "symbol": "NIFTY",
                    "name": "NIFTY 50",
                    "exchange": "NSE",
                    "instrument_id": "NSE_NIFTY",
                    "security_id": "13",
                    "ltp": mq.ltp,
                    "change": mq.change or 0.0,
                    "percent_change": mq.percent_change or 0.0,
                    "open": mq.open,
                    "high": mq.high,
                    "low": mq.low,
                    "previous_close": mq.previous_close,
                    "timestamp": mq.timestamp,
                    "freshness_age_ms": round(age_ms, 1),
                    "data_status": "LAST_TRADED_PRICE",
                    "source": "PAYTM_MONEY_POSTGRES_CACHE",
                    "is_available": True,
                }
        except Exception:
            pass
        finally:
            if close_db and db:
                db.close()

        # 3. Explicit DATA_UNAVAILABLE state (Never fabricated or fake)
        return {
            "symbol": "NIFTY",
            "name": "NIFTY 50",
            "exchange": "NSE",
            "instrument_id": "NSE_NIFTY",
            "security_id": "13",
            "ltp": None,
            "change": None,
            "percent_change": None,
            "open": None,
            "high": None,
            "low": None,
            "previous_close": None,
            "timestamp": None,
            "freshness_age_ms": None,
            "data_status": "DATA_UNAVAILABLE",
            "source": "PAYTM_MONEY",
            "is_available": False,
            "message": "Awaiting live quote stream or market session open from Paytm Money (Token 13).",
        }

    def fetch_live_quotes_via_sdk(
        self,
        symbols: List[str],
        mode_type: str = "FULL"
    ) -> Dict[str, Any]:
        """
        Fetches live market quotes using official pyPMClient method:
        pm.get_live_market_data(mode_type, preferences)
        Preferences format: 'EXCHANGE:SECURITY_ID:SCRIP_TYPE' (e.g. 'NSE:2885:EQUITY')
        """
        try:
            from app.market_data.paytm_auth import paytm_auth_service
            from app.market_data.paytm_security_master import paytm_security_master

            pm = paytm_auth_service.get_pm_client()
            if not pm or not paytm_auth_service.is_authenticated():
                return {"status": "unauthorized", "message": "Paytm Money session not active", "quotes": {}}

            preferences: List[str] = []
            sec_to_sym: Dict[str, Any] = {}

            for sym in symbols:
                clean_sym = sym.strip().upper()
                ex = "NSE"
                if clean_sym.startswith("BSE:") or clean_sym.endswith(".BO"):
                    ex = "BSE"
                    clean_sym = clean_sym.replace("BSE:", "").replace(".BO", "")
                elif clean_sym.startswith("NSE:") or clean_sym.endswith(".NS"):
                    ex = "NSE"
                    clean_sym = clean_sym.replace("NSE:", "").replace(".NS", "")

                sec_id = paytm_security_master.resolve_paytm_id(ex, clean_sym)
                if sec_id:
                    pref = f"{ex}:{sec_id}:EQUITY"
                    preferences.append(pref)
                    sec_to_sym[str(sec_id)] = (clean_sym, ex)

            if not preferences:
                return {"status": "error", "message": "No valid Paytm security IDs resolved", "quotes": {}}

            resp = pm.get_live_market_data(mode_type=mode_type, preferences=preferences)
            raw_data = resp.get("data", []) if isinstance(resp, dict) else []

            updated_quotes: Dict[str, Any] = {}
            for item in raw_data:
                sec_id_val = str(item.get("security_id", ""))
                sym_ex = sec_to_sym.get(sec_id_val)
                sym = sym_ex[0] if sym_ex else f"SEC_{sec_id_val}"
                ex = sym_ex[1] if sym_ex else "NSE"

                ltp = float(item.get("last_price", 0.0))
                if ltp <= 0:
                    continue

                open_p = float(item.get("open", ltp))
                close_p = float(item.get("close", ltp))
                high_p = float(item.get("high", max(ltp, open_p)))
                low_p = float(item.get("low", min(ltp, open_p)))
                change = float(item.get("change_absolute", round(ltp - close_p, 2)))
                pct_change = float(item.get("change_percent", round((change / close_p) * 100.0, 2) if close_p else 0.0))

                norm = NormalizedTick(
                    symbol=sym,
                    exchange=ex,
                    instrument_token=int(sec_id_val) if sec_id_val.isdigit() else 0,
                    ltp=ltp,
                    change=change,
                    percent_change=pct_change,
                    open=open_p,
                    high=high_p,
                    low=low_p,
                    close=close_p,
                    volume=int(item.get("volume_traded", 0)),
                    bid=0.0,  # best bid/ask not supplied by this Paytm endpoint: UNAVAILABLE, never invented
                    ask=0.0,
                    bid_qty=int(item.get("total_buy_quantity", 0)),
                    ask_qty=int(item.get("total_sell_quantity", 0)),
                    oi=0,
                    timestamp=time.time(),
                    feed_source="PAYTM_MONEY_REST",
                )
                snapshot = self.process_tick(norm)
                updated_quotes[sym] = snapshot

            return {"status": "success", "quotes": updated_quotes}
        except Exception as e:
            logger.error("Failed fetching live market data via pyPMClient: %s", e)
            return {"status": "error", "message": str(e), "quotes": {}}

    def hydrate_initial_quotes(self, db: Optional[Session] = None) -> None:
        """Pre-warms memory cache from DB market_quotes table on system startup."""
        close_db = False
        if db is None:
            db = SessionLocal()
            close_db = True

        try:
            from sqlalchemy.orm import joinedload
            quotes = db.query(MarketQuote).options(joinedload(MarketQuote.instrument)).all()
            with self._lock:
                for q in quotes:
                    inst = q.instrument
                    if not inst:
                        continue
                    key = inst.instrument_id
                    cur_ltp = float(q.ltp or 0.0)
                    cur_h52 = float(q.high_52w or 0.0)
                    cur_l52 = float(q.low_52w or 0.0)
                    # Rows created by seed_all_india_universe are formula-generated placeholders
                    # (high_52w = ltp*1.35, low_52w = ltp*0.65): never serve them as exchange quotes.
                    if cur_ltp > 0 and abs(cur_h52 - round(cur_ltp * 1.35, 2)) < 0.02 and abs(cur_l52 - round(cur_ltp * 0.65, 2)) < 0.02:
                        continue
                    # 52-week range is never estimated: 0.0 = UNAVAILABLE
                    if cur_h52 < cur_ltp or cur_h52 == 528.66:
                        cur_h52 = 0.0
                    if cur_l52 > cur_ltp:
                        cur_l52 = 0.0

                    self._quotes[key] = {
                        "instrument_id": key,
                        "symbol": inst.exchange_symbol,
                        "exchange": inst.exchange.value if hasattr(inst.exchange, "value") else str(inst.exchange),
                        "ltp": cur_ltp,
                        "change": q.change,
                        "percent_change": q.percent_change,
                        "open": q.open,
                        "high": q.high,
                        "low": q.low,
                        "previous_close": q.previous_close,
                        "volume": q.volume,
                        "bid": q.bid,
                        "ask": q.ask,
                        "bid_qty": q.bid_qty,
                        "ask_qty": q.ask_qty,
                        "high_52w": cur_h52,
                        "low_52w": cur_l52,
                        # A stored row has no provenance: it is a persisted snapshot, never a verified exchange
                        # quote. It stays STALE until a genuine Paytm tick/quote replaces it.
                        "data_status": "STALE",
                        "feed_source": "DB_SNAPSHOT",
                        "freshness_age_ms": q.freshness_age_ms,
                        "timestamp": q.timestamp,
                    }
            logger.info("LiveQuoteService hydrated %d quote snapshots from DB.", len(quotes))
        except Exception as e:
            logger.warning("LiveQuoteService pre-warm deferred: %s", e)
        finally:
            if close_db:
                db.close()

    def _sync_dirty_quotes_to_db(self, db: Session) -> None:
        """Persists memory snapshots back to DB."""
        try:
            for inst_id, qdata in list(self._quotes.items()):
                inst = db.query(Instrument).filter(Instrument.instrument_id == inst_id).first()
                if not inst:
                    continue
                quote = db.query(MarketQuote).filter(MarketQuote.instrument_id == inst.id).first()
                if quote:
                    quote.ltp = qdata["ltp"]
                    quote.change = qdata["change"]
                    quote.percent_change = qdata["percent_change"]
                    quote.high = qdata["high"]
                    quote.low = qdata["low"]
                    quote.volume = qdata["volume"]
                    quote.timestamp = qdata["timestamp"]
            db.commit()
        except Exception as e:
            db.rollback()
            logger.error("Error syncing quotes to DB: %s", e)


live_quote_service = LiveQuoteService()
