"""Strategy paper trading: automatically opens virtual positions from a strategy's genuine signals.

Opt-in per strategy. A signal opens a paper trade only when ALL hold:
  * the strategy has paper trading enabled,
  * the signal is ACTIVE (triggered, not pending / expired / closed) and derived from a candle < 24h old,
  * it has not already been traded (dedupe by signal id),
  * a verified LIVE Paytm price exists (enforced by the paper engine).
Exits are handled by PaperTradingEngine.check_exits() on stop-loss / target at verified live prices.
"""
from __future__ import annotations

import json
import logging
import os
import threading
from datetime import datetime, timezone, timedelta
from typing import Any, Dict, List

logger = logging.getLogger("algo_robot.strategy_paper_trader")
IST = timezone(timedelta(hours=5, minutes=30))
_FILE = os.path.join(os.path.dirname(__file__), "data", "paper_strategy_settings.json")
_LOCK = threading.Lock()


def _load() -> Dict[str, Any]:
    try:
        with open(_FILE, "r", encoding="utf-8") as f:
            data = json.load(f)
            if isinstance(data, dict):
                data.setdefault("strategies", {})
                data.setdefault("traded_signal_ids", [])
                return data
    except Exception:
        pass
    return {"strategies": {}, "traded_signal_ids": []}


def _save(data: Dict[str, Any]) -> None:
    os.makedirs(os.path.dirname(_FILE), exist_ok=True)
    data["traded_signal_ids"] = data["traded_signal_ids"][-2000:]
    with open(_FILE, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2)


def get_settings() -> Dict[str, bool]:
    with _LOCK:
        return {sid: bool(v.get("enabled")) for sid, v in _load()["strategies"].items()}


def set_enabled(strategy_id: str, enabled: bool) -> Dict[str, Any]:
    with _LOCK:
        data = _load()
        data["strategies"][strategy_id] = {
            "enabled": bool(enabled),
            "updated_at": datetime.now(IST).strftime("%d-%b-%Y %I:%M:%S %p IST"),
        }
        _save(data)
    return {"strategy_id": strategy_id, "paper_trading_enabled": bool(enabled)}


def process_signals(signals: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Opens paper positions for new, eligible signals. Returns the opened position records."""
    from app.paper_trading_engine import paper_trading_engine

    opened: List[Dict[str, Any]] = []
    now_ms = datetime.now(IST).timestamp() * 1000
    with _LOCK:
        data = _load()
        enabled = {sid for sid, v in data["strategies"].items() if v.get("enabled")}
        if not enabled:
            return opened
        traded = set(data["traded_signal_ids"])
        for sig in signals:
            sid = sig.get("id")
            if (
                sig.get("strategy_id") not in enabled
                or not sid
                or sid in traded
                or sig.get("status") != "ACTIVE"
                or sig.get("instrument_type", "EQUITY") != "EQUITY"
                or (now_ms - (sig.get("timestamp_ms") or 0)) > 86400 * 1000
            ):
                continue
            qty = int(sig.get("position_size_shares") or 0)
            if qty <= 0:
                continue
            try:
                res = paper_trading_engine.place_order(
                    symbol=sig["symbol"],
                    side=sig["type"],
                    quantity=qty,
                    stop_loss=sig.get("stop_loss"),
                    target=sig.get("target_1"),
                    strategy_name=f"PAPER: {sig.get('strategy_name', sig.get('strategy_id'))}",
                )
                traded.add(sid)
                opened.append(res["position"])
                logger.info("Paper trade opened from signal %s: %s %s x%s", sid, sig["type"], sig["symbol"], qty)
            except ValueError as exc:
                # No verified price / insufficient virtual cash: leave untraded so a later cycle can retry
                logger.info("Paper trade skipped for %s: %s", sid, exc)
        data["traded_signal_ids"] = list(traded)
        _save(data)
    return opened
