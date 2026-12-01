"""Tests for the Strategy Builder rule evaluator (fixtures are deterministic test series only)."""
import numpy as np
import pandas as pd
import pytest

from app.custom_rules import RuleError, evaluate_rows


def _candles(seed: int = 3, n: int = 120):
    rng = np.random.default_rng(seed)
    close = 500 + np.cumsum(rng.normal(0, 2, n))
    out, prev = [], close[0]
    for i, c in enumerate(close):
        out.append({
            "timestamp_epoch": 1_794_000_000_000 + i * 900_000,
            "open": float(prev), "high": float(max(prev, c) + 0.5), "low": float(min(prev, c) - 0.5),
            "close": float(c), "volume": 1000.0 + i,
        })
        prev = c
    return out


def _ema(x, n):
    return pd.Series(x).ewm(span=n, adjust=False).mean().values


def row(left, op, right, conj="AND"):
    return {"leftOperand": left, "operator": op, "rightOperand": right, "conjunction": conj}


def test_cross_and_comparison_match_independent_calc():
    candles = _candles()
    hits = 0
    for i in range(30, len(candles) + 1):
        w = candles[:i]
        cl = np.array([c["close"] for c in w])
        f, s = _ema(cl, 9), _ema(cl, 21)
        expected = bool(f[-2] <= s[-2] and f[-1] > s[-1] and cl[-1] > 0)
        got = evaluate_rows(w, [row("EMA 9", "crosses_above", "EMA 21"), row("Close Price", ">", "0")])
        assert got == expected
        hits += got
    assert hits > 0


def test_or_conjunction_and_numbers():
    w = _candles()
    always = row("Close Price", ">", "0")
    never = row("Close Price", "<", "0")
    assert evaluate_rows(w, [dict(never, conjunction="OR"), always]) is True
    assert evaluate_rows(w, [dict(never, conjunction="AND"), always]) is False


def test_unknown_operand_raises_and_short_history_is_false():
    with pytest.raises(RuleError):
        evaluate_rows(_candles(), [row("Magic Indicator", ">", "1")])
    assert evaluate_rows(_candles(n=20), [row("Close Price", ">", "0")]) is False
    assert evaluate_rows(_candles(), []) is False


def test_validate_rows_flags_unknown_operand_and_operator():
    from app.custom_rules import validate_rows

    assert validate_rows([row("EMA 9", "crosses_above", "EMA 21"), row("RSI 14", "<", "30")], "BUY") == []
    errs = validate_rows([row("Magic", ">", "1"), row("EMA 9", "~", "EMA 21")], "BUY")
    assert any("Magic" in e for e in errs) and any("operator" in e for e in errs)
