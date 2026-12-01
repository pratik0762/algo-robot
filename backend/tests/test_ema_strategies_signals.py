"""Regression tests for EMA strategy signals (ema_cross spec v1.3.0 and ema_9_21_pullback).

Series below are deterministic test fixtures used only to exercise strategy logic;
they are never shown to users or used as market data.
"""
import numpy as np
import pandas as pd

from app.strategy_engine import strategy_engine

BASE_TS = 1_794_000_000_000  # ms
COMP = {"symbol": "TEST", "name": "Test Co", "sector": "X", "cap": "LARGE_CAP", "mcap_cr": 1}


def _series(seed: int, n: int, step_ms: int):
    rng = np.random.default_rng(seed)
    close = 1000 + np.cumsum(rng.normal(0, 3, n))
    out = []
    prev = close[0]
    for i, c in enumerate(close):
        o = prev
        out.append({
            "timestamp_epoch": BASE_TS + i * step_ms,
            "open": round(float(o), 2),
            "high": round(float(max(o, c) + abs(rng.normal(0, 1))), 2),
            "low": round(float(min(o, c) - abs(rng.normal(0, 1))), 2),
            "close": round(float(c), 2),
            "volume": 1000.0,
        })
        prev = c
    return out


def _ema(x, n):
    return pd.Series(x).ewm(span=n, adjust=False).mean().values


def test_no_signal_without_higher_timeframe_data():
    candles = _series(1, 80, 900_000)
    for i in range(30, len(candles) + 1):
        for sid in ("ema_cross", "ema_9_21_pullback"):
            assert strategy_engine.evaluate_strategy(sid, "TEST", COMP, candles[:i], "15m", None, None) is None


def test_ema_cross_matches_independent_spec_implementation():
    c15 = _series(7, 120, 900_000)
    h1 = _series(8, 60, 3_600_000)
    hits = 0
    for i in range(30, len(c15) + 1):
        w = c15[:i]
        cl = np.array([x["close"] for x in w]); op = np.array([x["open"] for x in w])
        f, s = _ema(cl, 9), _ema(cl, 21)
        hc = np.array([x["close"] for x in h1]); hl = _ema(hc, 21)[-1]
        up = (f[-2] <= s[-2] and f[-1] > s[-1]) or (f[-1] > s[-1] and cl[-1] > f[-1] and cl[-2] <= f[-2])
        dn = (f[-2] >= s[-2] and f[-1] < s[-1]) or (f[-1] < s[-1] and cl[-1] < f[-1] and cl[-2] >= f[-2])
        expected = "BUY" if (up and cl[-1] > op[-1] and hc[-1] >= hl) else ("SELL" if (dn and cl[-1] < op[-1] and hc[-1] <= hl) else None)
        sig = strategy_engine.evaluate_strategy("ema_cross", "TEST", COMP, w, "15m", None, h1)
        assert (sig["type"] if sig else None) == expected
        hits += 1 if sig else 0
    assert hits > 0


def test_signal_timestamp_comes_from_candle_and_id_is_stable():
    c15 = _series(7, 120, 900_000)
    h1 = _series(8, 60, 3_600_000)
    for i in range(30, len(c15) + 1):
        sig = strategy_engine.evaluate_strategy("ema_cross", "TEST", COMP, c15[:i], "15m", None, h1)
        if sig:
            assert sig["timestamp_ms"] == c15[i - 1]["timestamp_epoch"]
            again = strategy_engine.evaluate_strategy("ema_cross", "TEST", COMP, c15[:i], "15m", None, h1)
            assert again["id"] == sig["id"]
            return
    raise AssertionError("fixture produced no signal")
