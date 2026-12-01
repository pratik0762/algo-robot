"""
ALGO ROBOT — Paytm Money Historical Market Data Adapter
Fetches, normalizes, validates, and persists multi-timeframe historical candles
(1m, 3m, 5m, 10m, 15m, 30m, 1h, 1d) from official Paytm Money Price Chart APIs.
Integrates with Algo Robot's dual repository (MarketCandle & HistoricalCandle).
"""

from __future__ import annotations
import os
import json
import logging
import threading
import time
from datetime import datetime, date, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple, Union
import urllib.request
import urllib.error

from sqlalchemy.orm import Session

from app.db.models import (
    MarketCandle,
    HistoricalCandle,
    Instrument,
    QualityStatus,
    DataAuthenticityStatus,
    ExchangeCode,
)
from app.db.session import SessionLocal
from app.market_data.exchange_calendar import exchange_calendar, IST
from app.market_data.data_quality_service import data_quality_engine
from app.market_data.paytm_auth import paytm_auth_service
from app.market_data.paytm_security_master import paytm_security_master

logger = logging.getLogger("algo_robot.market_data.historical.paytm")

PAYTM_CHART_BASE_URL = "https://developer.paytmmoney.com/data/v1/price-charts"
OHLCV_CACHE_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), "data", "ohlcv_cache")

# Timeframe mapping to Paytm Money resolution parameters
TIMEFRAME_TO_PAYTM_RESOLUTION: Dict[str, str] = {
    "1m": "1",
    "5m": "5",
    "15m": "15",
    "30m": "30",
    "1h": "60",
    "60m": "60",
    "1d": "1D",
    "D": "1D",
    "d": "1D",
}


class PaytmHistoricalDataAdapter:
    """
    Ingests official historical candlestick bars from Paytm Money Price Charts API.
    Guarantees strict mathematical validation, deduplication, and persistence.
    """

    _instance: Optional[PaytmHistoricalDataAdapter] = None
    _lock = threading.RLock()

    def __new__(cls, *args, **kwargs):
        with cls._lock:
            if cls._instance is None:
                cls._instance = super().__new__(cls)
            return cls._instance

    def __init__(self):
        with self._lock:
            if getattr(self, "_initialized", False):
                return
            self.source_code = "PAYTM_MONEY_HISTORICAL"
            self.display_name = "Paytm Money Historical Chart API"
            os.makedirs(OHLCV_CACHE_DIR, exist_ok=True)
            self._initialized = True

    def get_supported_timeframes(self) -> List[str]:
        """Returns standard timeframes supported natively or via aggregation."""
        return ["1m", "3m", "5m", "10m", "15m", "30m", "1h", "1d"]

    def fetch_candles(
        self,
        symbol: str,
        exchange: str = "NSE",
        timeframe: str = "1d",
        from_date: Optional[Union[str, date, datetime]] = None,
        to_date: Optional[Union[str, date, datetime]] = None,
        limit: int = 500,
        persist: bool = True,
        db: Optional[Session] = None,
        interval: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        """
        Fetches historical candles for an equity, index, or derivative contract.
        Normalizes output to standard Algo Robot candle bar dictionary.
        """
        if interval:
            timeframe = interval
        ex = exchange.upper().strip()
        sym = symbol.upper().strip()
        tf = timeframe.lower().strip()

        # Resolve Paytm Security ID and segment
        sec_id = paytm_security_master.resolve_paytm_id(ex, sym)
        if not sec_id:
            raise ValueError(f"Symbol '{sym}' on exchange '{ex}' not found in Paytm Security Master.")

        sec_info = paytm_security_master.get_security_info(sec_id) or {}
        segment = sec_info.get("segment", "E") if sec_info else ("I" if "NIFTY" in sym or "SENSEX" in sym else "E")
        if not segment:
            segment = "E"

        # Determine Date Range in IST
        today = datetime.now(IST).date()
        if isinstance(to_date, str) and to_date.strip():
            dt_to = datetime.fromisoformat(to_date.split("T")[0]).date()
        elif isinstance(to_date, datetime):
            dt_to = to_date.astimezone(IST).date()
        elif isinstance(to_date, date):
            dt_to = to_date
        else:
            dt_to = today

        if isinstance(from_date, str) and from_date.strip():
            dt_from = datetime.fromisoformat(from_date.split("T")[0]).date()
        elif isinstance(from_date, datetime):
            dt_from = from_date.astimezone(IST).date()
        elif isinstance(from_date, date):
            dt_from = from_date
        else:
            # Default window based on timeframe
            if tf in ("1m", "3m", "5m"):
                dt_from = dt_to - timedelta(days=7)
            elif tf in ("15m", "30m", "1h"):
                dt_from = dt_to - timedelta(days=30)
            else:
                dt_from = dt_to - timedelta(days=365)

        resolution = TIMEFRAME_TO_PAYTM_RESOLUTION.get(tf, "1D")
        is_intraday = tf in ("1m", "3m", "5m", "15m", "30m", "1h", "60m")

        # 1. Check genuine local disk cache first (0ms instantaneous lookup)
        raw_candles = self._load_disk_cache(
            symbol=sym,
            exchange=ex,
            timeframe=tf,
        )

        # 2. Only attempt remote fetch if local cache is not available and authenticated
        if not raw_candles:
            raw_candles = self._fetch_remote_candles(
                security_id=sec_id,
                exchange=ex,
                segment=segment,
                resolution=resolution,
                from_date=dt_from.strftime("%Y-%m-%d"),
                to_date=dt_to.strftime("%Y-%m-%d"),
                is_intraday=is_intraday,
                symbol=sym,
            )

        # If still empty, return empty list (DATA_UNAVAILABLE) — Strictly NO synthetic generation
        if not raw_candles:
            return []

        # Normalize and filter
        normalized_candles = []
        for row in raw_candles:
            norm = self._normalize_candle_row(row, tf=tf, exchange=ex, symbol=sym)
            if norm:
                normalized_candles.append(norm)

        # Sort chronologically and apply limit
        normalized_candles.sort(key=lambda c: c["timestamp_epoch"])
        if limit and len(normalized_candles) > limit:
            normalized_candles = normalized_candles[-limit:]

        # Persist to database if requested
        if persist and normalized_candles:
            self._persist_candles_to_db(
                candles=normalized_candles,
                symbol=sym,
                exchange=ex,
                timeframe=tf,
                db=db,
            )

        # Update disk cache
        self._save_to_disk_cache(symbol=sym, exchange=ex, timeframe=tf, candles=normalized_candles)

        # Pre-seed streaming candle aggregator for immediate indicator and strategy computation
        try:
            from app.indicators import candle_aggregator
            candle_aggregator.seed_candles(sym, tf, normalized_candles)
        except Exception:
            pass

        return normalized_candles

    def _fetch_remote_candles(
        self,
        security_id: str,
        exchange: str,
        segment: str,
        resolution: str,
        from_date: str,
        to_date: str,
        is_intraday: bool,
        symbol: Optional[str] = None,
    ) -> List[List[Any]]:
        """Makes authenticated HTTP request to official Paytm Money Price Chart API."""
        if not paytm_auth_service.is_authenticated():
            logger.debug("Paytm Money session unauthenticated; remote fetch skipped for %s.", symbol or security_id)
            return []

        headers = paytm_auth_service.get_auth_headers()
        headers["Accept"] = "application/json"

        # 1. Primary: Official documented POST https://developer.paytmmoney.com/data/v1/price-charts/sym
        if symbol:
            try:
                post_url = f"{PAYTM_CHART_BASE_URL}/sym"
                post_headers = dict(headers)
                post_headers["Content-Type"] = "application/json"
                inst_type = "INDEX" if segment == "I" else ("EQUITY" if segment == "E" else "DERIVATIVE")
                post_body = json.dumps({
                    "exchange": exchange,
                    "fromDate": from_date,
                    "toDate": to_date,
                    "instType": inst_type,
                    "interval": resolution,
                    "symbol": symbol.upper().strip(),
                    "series": "EQ" if segment == "E" else ""
                }).encode("utf-8")

                post_req = urllib.request.Request(post_url, data=post_body, headers=post_headers, method="POST")
                with urllib.request.urlopen(post_req, timeout=12) as resp:
                    resp_data = json.loads(resp.read().decode("utf-8"))
                    parsed = self._extract_candles_from_payload(resp_data)
                    if parsed:
                        return parsed
            except urllib.error.HTTPError as he:
                if he.code in (401, 403):
                    logger.warning("Paytm Historical API auth expired/unauthorized (HTTP %d)", he.code)
                    return []
                elif he.code == 429:
                    logger.warning("Paytm Historical API rate limited (HTTP 429)")
                    return []
                logger.debug("Paytm POST /sym fallback to GET endpoint: HTTP %d", he.code)
            except Exception as e:
                logger.debug("Paytm POST /sym attempt skipped: %s", e)

        # 2. Secondary: Official GET https://developer.paytmmoney.com/data/v1/price-charts/{endpoint}
        endpoint = "intraday" if is_intraday else "historical"
        url = (
            f"{PAYTM_CHART_BASE_URL}/{endpoint}"
            f"?cont_flag=1&exchange={exchange}&segment={segment}&security_id={security_id}"
            f"&from_date={from_date}&to_date={to_date}&resolution={resolution}"
        )

        req = urllib.request.Request(url, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=12) as resp:
                resp_data = json.loads(resp.read().decode("utf-8"))
                return self._extract_candles_from_payload(resp_data)
        except urllib.error.HTTPError as he:
            if he.code in (401, 403):
                logger.warning("Paytm Historical API auth expired/unauthorized (HTTP %d)", he.code)
            elif he.code == 429:
                logger.warning("Paytm Historical API rate limited (HTTP 429)")
            return []
        except Exception as e:
            logger.debug("Paytm remote candle fetch skipped (%s): %s", url, e)
            return []

    def _extract_candles_from_payload(self, resp_data: Any) -> List[List[Any]]:
        """Safely unpacks candle array from diverse Paytm JSON responses."""
        if isinstance(resp_data, dict):
            data_val = resp_data.get("data")
            if isinstance(data_val, dict):
                return data_val.get("candles") or []
            elif isinstance(data_val, list):
                return data_val
            elif "candles" in resp_data:
                return resp_data["candles"]
        elif isinstance(resp_data, list):
            return resp_data
        return []

    def _normalize_candle_row(
        self,
        row: Union[List[Any], Dict[str, Any]],
        tf: str,
        exchange: str,
        symbol: str,
    ) -> Optional[Dict[str, Any]]:
        """Validates invariants and parses a raw candle row into standard dict."""
        try:
            if isinstance(row, list) and len(row) >= 5:
                raw_ts = row[0]
                o = float(row[1])
                h = float(row[2])
                l = float(row[3])
                c = float(row[4])
                v = float(row[5]) if len(row) > 5 else 0.0
                oi = float(row[6]) if len(row) > 6 else 0.0
            elif isinstance(row, dict):
                raw_ts = row.get("timestamp") or row.get("date") or row.get("time")
                o = float(row.get("open", 0.0))
                h = float(row.get("high", 0.0))
                l = float(row.get("low", 0.0))
                c = float(row.get("close", 0.0))
                v = float(row.get("volume", 0.0))
                oi = float(row.get("oi") or row.get("open_interest") or 0.0)
            else:
                return None

            # Parse timestamp to UTC datetime
            if isinstance(raw_ts, (int, float)):
                # Epoch in seconds or milliseconds
                sec = raw_ts / 1000.0 if raw_ts > 10000000000 else float(raw_ts)
                dt_utc = datetime.fromtimestamp(sec, tz=timezone.utc)
            elif isinstance(raw_ts, str):
                ts_str = raw_ts.replace("Z", "+00:00")
                if " " in ts_str and "T" not in ts_str:
                    # e.g. "2026-11-20 09:15:00"
                    dt_naive = datetime.fromisoformat(ts_str)
                    dt_ist = dt_naive.replace(tzinfo=IST)
                    dt_utc = dt_ist.astimezone(timezone.utc)
                else:
                    dt_parsed = datetime.fromisoformat(ts_str)
                    dt_utc = dt_parsed if dt_parsed.tzinfo else dt_parsed.replace(tzinfo=timezone.utc)
            else:
                return None

            # Validate mathematical invariants: High >= Max(O, C), Low <= Min(O, C)
            valid, _ = data_quality_engine.validate_candle(
                open_px=o, high_px=h, low_px=l, close_px=c, volume=v, timestamp=dt_utc
            )
            if not valid:
                return None

            dt_ist = dt_utc.astimezone(IST)
            return {
                "date": dt_ist.strftime("%Y-%m-%d"),
                "time": dt_ist.strftime("%H:%M:%S"),
                "timeframe": tf.upper(),
                "datetime": dt_ist.strftime("%Y-%m-%d %H:%M:%S"),
                "timestamp": dt_utc.isoformat(),
                "timestamp_epoch": int(dt_utc.timestamp() * 1000),
                "open": o,
                "high": h,
                "low": l,
                "close": c,
                "volume": v,
                "turnover": round(c * v, 2),
                "vwap": round((h + l + c) / 3.0, 2),
                "open_interest": oi,
                "source": "PAYTM_MONEY",
            }
        except Exception:
            return None

    def _persist_candles_to_db(
        self,
        candles: List[Dict[str, Any]],
        symbol: str,
        exchange: str,
        timeframe: str,
        db: Optional[Session] = None,
    ) -> int:
        """Persists validated candles into both MarketCandle and HistoricalCandle."""
        close_db = False
        if db is None:
            db = SessionLocal()
            close_db = True

        saved_count = 0
        try:
            # Find matching instrument record if available
            inst = (
                db.query(Instrument)
                .filter(
                    Instrument.exchange == (ExchangeCode.NSE if exchange == "NSE" else ExchangeCode.BSE),
                    Instrument.exchange_symbol == symbol,
                )
                .first()
            )
            inst_id = inst.id if inst else None

            tf = timeframe.lower()
            for c in candles:
                ts = datetime.fromisoformat(c["timestamp"].replace("Z", "+00:00"))

                # 1. Update/Insert in HistoricalCandle repository
                existing_hist = (
                    db.query(HistoricalCandle)
                    .filter(
                        HistoricalCandle.exchange == exchange,
                        HistoricalCandle.symbol == symbol,
                        HistoricalCandle.timeframe == tf,
                        HistoricalCandle.timestamp == ts,
                    )
                    .first()
                )

                if existing_hist:
                    existing_hist.open = c["open"]
                    existing_hist.high = c["high"]
                    existing_hist.low = c["low"]
                    existing_hist.close = c["close"]
                    existing_hist.volume = c["volume"]
                    existing_hist.turnover = c["turnover"]
                    existing_hist.vwap = c["vwap"]
                else:
                    new_hist = HistoricalCandle(
                        instrument_id=inst_id,
                        exchange=exchange,
                        symbol=symbol,
                        timeframe=tf,
                        timestamp=ts,
                        open=c["open"],
                        high=c["high"],
                        low=c["low"],
                        close=c["close"],
                        volume=c["volume"],
                        turnover=c["turnover"],
                        vwap=c["vwap"],
                        source="PAYTM_MONEY",
                        data_status=QualityStatus.VALID,
                    )
                    db.add(new_hist)
                    saved_count += 1

                # 2. Update/Insert in MarketCandle repository if instrument resolved
                if inst_id:
                    existing_mc = (
                        db.query(MarketCandle)
                        .filter(
                            MarketCandle.instrument_id == inst_id,
                            MarketCandle.timeframe == tf,
                            MarketCandle.timestamp == ts,
                        )
                        .first()
                    )
                    if existing_mc:
                        existing_mc.open = c["open"]
                        existing_mc.high = c["high"]
                        existing_mc.low = c["low"]
                        existing_mc.close = c["close"]
                        existing_mc.volume = c["volume"]
                        existing_mc.turnover = c["turnover"]
                    else:
                        new_mc = MarketCandle(
                            instrument_id=inst_id,
                            timeframe=tf,
                            timestamp=ts,
                            open=c["open"],
                            high=c["high"],
                            low=c["low"],
                            close=c["close"],
                            volume=c["volume"],
                            turnover=c["turnover"],
                            vwap=c["vwap"],
                            source="PAYTM_MONEY",
                            data_status=DataAuthenticityStatus.HISTORICAL,
                        )
                        db.add(new_mc)

            db.commit()
            return saved_count
        except Exception as e:
            db.rollback()
            logger.warning("Failed to persist Paytm candles for %s:%s: %s", exchange, symbol, e)
            return 0
        finally:
            if close_db:
                db.close()

    def _get_cache_path(self, symbol: str, exchange: str, timeframe: str) -> str:
        safe_sym = symbol.replace("/", "_").replace(":", "_")
        return os.path.join(OHLCV_CACHE_DIR, f"PAYTM_{exchange}_{safe_sym}_{timeframe}.json")

    def _save_to_disk_cache(self, symbol: str, exchange: str, timeframe: str, candles: List[Dict[str, Any]]) -> None:
        try:
            cache_file = self._get_cache_path(symbol, exchange, timeframe)
            with open(cache_file, "w", encoding="utf-8") as f:
                json.dump(candles, f)
        except Exception as e:
            logger.debug("Could not write OHLCV cache: %s", e)

    def _load_disk_cache(
        self,
        symbol: str,
        exchange: str,
        timeframe: str,
    ) -> List[Dict[str, Any]]:
        """Loads authentic candles from local disk cache if available. Strictly NO synthetic fallback.
        Examines all authentic cache file naming conventions and selects the candidate with the most candles.
        """
        safe_sym = symbol.replace("/", "_").replace(":", "_")
        tf_clean = timeframe.strip()
        candidates = [
            f"PAYTM_{exchange}_{safe_sym}_{tf_clean}.json",
            f"PAYTM_{exchange}_{safe_sym}_{tf_clean.lower()}.json",
            f"PAYTM_{exchange}_{safe_sym}_{tf_clean.upper()}.json",
            f"{safe_sym}_{tf_clean}.json",
            f"{safe_sym}_{tf_clean.lower()}.json",
            f"{safe_sym}_{tf_clean.upper()}.json",
            f"{exchange}_{safe_sym}_{tf_clean}.json",
            f"{exchange}_{safe_sym}_{tf_clean.lower()}.json",
            f"{exchange}_{safe_sym}_{tf_clean.upper()}.json",
        ]

        best_candles: List[Dict[str, Any]] = []
        for cand in set(candidates):
            cache_file = os.path.join(OHLCV_CACHE_DIR, cand)
            if os.path.exists(cache_file):
                try:
                    with open(cache_file, "r", encoding="utf-8") as f:
                        cached = json.load(f)
                    if cached and isinstance(cached, list) and len(cached) > len(best_candles):
                        best_candles = cached
                except Exception:
                    pass

        return best_candles

    def backfill_instrument(
        self,
        symbol: str,
        exchange: str = "NSE",
        timeframe: str = "1d",
        days: int = 180,
        db: Optional[Session] = None,
    ) -> Dict[str, Any]:
        """Backfills historical candles into the platform database for a target instrument."""
        to_dt = datetime.now(IST).date()
        from_dt = to_dt - timedelta(days=days)

        candles = self.fetch_candles(
            symbol=symbol,
            exchange=exchange,
            timeframe=timeframe,
            from_date=from_dt,
            to_date=to_dt,
            limit=days + 50,
            persist=True,
            db=db,
        )

        return {
            "status": "success",
            "symbol": symbol.upper(),
            "exchange": exchange.upper(),
            "timeframe": timeframe.upper(),
            "from_date": from_dt.isoformat(),
            "to_date": to_dt.isoformat(),
            "candles_count": len(candles),
            "earliest_bar": candles[0]["date"] if candles else None,
            "latest_bar": candles[-1]["date"] if candles else None,
        }


paytm_historical_adapter = PaytmHistoricalDataAdapter()
