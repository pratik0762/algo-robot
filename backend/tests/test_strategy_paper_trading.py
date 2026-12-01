import time

import pytest

from app import paper_trading_engine as pte
from app import strategy_paper_trader as spt


@pytest.fixture()
def env(tmp_path, monkeypatch):
    monkeypatch.setattr(pte, "PORTFOLIO_FILE", str(tmp_path / "portfolio.json"))
    monkeypatch.setattr(spt, "_FILE", str(tmp_path / "settings.json"))
    engine = pte.PaperTradingEngine()
    monkeypatch.setattr(pte, "paper_trading_engine", engine)
    prices = {"ABC": 100.0}
    monkeypatch.setattr(engine, "_get_verified_price", lambda s: prices.get(s.upper(), 0.0))
    return engine, prices


def _sig(**kw):
    base = {
        "id": "SIG-ABC-s1-1", "symbol": "ABC", "type": "BUY", "strategy_id": "s1", "strategy_name": "S1",
        "status": "ACTIVE", "instrument_type": "EQUITY", "position_size_shares": 10,
        "stop_loss": 98.0, "target_1": 104.0, "timestamp_ms": int(time.time() * 1000),
    }
    base.update(kw)
    return base


def test_order_rejected_without_verified_price(env):
    engine, prices = env
    prices.clear()
    with pytest.raises(ValueError):
        engine.place_order("ABC", "BUY", 1)


def test_disabled_strategy_does_not_trade(env):
    assert spt.process_signals([_sig()]) == []


def test_enabled_strategy_trades_once_and_exits_on_target(env):
    engine, prices = env
    spt.set_enabled("s1", True)
    assert len(spt.process_signals([_sig()])) == 1
    assert spt.process_signals([_sig()]) == []  # dedupe by signal id
    assert len(engine.get_portfolio()["open_positions"]) == 1
    prices["ABC"] = 104.5
    closed = engine.check_exits()
    assert len(closed) == 1 and closed[0]["exit_reason"] == "TARGET_HIT"
    assert engine.get_portfolio()["open_positions"] == []


def test_stop_loss_exit_and_ineligible_signals_skipped(env):
    engine, prices = env
    spt.set_enabled("s1", True)
    for bad in (_sig(id="x1", status="EXPIRED"), _sig(id="x2", status="PENDING_TRIGGER"),
                _sig(id="x3", timestamp_ms=1), _sig(id="x4", instrument_type="OPTIONS")):
        assert spt.process_signals([bad]) == []
    spt.process_signals([_sig(id="ok1")])
    prices["ABC"] = 97.5
    closed = engine.check_exits()
    assert closed and closed[0]["exit_reason"] == "STOP_LOSS_HIT"
