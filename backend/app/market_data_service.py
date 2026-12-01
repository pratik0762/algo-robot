"""Real Market Data Service for Algo Robot.
Provides genuine multi-timeframe OHLCV historical candle data and live quotes
for Indian Equities (NSE) with persistent local caching.
"""

from __future__ import annotations

import os
import json
import logging
from datetime import datetime, timezone, timedelta
from typing import Dict, List, Any, Optional

logger = logging.getLogger("market_data")

IST = timezone(timedelta(hours=5, minutes=30))

# Standard symbols universe
DEFAULT_UNIVERSE_SYMBOLS = [
    # Large Cap
    "RELIANCE", "TCS", "HDFCBANK", "BHARTIARTL", "ICICIBANK",
    "INFY", "SBIN", "ITC", "LT", "MARUTI", "TITAN", "SUNPHARMA",
    # Mid Cap
    "TRENT", "POLYCAB", "PERSISTENT", "COFORGE", "DIXON",
    "SUZLON", "FEDERALBNK", "AUROPHARMA", "BHEL", "ESCORTS",
    # Small Cap
    "CDSL", "KAYNES", "MAPMYINDIA", "HAPPSTMNDS", "TEJASNET",
    "LATENTVIEW", "CAMS", "CYIENT", "ANGELONE", "CLEAN"
]

# Standard canonical timeframe configurations
TIMEFRAME_CONFIG = {
    "1m": {"interval": "1m", "range": "1d", "label": "1 Minute"},
    "5m": {"interval": "5m", "range": "5d", "label": "5 Minutes"},
    "15m": {"interval": "15m", "range": "5d", "label": "15 Minutes"},
    "1H": {"interval": "60m", "range": "1mo", "label": "1 Hour"},
    "1D": {"interval": "1d", "range": "6mo", "label": "Daily"}
}

SYMBOL_MAP = {
    "TATAMOTORS": "TMPV.NS",
}

class MarketDataService:
    """Manages real OHLCV candle series and live quotes for algorithmic trading strategies."""

    def __init__(self) -> None:
        self.base_dir = os.path.dirname(__file__)
        self.cache_dir = os.path.join(self.base_dir, "data", "ohlcv_cache")
        self.quotes_cache_path = os.path.join(self.base_dir, "data", "live_quotes_cache.json")
        os.makedirs(self.cache_dir, exist_ok=True)
        self._memory_candle_cache: Dict[str, List[Dict[str, Any]]] = {}
        self._quotes_cache: Dict[str, Dict[str, Any]] = {}
        self._quotes_mtime: float = 0.0
        self._load_quotes_to_memory()
        self.preload_all_cached_candles()

    def preload_all_cached_candles(self) -> None:
        """Preload all cached OHLCV files into memory on startup for sub-millisecond parallel scanning."""
        if not os.path.exists(self.cache_dir):
            return
        try:
            for fname in os.listdir(self.cache_dir):
                if fname.endswith(".json"):
                    key = fname[:-5]  # e.g. RELIANCE_15m
                    if key not in self._memory_candle_cache:
                        filepath = os.path.join(self.cache_dir, fname)
                        try:
                            with open(filepath, "r", encoding="utf-8") as f:
                                candles = json.load(f)
                                if isinstance(candles, list):
                                    self._memory_candle_cache[key] = self._drop_placeholder_candles(candles)
                        except Exception:
                            pass
        except Exception as e:
            logger.debug("Failed preloading candle cache: %s", e)

    def _load_quotes_to_memory(self) -> None:
        """Loads quotes cache file into memory if modified on disk."""
        if os.path.exists(self.quotes_cache_path):
            try:
                mtime = os.path.getmtime(self.quotes_cache_path)
                if mtime > self._quotes_mtime:
                    with open(self.quotes_cache_path, "r", encoding="utf-8") as f:
                        self._quotes_cache = json.load(f)
                    self._quotes_mtime = mtime
            except Exception:
                pass

    def get_ticker_for_symbol(self, symbol: str) -> str:
        sym_clean = symbol.upper().replace(".NS", "").replace("-EQ", "")
        if sym_clean in SYMBOL_MAP:
            return SYMBOL_MAP[sym_clean]
        return f"{sym_clean}.NS"

    def _get_cache_filepath(self, symbol: str, timeframe: str) -> str:
        sym_clean = symbol.upper().replace(".NS", "").replace("-EQ", "")
        return os.path.join(self.cache_dir, f"{sym_clean}_{timeframe}.json")

    def load_cached_candles(self, symbol: str, timeframe: str) -> List[Dict[str, Any]]:
        """Load genuine candles from persistent disk cache."""
        cache_key = f"{symbol.upper()}_{timeframe}"
        if cache_key in self._memory_candle_cache:
            return self._memory_candle_cache[cache_key]

        sym_clean = symbol.upper().replace(".NS", "").replace("-EQ", "")
        tf = timeframe.strip()
        candidates = [
            f"{sym_clean}_{tf}.json",
            f"{sym_clean}_{tf.lower()}.json",
            f"{sym_clean}_{tf.upper()}.json",
            f"PAYTM_NSE_{sym_clean}_{tf}.json",
            f"PAYTM_NSE_{sym_clean}_{tf.lower()}.json",
            f"PAYTM_NSE_{sym_clean}_{tf.upper()}.json",
        ]

        best_candles: List[Dict[str, Any]] = []
        for cand in set(candidates):
            filepath = os.path.join(self.cache_dir, cand)
            if os.path.exists(filepath):
                try:
                    with open(filepath, "r", encoding="utf-8") as f:
                        candles = json.load(f)
                        if isinstance(candles, list) and len(candles) > len(best_candles):
                            best_candles = candles
                except Exception as e:
                    logger.debug("Failed reading candle cache for %s (%s): %s", filepath, tf, e)

        if best_candles:
            best_candles = self._drop_placeholder_candles(best_candles)
            self._memory_candle_cache[cache_key] = best_candles
            return best_candles
        return []

    @staticmethod
    def _drop_placeholder_candles(candles: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """Excludes quote-snapshot placeholders from the cache view (cache files are left untouched).

        A placeholder is a zero-volume, flat (O=H=L=C) bar whose timestamp is not aligned to a
        5-minute boundary, e.g. a live-LTP snapshot stamped 13:11:09. Real exchange candles always
        open on a timeframe boundary, so these are never genuine OHLCV bars.
        """
        def _is_placeholder(c: Dict[str, Any]) -> bool:
            try:
                if float(c.get("volume") or 0) != 0:
                    return False
                if not (c["open"] == c["high"] == c["low"] == c["close"]):
                    return False
                ts = c.get("timestamp_epoch") or c.get("timestamp")
                if not isinstance(ts, (int, float)):
                    return False
                ms = int(ts * 1000) if ts < 1e11 else int(ts)
                return ms % 300_000 != 0
            except (KeyError, TypeError, ValueError):
                return False

        return [c for c in candles if not _is_placeholder(c)]

    def save_cached_candles(self, symbol: str, timeframe: str, candles: List[Dict[str, Any]]) -> None:
        """Save authentic candle series to disk cache and memory cache."""
        if not candles:
            return
        cache_key = f"{symbol.upper()}_{timeframe}"
        self._memory_candle_cache[cache_key] = candles
        filepath = self._get_cache_filepath(symbol, timeframe)
        try:
            with open(filepath, "w", encoding="utf-8") as f:
                json.dump(candles, f, indent=2)
        except Exception as e:
            logger.debug("Failed writing candle cache for %s (%s): %s", symbol, timeframe, e)

    def fetch_live_candles(
        self,
        symbol: str,
        timeframe: str = "15m",
        timeout: float = 6.0
    ) -> List[Dict[str, Any]]:
        """Fetch authentic OHLCV candlestick series.
        Priority 1: Paytm Money Historical & Intraday Price Chart API.
        Priority 2: PostgreSQL / Local authentic candle store.
        Priority 3: Exchange snapshot chart feed fallback with explicit provenance.
        """
        clean_symbol = symbol.upper().replace(".NS", "").replace("-EQ", "")
        
        # 1. Primary Route: Paytm Money Historical Adapter
        try:
            from app.market_data.historical.paytm_historical_adapter import paytm_historical_adapter
            from app.market_data.paytm_auth import paytm_auth_service
            if paytm_auth_service.is_authenticated():
                candles = paytm_historical_adapter.fetch_candles(
                    symbol=clean_symbol,
                    exchange="NSE",
                    timeframe=timeframe,
                    persist=True
                )
                if candles:
                    self.save_cached_candles(clean_symbol, timeframe, candles)
                    return candles
        except Exception as ex_paytm:
            logger.debug("Paytm historical candle fetch skipped for %s (%s): %s", clean_symbol, timeframe, ex_paytm)

        # 2. Check local authentic cache
        cached = self.load_cached_candles(clean_symbol, timeframe)
        if cached:
            return cached

        # STRICT PROVENANCE: No third-party fallbacks allowed.
        # If Paytm Money data is not available, return empty list (DATA_UNAVAILABLE).
        logger.info("Market data for %s (%s) unavailable via Paytm Money. Returning empty list.", clean_symbol, timeframe)
        return []

    def get_candles(
        self,
        symbol: str,
        timeframe: str = "15m",
        limit: int = 50,
        force_live: bool = False
    ) -> List[Dict[str, Any]]:
        """Retrieve authentic OHLCV candle series. Always returns real historical prices."""
        sym_clean = symbol.upper().replace(".NS", "").replace("-EQ", "")
        candles: List[Dict[str, Any]] = []

        # Check normalized historical database first unless force_live is requested
        if not force_live:
            # 1. Fast path: check local disk cache first (0ms instantaneous lookup)
            cached_disk = self.load_cached_candles(sym_clean, timeframe)
            if cached_disk and len(cached_disk) >= 5:
                if limit and len(cached_disk) > limit:
                    return cached_disk[-limit:]
                return cached_disk

            # 2. Check Paytm historical adapter (Rule 1 primary provider)
            try:
                from app.market_data.historical.paytm_historical_adapter import paytm_historical_adapter
                paytm_candles = paytm_historical_adapter.fetch_candles(
                    symbol=sym_clean,
                    exchange="NSE",
                    timeframe=timeframe.lower(),
                    limit=limit or 500,
                    persist=False
                )
                if paytm_candles and len(paytm_candles) >= 5:
                    return [
                        {
                            "time": c.get("time", c.get("timestamp_iso", "")),
                            "timestamp": c.get("timestamp_epoch", 0),
                            "open": c["open"],
                            "high": c["high"],
                            "low": c["low"],
                            "close": c["close"],
                            "volume": c.get("volume", 0),
                        }
                        for c in paytm_candles
                    ]
            except Exception as e:
                logger.debug("Paytm historical adapter fallback: %s", e)

            try:
                from app.market_data.historical.data_manager import historical_data_manager
                db_res = historical_data_manager.get_candles(sym_clean, exchange="NSE", timeframe=timeframe, limit=limit or 500)
                if db_res.get("status") == "VALID" and db_res.get("candles"):
                    return [
                        {
                            "date": c.get("date", c["timestamp"][:10]),
                            "time": c.get("time", c["timestamp"][11:19] if len(c["timestamp"]) > 18 else "15:30:00"),
                            "timeframe": timeframe.upper(),
                            "datetime": c.get("datetime", f"{c.get('date', c['timestamp'][:10])} {c.get('time', '15:30:00')}"),
                            "timestamp": c.get("timestamp_epoch", int(datetime.fromisoformat(c["timestamp"].replace("Z", "+00:00")).timestamp() * 1000)),
                            "open": c["open"],
                            "high": c["high"],
                            "low": c["low"],
                            "close": c["close"],
                            "volume": c["volume"],
                        }
                        for c in db_res["candles"]
                    ]
            except Exception as e:
                logger.debug("Historical data manager query fallback: %s", e)

        if force_live:
            candles = self.fetch_live_candles(sym_clean, timeframe)
        else:
            candles = self.load_cached_candles(sym_clean, timeframe)
            if not candles:
                candles = self.fetch_live_candles(sym_clean, timeframe)

        if not candles:
            return []

        if limit and len(candles) > limit:
            return candles[-limit:]
        return candles

    def get_live_quote(self, symbol: str) -> Optional[Dict[str, Any]]:
        """Ultra-low latency in-memory live quote accessor (< 0.005ms).
        Directly checks live_quote_service (Paytm Money) first, then tick_engine.
        """
        sym_clean = symbol.upper().replace(".NS", "").replace("-EQ", "")
        try:
            from app.market_data.live_quote_service import live_quote_service
            lq = live_quote_service.get_quote(sym_clean)
            if lq:
                return lq
        except Exception:
            pass

        try:
            from app.tick_engine import tick_engine
            q = tick_engine.get_stock_quote(sym_clean)
            if q:
                return q
        except Exception:
            pass

        if not self._quotes_cache:
            self._load_quotes_to_memory()
        return self._quotes_cache.get(sym_clean)

# Global Singleton
market_data_service = MarketDataService()

