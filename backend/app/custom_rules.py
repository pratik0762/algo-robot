"""Rule evaluator for strategies designed in the Strategy Builder.

Each side (buy / sell) is a list of rows:
    {"leftOperand": "EMA 9", "operator": "crosses_above", "rightOperand": "EMA 21", "conjunction": "AND"}
Operands: Close Price / Open / High / Low / Volume, EMA n, SMA n, RSI [n], ATR [n], VWAP (session),
MACD, MACD Signal, MACD Histogram, Supertrend, Bollinger Upper / Middle / Lower, Volume SMA n, or a number.
Operators: >, <, >=, <=, ==, crosses_above, crosses_below.
Rows are combined left to right; AND binds tighter than OR. Evaluation uses CLOSED candles only:
index -1 is the last closed bar and -2 the bar before it. Unknown operands raise RuleError (no signal is
produced and nothing is guessed).
"""
from __future__ import annotations

import re
from datetime import datetime, timezone, timedelta
from typing import Any, Dict, List

import numpy as np

from app.indicators import (
    compute_atr,
    compute_bollinger_bands,
    compute_ema,
    compute_macd,
    compute_rsi,
    compute_sma,
    compute_supertrend,
)

IST = timezone(timedelta(hours=5, minutes=30))
OPERATORS = (">", "<", ">=", "<=", "==", "crosses_above", "crosses_below")


class RuleError(ValueError):
    """Raised when a rule references an unsupported operand or operator."""


def _session_vwap(candles: List[Dict[str, Any]], h, l, c, v) -> np.ndarray:
    tp = (h + l + c) / 3.0
    out = np.full(len(c), np.nan)
    day = None
    cum_pv = cum_v = 0.0
    for i, cd in enumerate(candles):
        ts = cd.get("timestamp_epoch") or cd.get("timestamp")
        d = None
        if isinstance(ts, (int, float)):
            d = datetime.fromtimestamp((ts / 1000.0) if ts >= 1e11 else ts, tz=IST).date()
        if d != day:
            day, cum_pv, cum_v = d, 0.0, 0.0
        cum_pv += tp[i] * v[i]
        cum_v += v[i]
        out[i] = cum_pv / cum_v if cum_v > 0 else np.nan
    return out


class _Series:
    def __init__(self, candles: List[Dict[str, Any]]):
        self.candles = candles
        self.o = np.array([float(x["open"]) for x in candles], dtype=np.float64)
        self.h = np.array([float(x["high"]) for x in candles], dtype=np.float64)
        self.l = np.array([float(x["low"]) for x in candles], dtype=np.float64)
        self.c = np.array([float(x["close"]) for x in candles], dtype=np.float64)
        self.v = np.array([float(x.get("volume", 0) or 0) for x in candles], dtype=np.float64)
        self._cache: Dict[str, np.ndarray] = {}

    def resolve(self, operand: str) -> np.ndarray:
        raw = str(operand).strip()
        key = re.sub(r"\s+", " ", raw).lower()
        if key in self._cache:
            return self._cache[key]
        arr = self._compute(key, raw)
        self._cache[key] = arr
        return arr

    def _compute(self, key: str, raw: str) -> np.ndarray:
        n = len(self.c)
        try:
            return np.full(n, float(key))
        except ValueError:
            pass
        simple = {
            "close price": self.c, "close": self.c, "open": self.o, "open price": self.o,
            "high": self.h, "high price": self.h, "low": self.l, "low price": self.l, "volume": self.v,
        }
        if key in simple:
            return simple[key]
        m = re.match(r"^(volume sma|ema|sma|rsi|atr)\s*\(?\s*(\d+)?\s*\)?", key)
        if m:
            name = m.group(1)
            period = int(m.group(2) or (14 if name in ("rsi", "atr") else 20))
            if period < 1 or period >= n:
                raise RuleError(f"Not enough candles for {raw}")
            if name == "ema":
                return compute_ema(self.c, period)
            if name == "sma":
                return compute_sma(self.c, period)
            if name == "rsi":
                return compute_rsi(self.c, period)
            if name == "atr":
                return compute_atr(self.h, self.l, self.c, period)
            return compute_sma(self.v, period)
        if key.startswith("vwap"):
            return _session_vwap(self.candles, self.h, self.l, self.c, self.v)
        if key.startswith("macd"):
            macd, sig, hist = compute_macd(self.c, 12, 26, 9)
            return sig if "signal" in key else (hist if "hist" in key else macd)
        if key.startswith("supertrend"):
            return compute_supertrend(self.h, self.l, self.c, 10, 3.0)[0]
        if key.startswith("bollinger") or key.startswith("bb"):
            up, mid, lo, _ = compute_bollinger_bands(self.c, 20, 2.0)
            return up if "upper" in key else (lo if "lower" in key else mid)
        raise RuleError(f"Unsupported operand: {raw}")


def _row_true(s: _Series, row: Dict[str, Any]) -> bool:
    op = row.get("operator")
    if op not in OPERATORS:
        raise RuleError(f"Unsupported operator: {op}")
    left, right = s.resolve(row.get("leftOperand", "")), s.resolve(row.get("rightOperand", ""))
    if len(left) < 3 or np.isnan(left[-1]) or np.isnan(right[-1]):
        return False
    if op in ("crosses_above", "crosses_below"):
        if np.isnan(left[-2]) or np.isnan(right[-2]):
            return False
        if op == "crosses_above":
            return bool(left[-2] <= right[-2] and left[-1] > right[-1])
        return bool(left[-2] >= right[-2] and left[-1] < right[-1])
    a, b = left[-1], right[-1]
    return bool({">": a > b, "<": a < b, ">=": a >= b, "<=": a <= b, "==": abs(a - b) < 1e-9}[op])


def validate_rows(rows: List[Dict[str, Any]], label: str = "") -> List[str]:
    """Structural validation of builder rows. Returns human-readable errors (empty when valid).

    Operand resolution is checked on a flat placeholder series that is used ONLY to test that the
    operand names are understood; it is never shown or traded.
    """
    errors: List[str] = []
    placeholder = [
        {"timestamp_epoch": 1_700_000_000_000 + i * 900_000, "open": 100.0, "high": 101.0, "low": 99.0,
         "close": 100.0, "volume": 1000.0}
        for i in range(60)
    ]
    s = _Series(placeholder)
    for idx, row in enumerate(rows, start=1):
        where = f"{label} condition {idx}".strip()
        if row.get("operator") not in OPERATORS:
            errors.append(f"{where}: unsupported operator '{row.get('operator')}'.")
        for side in ("leftOperand", "rightOperand"):
            try:
                s.resolve(row.get(side, ""))
            except RuleError:
                errors.append(f"{where}: unsupported operand '{row.get(side, '')}'.")
    return errors


def evaluate_rows(candles: List[Dict[str, Any]], rows: List[Dict[str, Any]]) -> bool:
    """True when the row set is satisfied on the last closed candle. Empty rows are never satisfied."""
    if not rows or len(candles) < 30:
        return False
    s = _Series(candles)
    groups: List[bool] = []
    current = _row_true(s, rows[0])
    for prev, row in zip(rows, rows[1:]):
        val = _row_true(s, row)
        if str(prev.get("conjunction", "AND")).upper() == "OR":
            groups.append(current)
            current = val
        else:
            current = current and val
    groups.append(current)
    return any(groups)
