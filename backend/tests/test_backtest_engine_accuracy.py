"""Backtest engine accuracy tests. Candles are deterministic TEST FIXTURES (never shown/used outside tests)."""
import pytest

from app import backtesting_engine as bt
from app.backtesting_engine import BacktestingEngine, TransactionCostModel, _prepare_candles

BASE_TS = 1_794_000_000_000 - (1_794_000_000_000 % 86_400_000) + 3_600_000 * 0  # day boundary (UTC)
# 09:15 IST on a weekday: use a fixed known Monday 2026-11-09 09:15 IST = 1794195900000
T0 = 1_794_195_900_000
STEP = 900_000


def mk(i, o, h, l, c, v=1000):
    ts = T0 + i * STEP
    from datetime import datetime
    t = datetime.fromtimestamp(ts / 1000, bt.IST).strftime("%Y-%m-%d %H:%M")
    return {"time": t, "timestamp": ts, "open": o, "high": h, "low": l, "close": c, "volume": v}


class FakeData:
    def __init__(self, series):
        self.series = series

    def get_candles(self, sym, timeframe="15m", limit=0, **kw):
        return list(self.series.get((sym, timeframe), []))


class StubStrategy:
    """Emits one BUY signal on the bar whose index == fire_at, recording how much history it was given."""

    def __init__(self, fire_at, side="BUY", sl=95.0, t1=110.0, t2=120.0):
        self.fire_at, self.side, self.sl, self.t1, self.t2 = fire_at, side, sl, t1, t2
        self.seen_lengths = []

    def evaluate_strategy(self, strategy_id, symbol, company_info, candles, timeframe, higher_tf_candles=None, **kw):
        self.seen_lengths.append(len(candles))
        if len(candles) - 1 == self.fire_at:
            return {"type": self.side, "entry_price": candles[-1]["close"], "stop_loss": self.sl,
                    "target_1": self.t1, "target_2": self.t2}
        return None


def flat_bars(n, price=100.0):
    return [mk(i, price, price + 0.5, price - 0.5, price) for i in range(n)]


def run(series, stub, monkeypatch, **kw):
    monkeypatch.setattr(bt, "strategy_engine", stub)
    eng = BacktestingEngine(market_data=FakeData(series))
    return eng.run_backtest("ema_cross", ["AAA"], "15m", slippage_pct=0.0, **kw)


def test_entry_fills_at_next_bar_open_not_signal_close(monkeypatch):
    bars = flat_bars(30)
    bars[21] = mk(21, 101.0, 106.0, 100.5, 105.0)       # next-bar open = 101
    bars[22] = mk(22, 105, 125, 104, 124)                # hits T2 (120)
    res = run({("AAA", "15m"): bars}, StubStrategy(fire_at=20), monkeypatch)
    t = res["trades"][0]
    assert t["entry_price"] == 101.0 and t["entry_time"] == bars[21]["time"] and t["signal_time"] == bars[20]["time"]
    assert t["outcome"] == "TARGET_2_HIT"


def test_stop_wins_when_stop_and_target_in_same_bar(monkeypatch):
    bars = flat_bars(30)
    bars[21] = mk(21, 100, 121, 94, 100)                 # touches both SL(95) and T2(120)
    res = run({("AAA", "15m"): bars}, StubStrategy(fire_at=20), monkeypatch)
    assert res["trades"][0]["outcome"] == "STOP_LOSS_HIT"
    assert res["trades"][0]["exit_price"] == 95.0


def test_gap_through_stop_fills_at_open_and_target_gap_fills_at_open(monkeypatch):
    bars = flat_bars(30)
    bars[21] = mk(21, 100, 100.4, 99.6, 100)
    bars[22] = mk(22, 90.0, 91, 89, 90)                  # gaps below stop 95 -> fill at open 90
    res = run({("AAA", "15m"): bars}, StubStrategy(fire_at=20), monkeypatch)
    assert res["trades"][0]["exit_price"] == 90.0
    bars2 = flat_bars(30)
    bars2[21] = mk(21, 100, 100.4, 99.6, 100)
    bars2[22] = mk(22, 125.0, 126, 124, 125)             # gaps above T2 120 -> limit fills at open 125
    res2 = run({("AAA", "15m"): bars2}, StubStrategy(fire_at=20), monkeypatch)
    assert res2["trades"][0]["exit_price"] == 125.0 and res2["trades"][0]["outcome"] == "TARGET_2_HIT"


def test_signal_skipped_when_next_open_already_beyond_levels(monkeypatch):
    bars = flat_bars(30)
    bars[21] = mk(21, 94.0, 96, 93, 95)                  # opens below the stop
    res = run({("AAA", "15m"): bars}, StubStrategy(fire_at=20), monkeypatch)
    assert res["trades"] == [] and res["metrics"]["skipped_gap_signals"] == 1


def test_no_lookahead_strategy_only_sees_closed_history(monkeypatch):
    stub = StubStrategy(fire_at=999)
    run({("AAA", "15m"): flat_bars(30)}, stub, monkeypatch)
    # the strategy is called with a growing prefix 1..n-1 only; it is never handed the whole future
    assert stub.seen_lengths == sorted(stub.seen_lengths)
    assert max(stub.seen_lengths) == 24  # 25 in-session bars: the final bar never opens a trade


def test_pnl_charges_and_metrics_are_consistent(monkeypatch):
    bars = flat_bars(30)
    bars[21] = mk(21, 100, 100.4, 99.6, 100)
    bars[22] = mk(22, 100, 111, 99.5, 110)               # T1 (110)
    res = run({("AAA", "15m"): bars}, StubStrategy(fire_at=20), monkeypatch)
    t = res["trades"][0]
    qty = t["quantity"]
    assert qty == int(500000 * 0.015 / 5.0)              # risk 1.5% of capital / (entry-SL = 5)
    gross = (110.0 - 100.0) * qty
    ch = (TransactionCostModel.calculate_costs("EQUITY", "BUY", 100.0, qty)["total_charges"]
          + TransactionCostModel.calculate_costs("EQUITY", "SELL", 110.0, qty)["total_charges"])
    assert t["gross_pnl"] == pytest.approx(gross, abs=0.01)
    assert t["net_pnl"] == pytest.approx(gross - ch, abs=0.02)
    assert t["r_multiple"] == pytest.approx(t["net_pnl"] / (5.0 * qty), abs=0.01)
    m = res["metrics"]
    assert res["final_capital"] == pytest.approx(500000 + t["net_pnl"], abs=0.01)
    assert m["winning_trades"] == 1 and m["profit_factor"] == 99.0 and m["win_rate_pct"] == 100.0
    assert m["total_charges"] == pytest.approx(ch, abs=0.02)


def test_short_trade_pnl_direction(monkeypatch):
    bars = flat_bars(30)
    bars[21] = mk(21, 100, 100.4, 99.6, 100)
    bars[22] = mk(22, 100, 100.5, 89, 90)                # SELL: T1 = 90
    stub = StubStrategy(fire_at=20, side="SELL", sl=105.0, t1=90.0, t2=80.0)
    res = run({("AAA", "15m"): bars}, stub, monkeypatch)
    t = res["trades"][0]
    assert t["outcome"] == "TARGET_1_HIT" and t["gross_pnl"] == pytest.approx(10.0 * t["quantity"], abs=0.01)


def test_series_end_close_and_equity_curve_chronology(monkeypatch):
    bars = flat_bars(30)
    res = run({("AAA", "15m"): bars}, StubStrategy(fire_at=22), monkeypatch)
    assert res["trades"][0]["outcome"] == "CLOSED_AT_SERIES_END"
    ts = [p["timestamp"] for p in res["equity_curve"]]
    assert ts == sorted(ts) and ts[0] == bars[0]["timestamp"]   # no fabricated "now - 30 days" start


def test_multi_symbol_shared_capital_runs_chronologically(monkeypatch):
    a = flat_bars(30); b = flat_bars(30)
    a[21] = mk(21, 100, 111, 99.6, 110)
    b[21] = mk(21, 100, 111, 99.6, 110)
    monkeypatch.setattr(bt, "strategy_engine", StubStrategy(fire_at=20))
    eng = BacktestingEngine(market_data=FakeData({("AAA", "15m"): a, ("BBB", "15m"): b}))
    res = eng.run_backtest("ema_cross", ["AAA", "BBB"], "15m", slippage_pct=0.0)
    times = [t["exit_time"] for t in res["trades"]]
    assert times == sorted(times) and len(res["trades"]) == 2
    assert res["trades"][1]["capital_after_trade"] == pytest.approx(500000 + sum(t["net_pnl"] for t in res["trades"]), abs=0.02)


def test_prepare_candles_drops_placeholders_without_inventing_bars():
    good = mk(0, 100, 101, 99, 100)
    flat = mk(1, 100, 100, 100, 100, v=0)
    dup = dict(good)
    after_close = {"time": "x", "timestamp": T0 + 24 * STEP, "open": 1, "high": 2, "low": 1, "close": 1.5, "volume": 5}  # 15:15+ ok? -> check session
    out, dropped = _prepare_candles([good, flat, dup], "15m")
    assert [c["timestamp"] for c in out] == [good["timestamp"]]
    assert dropped["flat_zero_volume"] == 1 and dropped["duplicate"] == 1


def test_date_filter_uses_candle_date_not_time_of_day(monkeypatch):
    bars = flat_bars(30)
    stub = StubStrategy(fire_at=999)
    res = run({("AAA", "15m"): bars}, stub, monkeypatch, start_date="2099-01-01")
    assert res["data_provenance"]["symbols_unsupported_or_empty"] == ["AAA"]
