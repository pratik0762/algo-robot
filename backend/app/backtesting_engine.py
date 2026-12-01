"""High-Performance Backtesting Engine for Algo Robot.
Simulates quantitative trading strategies on historical OHLCV candle series with:
1. Strict Chronological Bar-by-Bar Walkforward (Zero Lookahead Bias)
2. Realistic Order Execution (Market/Limit, Slippage, Stop Loss, Target 1 & 2)
3. Full Indian Statutory Charges & Brokerage (STT, Exchange Turnover, GST, SEBI, Stamp Duty)
4. Multi-Asset Class Support:
   - Cash Equities (Share sizing, Intraday STT)
   - Index & Stock Futures (Lot sizes, Basis adjustment, MTM risk)
   - Index & Stock Options (CE/PE contract pricing, Delta/Theta Greeks tracking)
5. Comprehensive Performance Analytics (Win Rate, Profit Factor, Max Drawdown, Sharpe, Sortino, Equity Curve)
6. Strategy Logic Consistency with Live Engine (Phase 7 Rule).
"""

from __future__ import annotations

import math
import logging
from datetime import datetime, timezone, timedelta
from typing import Dict, List, Any, Optional, Tuple

from app.strategy_engine import strategy_engine
from app.market_data_service import MarketDataService
from app.instrument_adapters import (
    NSE_FO_LOT_SIZES,
    adapt_futures_contract,
    adapt_options_contract,
    validate_instrument_for_strategy
)
from app.custom_strategies_manager import get_custom_strategy

logger = logging.getLogger("backtesting_engine")
IST = timezone(timedelta(hours=5, minutes=30))


_HTF_MAP = {"15m": "1H", "1H": "1D"}
_TF_MS = {"5m": 300_000, "15m": 900_000, "1H": 3_600_000, "1D": 86_400_000}


def _norm_tf(tf: str) -> str:
    return {"5m": "5m", "15m": "15m", "1h": "1H", "1d": "1D"}.get(str(tf).lower(), str(tf))


def _candle_ts_ms(c: Dict[str, Any]) -> int:
    """Candle open time in epoch milliseconds (epoch ms/s or ISO string); 0 if unknown."""
    v = c.get("timestamp_epoch") or c.get("timestamp")
    try:
        if isinstance(v, (int, float)):
            return int(v * 1000 if v < 1e11 else v)
        if v:
            return int(datetime.fromisoformat(str(v).replace("Z", "+00:00")).timestamp() * 1000)
    except (ValueError, TypeError):
        pass
    return 0


def _closed_htf(htf_ends: List[Tuple[int, Dict[str, Any]]], bar_end_ms: int) -> List[Dict[str, Any]]:
    """HTF candles that had fully closed by the end of the current bar (no look-ahead)."""
    return [h for end, h in htf_ends if end <= bar_end_ms][-60:]


class TransactionCostModel:
    """Calculates realistic Indian exchange brokerage and statutory taxes (NSE)."""

    @staticmethod
    def calculate_costs(
        instrument_type: str,
        side: str,  # 'BUY' or 'SELL'
        price: float,
        qty: int,
        brokerage_per_order: float = 20.0
    ) -> Dict[str, float]:
        turnover = price * qty
        inst = instrument_type.upper()

        # 1. Brokerage: flat ₹20 or 0.03% whichever is lower
        brokerage = min(brokerage_per_order, turnover * 0.0003)

        # 2. Securities Transaction Tax (STT) & Exchange fees
        if inst == "EQUITY":
            stt = (turnover * 0.00025) if side == "SELL" else 0.0  # 0.025% on sell
            turnover_charges = turnover * 0.0000325  # NSE: 0.00325%
            stamp_duty = (turnover * 0.00003) if side == "BUY" else 0.0  # 0.003% on buy
        elif inst == "FUTURES":
            stt = (turnover * 0.0002) if side == "SELL" else 0.0   # 0.02% on sell
            turnover_charges = turnover * 0.000019  # NSE: 0.0019%
            stamp_duty = (turnover * 0.00002) if side == "BUY" else 0.0  # 0.002% on buy
        else:  # OPTIONS
            stt = (turnover * 0.001) if side == "SELL" else 0.0    # 0.1% on sell premium
            turnover_charges = turnover * 0.0005  # NSE: 0.05% on premium
            stamp_duty = (turnover * 0.00003) if side == "BUY" else 0.0

        # 3. GST: 18% on (Brokerage + Exchange Turnover charges)
        gst = (brokerage + turnover_charges) * 0.18

        # 4. SEBI Charges: ₹10 per crore (0.0001%)
        sebi = turnover * 0.000001

        total_charges = round(brokerage + stt + turnover_charges + gst + sebi + stamp_duty, 2)
        return {
            "turnover": round(turnover, 2),
            "brokerage": round(brokerage, 2),
            "stt": round(stt, 2),
            "exchange_charges": round(turnover_charges, 2),
            "gst": round(gst, 2),
            "sebi": round(sebi, 2),
            "stamp_duty": round(stamp_duty, 2),
            "total_charges": total_charges
        }




def _prepare_candles(raw: List[Dict[str, Any]], timeframe: str) -> Tuple[List[Dict[str, Any]], Dict[str, int]]:
    """Clean a cached Paytm candle series for simulation. Never fabricates or interpolates bars.

    Drops (and counts): invalid timestamps, duplicates, flat zero-volume placeholder bars and intraday bars
    outside the 09:15-15:30 IST regular session. Returns candles sorted by time.
    """
    dropped = {"bad_timestamp": 0, "duplicate": 0, "flat_zero_volume": 0, "outside_session": 0}
    intraday = _norm_tf(timeframe) != "1D"
    seen = set()
    out: List[Dict[str, Any]] = []
    for c in raw:
        ts = c.get("timestamp")
        if not isinstance(ts, (int, float)) or ts <= 0:
            ts = _candle_ts_ms(c)
        if not ts:
            dropped["bad_timestamp"] += 1
            continue
        ts = int(ts * 1000 if ts < 1e11 else ts)
        if ts in seen:
            dropped["duplicate"] += 1
            continue
        try:
            o, h, l, cl = float(c["open"]), float(c["high"]), float(c["low"]), float(c["close"])
        except (KeyError, TypeError, ValueError):
            dropped["bad_timestamp"] += 1
            continue
        if float(c.get("volume") or 0) == 0 and o == h == l == cl:
            dropped["flat_zero_volume"] += 1
            continue
        if intraday:
            dt = datetime.fromtimestamp(ts / 1000.0, IST)
            minute = dt.hour * 60 + dt.minute
            if not (9 * 60 + 15 <= minute < 15 * 60 + 30) or dt.weekday() >= 5:
                dropped["outside_session"] += 1
                continue
        seen.add(ts)
        nc = dict(c)
        nc["timestamp"] = ts
        nc["open"], nc["high"], nc["low"], nc["close"] = o, h, l, cl
        if not nc.get("time"):
            nc["time"] = datetime.fromtimestamp(ts / 1000.0, IST).strftime("%Y-%m-%d %H:%M")
        out.append(nc)
    out.sort(key=lambda x: x["timestamp"])
    return out, dropped


class BacktestingEngine:
    """Simulates trading strategies across historical candles with realistic market mechanics.

    Execution model (disclosed assumptions):
      * Signals are evaluated on CLOSED candles only (candle i), with only candles 0..i and closed HTF candles.
      * Entry is a market order filled at the OPEN of the next candle (i+1) plus slippage. Stop-loss / targets
        are exactly the levels produced by the strategy. If that open is already beyond the stop or the first
        target the signal is skipped (counted in `skipped_gap_signals`).
      * If stop-loss and a target are touched in the same candle the STOP is assumed first (conservative; no
        finer-granularity data is available). Stops fill at min/max(open, stop); targets are limit orders that
        fill at max/min(open, target).
      * All symbols run on one shared chronological timeline and one shared capital. Position size uses realised
        capital at entry time; concurrent positions are allowed (no margin cap).
    """

    def __init__(self, market_data: Optional[MarketDataService] = None) -> None:
        self.market_data = market_data or MarketDataService()

    def run_backtest(
        self,
        strategy_id: str,
        symbols: List[str],
        timeframe: str = "15m",
        instrument_type: str = "EQUITY",  # 'EQUITY', 'FUTURES', 'OPTIONS'
        initial_capital: float = 500000.0,
        risk_per_trade_pct: float = 1.5,
        slippage_pct: float = 0.0005,  # 0.05% slippage
        start_date: Optional[str] = None,
        end_date: Optional[str] = None,
        brokerage_per_order: float = 20.0
    ) -> Dict[str, Any]:
        """Executes a full chronological, shared-capital simulation with zero lookahead bias."""
        capital = float(initial_capital)
        peak_capital = capital
        trades: List[Dict[str, Any]] = []
        equity_curve: List[Dict[str, Any]] = []
        skipped_gap_signals = 0

        # Validate Strategy & Compatibility
        custom_strat = None
        if strategy_id.startswith("custom_"):
            custom_strat = get_custom_strategy(strategy_id)
            if not custom_strat:
                raise ValueError(f"Custom strategy '{strategy_id}' not found.")
        else:
            is_compat, note = validate_instrument_for_strategy(strategy_id, instrument_type)
            if not is_compat:
                logger.warning("Compatibility note for %s on %s: %s", strategy_id, instrument_type, note)

        total_candles_processed = 0
        symbols_with_data: List[str] = []
        symbols_unsupported: List[str] = []
        dropped_totals: Dict[str, int] = {"bad_timestamp": 0, "duplicate": 0, "flat_zero_volume": 0, "outside_session": 0}
        tf_norm = _norm_tf(timeframe)
        tf_ms = _TF_MS.get(tf_norm, 0)
        htf_tf = _HTF_MAP.get(tf_norm)

        # ---- Data preparation (all cached Paytm history, no truncation) ------------------------------------
        states: Dict[str, Dict[str, Any]] = {}
        for sym in symbols:
            raw = self.market_data.get_candles(sym, timeframe=timeframe, limit=0)
            candles, dropped = _prepare_candles(raw or [], timeframe)
            for k, v in dropped.items():
                dropped_totals[k] += v
            if start_date:
                candles = [c for c in candles if str(c.get("time", ""))[:10] >= str(start_date)[:10]]
            if end_date:
                candles = [c for c in candles if str(c.get("time", ""))[:10] <= str(end_date)[:10]]
            if len(candles) < 10:
                symbols_unsupported.append(sym)
                continue
            symbols_with_data.append(sym)
            total_candles_processed += len(candles)

            htf_ends: List[Tuple[int, Dict[str, Any]]] = []
            if htf_tf:
                htf_raw = self.market_data.get_candles(sym, timeframe=htf_tf, limit=0)
                htf_clean, _ = _prepare_candles(htf_raw or [], htf_tf)
                htf_ends = sorted(((h["timestamp"] + _TF_MS[htf_tf], h) for h in htf_clean), key=lambda x: x[0])

            states[sym] = {
                "candles": candles,
                "index": {c["timestamp"]: n for n, c in enumerate(candles)},
                "htf_ends": htf_ends,
                "active": None,
                "pending": None,
                "min_start": min(20, max(5, len(candles) // 5)),
            }

        timeline = sorted({c["timestamp"] for st in states.values() for c in st["candles"]})
        equity_curve.append({
            "timestamp": timeline[0] if timeline else 0,
            "date": "Initial Capital",
            "equity": round(capital, 2),
            "drawdown_pct": 0.0,
        })

        def process_bar(sym: str, st: Dict[str, Any], i: int) -> None:
            nonlocal capital, peak_capital, skipped_gap_signals
            candles = st["candles"]
            active_trade = st["active"]
            current_candle = candles[i]
            c_high = current_candle["high"]
            c_low = current_candle["low"]
            c_close = current_candle["close"]
            c_open = current_candle["open"]
            c_time = current_candle.get("time", "")
            c_ts = current_candle["timestamp"]
            try:
                # -----------------------------------------------------------------
                # 0. Execute a pending entry at THIS bar's open (signal came from the prior closed bar)
                # -----------------------------------------------------------------
                pending = st["pending"]
                if pending is not None and active_trade is None:
                    st["pending"] = None
                    sig_type = pending["type"]
                    spot_sl = pending["stop_loss"]
                    spot_t1 = pending["target_1"]
                    spot_t2 = pending["target_2"]
                    spot_entry = c_open
                    valid = (spot_sl < spot_entry < spot_t1) if sig_type == "BUY" else (spot_t1 < spot_entry < spot_sl)
                    if not valid:
                        skipped_gap_signals += 1
                    else:
                        contract_symbol = sym
                        basis_val = 0.0
                        opt_delta = 0.50
                        lot_size = 1
                        entry_nominal = spot_entry
                        if instrument_type == "EQUITY":
                            contract_entry = round(spot_entry * (1.0 + slippage_pct if sig_type == "BUY" else 1.0 - slippage_pct), 2)
                            contract_sl = spot_sl
                            contract_t1 = spot_t1
                            contract_t2 = spot_t2
                            risk_per_unit = max(0.05, abs(contract_entry - contract_sl))
                            risk_budget = capital * (risk_per_trade_pct / 100.0)
                            total_qty = max(1, int(risk_budget / risk_per_unit))
                            invested_cap = round(contract_entry * total_qty, 2)

                        elif instrument_type == "FUTURES":
                            lot_size = NSE_FO_LOT_SIZES.get(sym, 100)
                            fut_data = adapt_futures_contract(sym, spot_entry)
                            contract_symbol = fut_data["contract_symbol"]
                            basis_val = fut_data["basis"]
                            raw_fut_p = fut_data["futures_price"]
                            entry_nominal = raw_fut_p
                            contract_entry = round(raw_fut_p * (1.0 + slippage_pct if sig_type == "BUY" else 1.0 - slippage_pct), 2)
                            contract_sl = round(spot_sl + basis_val, 2)
                            contract_t1 = round(spot_t1 + basis_val, 2)
                            contract_t2 = round(spot_t2 + basis_val, 2)
                            risk_per_unit = max(0.05, abs(contract_entry - contract_sl))
                            risk_budget = capital * (risk_per_trade_pct / 100.0)
                            lots = max(1, int(risk_budget / (risk_per_unit * lot_size)))
                            total_qty = lots * lot_size
                            invested_cap = round(contract_entry * total_qty * 0.20, 2)  # ~20% SPAN margin

                        else:  # OPTIONS
                            lot_size = NSE_FO_LOT_SIZES.get(sym, 100)
                            opt_data = adapt_options_contract(sym, spot_entry, sig_type)
                            contract_symbol = opt_data["contract_symbol"]
                            opt_delta = opt_data["greeks"]["delta"]
                            raw_opt_p = opt_data["premium"]
                            entry_nominal = raw_opt_p
                            contract_entry = round(raw_opt_p * (1.0 + slippage_pct), 2)
                            contract_sl = opt_data["option_stop_loss"]
                            contract_t1 = opt_data["option_target_1"]
                            contract_t2 = opt_data["option_target_2"]
                            risk_per_unit = max(0.05, abs(contract_entry - contract_sl))
                            risk_budget = capital * (risk_per_trade_pct / 100.0)
                            lots = max(1, int(risk_budget / (risk_per_unit * lot_size)))
                            total_qty = lots * lot_size
                            invested_cap = round(contract_entry * total_qty, 2)  # 100% premium cost

                        entry_costs = TransactionCostModel.calculate_costs(
                            instrument_type=instrument_type,
                            side="BUY" if (instrument_type == "OPTIONS" or sig_type == "BUY") else "SELL",
                            price=contract_entry,
                            qty=total_qty,
                            brokerage_per_order=brokerage_per_order
                        )
                        active_trade = {
                            "side": sig_type,
                            "instrument_type": instrument_type,
                            "contract_symbol": contract_symbol,
                            "spot_entry": spot_entry,
                            "spot_sl": spot_sl,
                            "spot_t1": spot_t1,
                            "spot_t2": spot_t2,
                            "entry_price": contract_entry,
                            "entry_nominal": entry_nominal,
                            "contract_sl": contract_sl,
                            "contract_t1": contract_t1,
                            "contract_t2": contract_t2,
                            "quantity": total_qty,
                            "risk_amount": round(risk_per_unit * total_qty, 2),
                            "invested_capital": invested_cap,
                            "entry_costs": entry_costs,
                            "signal_time": pending["signal_time"],
                            "entry_time": c_time,
                            "entry_ts": c_ts,
                            "entry_index": i,
                            "basis": basis_val,
                            "delta": opt_delta,
                            "mfe_pct": 0.0,
                            "mae_pct": 0.0
                        }

                # -----------------------------------------------------------------
                # 1. Evaluate Open Position Management (entry bar included: entry is at its open)
                # -----------------------------------------------------------------
                if active_trade is not None:
                    side = active_trade["side"]  # 'BUY' or 'SELL'
                    qty = active_trade["quantity"]
                    inst = active_trade["instrument_type"]
                    spot_entry = active_trade["spot_entry"]
                    spot_sl = active_trade["spot_sl"]
                    spot_t1 = active_trade["spot_t1"]
                    spot_t2 = active_trade["spot_t2"]
                    contract_entry = active_trade["entry_price"]
                    contract_sl = active_trade["contract_sl"]
                    contract_t1 = active_trade["contract_t1"]
                    contract_t2 = active_trade["contract_t2"]
                    basis = active_trade["basis"]

                    if side == "BUY":
                        bar_gain = ((c_high - spot_entry) / spot_entry) * 100.0
                        bar_dd = ((c_low - spot_entry) / spot_entry) * 100.0
                    else:
                        bar_gain = ((spot_entry - c_low) / spot_entry) * 100.0
                        bar_dd = ((spot_entry - c_high) / spot_entry) * 100.0
                    active_trade["mfe_pct"] = max(active_trade["mfe_pct"], max(0.0, bar_gain))
                    active_trade["mae_pct"] = min(active_trade["mae_pct"], min(0.0, bar_dd))

                    exit_occurred = False
                    exit_price = 0.0
                    exit_nominal = 0.0
                    outcome = ""
                    # Position-direction sign for slippage on exit (selling BUY positions / buying SELL ones)
                    exit_slip = (1.0 - slippage_pct) if (side == "BUY" or inst == "OPTIONS") else (1.0 + slippage_pct)

                    def _target_fill(spot_level: float, contract_level: float) -> float:
                        """Limit order: fills at the better of open / target when the bar gaps through it."""
                        if inst == "OPTIONS":
                            return contract_level
                        shift = basis if inst == "FUTURES" else 0.0
                        return max(c_open + shift, contract_level) if side == "BUY" else min(c_open + shift, contract_level)

                    if side == "BUY":
                        if c_low <= spot_sl:  # stop first (conservative when a target is also touched)
                            exit_occurred, outcome = True, "STOP_LOSS_HIT"
                            exit_nominal = contract_sl if inst == "OPTIONS" else min(c_open + (basis if inst == "FUTURES" else 0.0), contract_sl)
                        elif c_high >= spot_t2:
                            exit_occurred, outcome = True, "TARGET_2_HIT"
                            exit_nominal = _target_fill(spot_t2, contract_t2)
                        elif c_high >= spot_t1:
                            exit_occurred, outcome = True, "TARGET_1_HIT"
                            exit_nominal = _target_fill(spot_t1, contract_t1)
                    else:  # SELL / SHORT
                        if c_high >= spot_sl:
                            exit_occurred, outcome = True, "STOP_LOSS_HIT"
                            exit_nominal = contract_sl if inst == "OPTIONS" else max(c_open + (basis if inst == "FUTURES" else 0.0), contract_sl)
                        elif c_low <= spot_t2:
                            exit_occurred, outcome = True, "TARGET_2_HIT"
                            exit_nominal = _target_fill(spot_t2, contract_t2)
                        elif c_low <= spot_t1:
                            exit_occurred, outcome = True, "TARGET_1_HIT"
                            exit_nominal = _target_fill(spot_t1, contract_t1)

                    if exit_occurred:
                        exit_price = round(exit_nominal * exit_slip, 2)
                    elif i == len(candles) - 1:
                        exit_occurred, outcome = True, "CLOSED_AT_SERIES_END"
                        if inst == "EQUITY":
                            exit_nominal = c_close
                        elif inst == "FUTURES":
                            exit_nominal = c_close + basis
                        else:
                            delta_s = (c_close - spot_entry) if side == "BUY" else (spot_entry - c_close)
                            exit_nominal = max(0.05, contract_entry + (active_trade["delta"] * delta_s))
                        exit_price = round(exit_nominal * exit_slip, 2)

                    if exit_occurred:
                        exit_side = "SELL" if (inst == "OPTIONS" or side == "BUY") else "BUY"
                        exit_costs = TransactionCostModel.calculate_costs(
                            instrument_type=inst,
                            side=exit_side,
                            price=exit_price,
                            qty=qty,
                            brokerage_per_order=brokerage_per_order
                        )
                        total_trade_costs = round(active_trade["entry_costs"]["total_charges"] + exit_costs["total_charges"], 2)

                        if inst == "OPTIONS" or side == "BUY":
                            gross_pnl = round((exit_price - contract_entry) * qty, 2)
                        else:  # SELL (Equity Short or Futures Short)
                            gross_pnl = round((contract_entry - exit_price) * qty, 2)

                        net_pnl = round(gross_pnl - total_trade_costs, 2)
                        inv_capital = max(100.0, active_trade["invested_capital"])
                        return_pct = round((net_pnl / inv_capital) * 100.0, 2)
                        slippage_cost = round((abs(contract_entry - active_trade["entry_nominal"]) + abs(exit_price - exit_nominal)) * qty, 2)
                        risk_amt = active_trade["risk_amount"]
                        r_multiple = round(net_pnl / risk_amt, 2) if risk_amt > 0 else 0.0

                        capital += net_pnl
                        peak_capital = max(peak_capital, capital)
                        current_dd = round(((peak_capital - capital) / peak_capital) * 100.0, 2)

                        trades.append({
                            "trade_id": f"BT-{sym}-{len(trades) + 1}",
                            "strategy_id": strategy_id,
                            "strategy_name": custom_strat["name"] if custom_strat else strategy_id,
                            "symbol": sym,
                            "exchange": "NSE",
                            "timeframe": timeframe,
                            "instrument_type": inst,
                            "contract_symbol": active_trade.get("contract_symbol", sym),
                            "side": side,
                            "signal_time": active_trade["signal_time"],
                            "entry_time": active_trade["entry_time"],
                            "entry_price": contract_entry,
                            "exit_time": c_time,
                            "exit_price": exit_price,
                            "quantity": qty,
                            "invested_capital": active_trade["invested_capital"],
                            "stop_loss": contract_sl,
                            "target_1": contract_t1,
                            "target_2": contract_t2,
                            "outcome": outcome,
                            "exit_reason": outcome,
                            "gross_pnl": gross_pnl,
                            "total_charges": total_trade_costs,
                            "net_pnl": net_pnl,
                            "return_pct": return_pct,
                            "risk_amount": risk_amt,
                            "r_multiple": r_multiple,
                            "slippage_cost": slippage_cost,
                            "holding_bars": i - active_trade["entry_index"],
                            "mfe_pct": round(active_trade["mfe_pct"], 2),
                            "mae_pct": round(active_trade["mae_pct"], 2),
                            "capital_after_trade": round(capital, 2),
                            "drawdown_pct": current_dd,
                            "status": "CLOSED",
                        })
                        equity_curve.append({
                            "timestamp": c_ts,
                            "date": c_time,
                            "equity": round(capital, 2),
                            "drawdown_pct": current_dd
                        })
                        active_trade = None
                        return

                # -----------------------------------------------------------------
                # 2. Strict zero-lookahead signal evaluation on the CLOSED candle i
                # -----------------------------------------------------------------
                if active_trade is None and i < len(candles) - 1:
                    sig = strategy_engine.evaluate_strategy(
                        strategy_id=strategy_id,
                        symbol=sym,
                        company_info={"name": sym, "sector": "NSE", "cap": "LARGE_CAP"},
                        candles=candles[: i + 1],
                        timeframe=timeframe,
                        higher_tf_candles=_closed_htf(st["htf_ends"], c_ts + tf_ms) or None
                    )
                    if sig and sig.get("type") in ("BUY", "SELL"):
                        st["pending"] = {
                            "type": sig["type"],
                            "stop_loss": float(sig["stop_loss"]),
                            "target_1": float(sig["target_1"]),
                            "target_2": float(sig["target_2"]),
                            "signal_time": c_time,
                        }
            finally:
                st["active"] = active_trade

        # ---- Chronological multi-symbol simulation ----------------------------------------------------------
        sym_order = sorted(states)
        for ts in timeline:
            for sym in sym_order:
                st = states[sym]
                i = st["index"].get(ts)
                if i is None or i < st["min_start"]:
                    continue
                process_bar(sym, st, i)

        # ---- Metrics --------------------------------------------------------------------------------------
        metrics = self._calculate_metrics(trades, initial_capital, capital, peak_capital)
        metrics["skipped_gap_signals"] = skipped_gap_signals
        monthly_breakdown = self._compute_monthly_breakdown(trades)

        return {
            "status": "success" if total_candles_processed > 0 else "INSUFFICIENT_DATA",
            "data_status": "VALID" if total_candles_processed >= 10 else "INSUFFICIENT_DATA",
            "data_warning": None if total_candles_processed >= 10 else "Insufficient genuine historical data records from Paytm Money (DATA_UNAVAILABLE). No synthetic candles were fabricated.",
            "data_provenance": {
                "provider": "PAYTM_MONEY_ONLY",
                "total_candles_evaluated": total_candles_processed,
                "symbols_tested": symbols,
                "symbols_with_data": symbols_with_data,
                "symbols_unsupported_or_empty": symbols_unsupported,
                "candles_dropped": dropped_totals,
                "first_candle_ms": timeline[0] if timeline else None,
                "last_candle_ms": timeline[-1] if timeline else None,
            },
            "execution_model": {
                "signal_evaluation": "closed candle only",
                "entry": "next candle open + slippage",
                "same_bar_sl_and_target": "stop-loss assumed first (conservative)",
                "capital": "single shared realised capital; concurrent positions allowed",
                "slippage_pct": slippage_pct,
                "risk_per_trade_pct": risk_per_trade_pct,
            },
            "strategy_id": strategy_id,
            "strategy_name": custom_strat["name"] if custom_strat else strategy_id,
            "timeframe": timeframe,
            "instrument_type": instrument_type,
            "symbols_tested": symbols,
            "initial_capital": initial_capital,
            "final_capital": round(capital, 2),
            "metrics": metrics,
            "equity_curve": equity_curve,
            "monthly_breakdown": monthly_breakdown,
            "period_pnl": self._period_pnl(trades),
            "trades": trades
        }

    @staticmethod
    def _period_pnl(trades: List[Dict[str, Any]]) -> Dict[str, Dict[str, float]]:
        """Net P&L grouped by exit date: daily / ISO-week / month / year."""
        out: Dict[str, Dict[str, float]] = {"daily": {}, "weekly": {}, "monthly": {}, "yearly": {}}
        for t in trades:
            ds = str(t.get("exit_time", ""))[:10]
            try:
                d = datetime.strptime(ds, "%Y-%m-%d")
            except ValueError:
                continue
            iso = d.isocalendar()
            for key, label in (("daily", ds), ("weekly", f"{iso[0]}-W{iso[1]:02d}"), ("monthly", ds[:7]), ("yearly", ds[:4])):
                out[key][label] = round(out[key].get(label, 0.0) + t["net_pnl"], 2)
        return out

    def _calculate_metrics(
        self,
        trades: List[Dict[str, Any]],
        initial_capital: float,
        final_capital: float,
        peak_capital: float
    ) -> Dict[str, Any]:
        """Calculates quantitative performance metrics (all on NET P&L unless stated)."""
        total_trades = len(trades)
        keys = ["total_trades", "winning_trades", "losing_trades", "break_even_trades", "win_rate_pct", "profit_factor",
                "profit_factor_gross", "gross_profit", "gross_loss", "net_profit", "net_return_pct", "max_drawdown_amount",
                "max_drawdown_pct", "total_charges", "total_slippage_cost", "average_trade_pnl", "expectancy", "average_win",
                "average_loss", "win_loss_ratio", "risk_reward_achieved", "avg_r_multiple", "largest_win", "largest_loss",
                "sharpe_ratio", "sortino_ratio", "max_consecutive_wins", "max_consecutive_losses", "avg_holding_bars",
                "avg_mfe_pct", "avg_mae_pct"]
        if total_trades == 0:
            m = {k: 0 for k in keys}
            m.update({"win_rate_pct": 0.0, "net_profit": round(final_capital - initial_capital, 2), "risk_adjusted_note": "no trades"})
            return m

        wins = [t for t in trades if t["net_pnl"] > 0]
        losses = [t for t in trades if t["net_pnl"] < 0]
        flat = [t for t in trades if t["net_pnl"] == 0]
        win_count, loss_count = len(wins), len(losses)

        net_win_sum = sum(t["net_pnl"] for t in wins)
        net_loss_sum = abs(sum(t["net_pnl"] for t in losses))
        gross_pos = sum(t["gross_pnl"] for t in trades if t["gross_pnl"] > 0)
        gross_neg = abs(sum(t["gross_pnl"] for t in trades if t["gross_pnl"] < 0))
        total_charges = round(sum(t["total_charges"] for t in trades), 2)
        net_profit = round(final_capital - initial_capital, 2)
        net_return_pct = round((net_profit / initial_capital) * 100.0, 2)

        profit_factor = round(net_win_sum / net_loss_sum, 2) if net_loss_sum > 0 else (99.0 if net_win_sum > 0 else 0.0)
        profit_factor_gross = round(gross_pos / gross_neg, 2) if gross_neg > 0 else (99.0 if gross_pos > 0 else 0.0)

        # Drawdown on the chronological realised-equity curve (trades are appended in exit order)
        max_dd_pct = max_dd_amt = 0.0
        running_peak = running_eq = initial_capital
        for t in trades:
            running_eq += t["net_pnl"]
            running_peak = max(running_peak, running_eq)
            dd_amt = running_peak - running_eq
            dd_pct = (dd_amt / running_peak) * 100.0 if running_peak > 0 else 0.0
            if dd_pct > max_dd_pct:
                max_dd_pct, max_dd_amt = dd_pct, dd_amt

        avg_win = round(net_win_sum / win_count, 2) if win_count else 0.0
        avg_loss = round(net_loss_sum / loss_count, 2) if loss_count else 0.0
        win_loss_ratio = round(avg_win / avg_loss, 2) if avg_loss > 0 else 0.0

        mcw = mcl = cw = cl = 0
        for t in trades:
            if t["net_pnl"] > 0:
                cw, cl = cw + 1, 0
            elif t["net_pnl"] < 0:
                cl, cw = cl + 1, 0
            else:
                cw = cl = 0
            mcw, mcl = max(mcw, cw), max(mcl, cl)

        # Sharpe / Sortino on DAILY realised P&L as a fraction of initial capital (needs >= 20 trading days)
        daily: Dict[str, float] = {}
        for t in trades:
            d = str(t.get("exit_time", ""))[:10]
            daily[d] = daily.get(d, 0.0) + t["net_pnl"]
        sharpe = sortino = 0.0
        note = None
        if len(daily) >= 20:
            rets = [v / initial_capital for v in daily.values()]
            mean_r = sum(rets) / len(rets)
            var = sum((r - mean_r) ** 2 for r in rets) / (len(rets) - 1)
            sd = math.sqrt(var)
            rf = 0.065 / 252.0
            sharpe = round(((mean_r - rf) / sd) * math.sqrt(252), 2) if sd > 0 else 0.0
            dvar = sum(min(0.0, r - rf) ** 2 for r in rets) / len(rets)
            dsd = math.sqrt(dvar)
            sortino = round(((mean_r - rf) / dsd) * math.sqrt(252), 2) if dsd > 0 else 0.0
        else:
            note = f"Sharpe/Sortino not computed: only {len(daily)} trading day(s) with exits (need >= 20)."

        return {
            "total_trades": total_trades,
            "winning_trades": win_count,
            "losing_trades": loss_count,
            "break_even_trades": len(flat),
            "win_rate_pct": round((win_count / total_trades) * 100.0, 2),
            "profit_factor": profit_factor,
            "profit_factor_gross": profit_factor_gross,
            "gross_profit": round(gross_pos, 2),
            "gross_loss": round(gross_neg, 2),
            "net_profit": net_profit,
            "net_return_pct": net_return_pct,
            "max_drawdown_amount": round(max_dd_amt, 2),
            "max_drawdown_pct": round(max_dd_pct, 2),
            "total_charges": total_charges,
            "total_slippage_cost": round(sum(t.get("slippage_cost", 0.0) for t in trades), 2),
            "average_trade_pnl": round(net_profit / total_trades, 2),
            "expectancy": round(net_profit / total_trades, 2),
            "average_win": avg_win,
            "average_loss": avg_loss,
            "win_loss_ratio": win_loss_ratio,
            "risk_reward_achieved": win_loss_ratio,
            "avg_r_multiple": round(sum(t.get("r_multiple", 0.0) for t in trades) / total_trades, 2),
            "largest_win": round(max((t["net_pnl"] for t in trades), default=0.0), 2),
            "largest_loss": round(min((t["net_pnl"] for t in trades), default=0.0), 2),
            "sharpe_ratio": sharpe,
            "sortino_ratio": sortino,
            "risk_adjusted_note": note,
            "max_consecutive_wins": mcw,
            "max_consecutive_losses": mcl,
            "avg_holding_bars": round(sum(t["holding_bars"] for t in trades) / total_trades, 1),
            "avg_mfe_pct": round(sum(t.get("mfe_pct", 0.0) for t in trades) / total_trades, 2),
            "avg_mae_pct": round(sum(t.get("mae_pct", 0.0) for t in trades) / total_trades, 2),
        }

    def _compute_monthly_breakdown(self, trades: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """Groups backtest results into monthly performance buckets (by exit month)."""
        months: Dict[str, Dict[str, Any]] = {}
        for t in trades:
            time_str = t.get("exit_time", "")
            month_key = time_str[:7] if len(time_str) >= 7 else "Recent"
            m = months.setdefault(month_key, {"month": month_key, "trades_count": 0, "wins": 0, "losses": 0, "net_pnl": 0.0, "charges": 0.0})
            m["trades_count"] += 1
            if t["net_pnl"] > 0:
                m["wins"] += 1
            else:
                m["losses"] += 1
            m["net_pnl"] = round(m["net_pnl"] + t["net_pnl"], 2)
            m["charges"] = round(m["charges"] + t["total_charges"], 2)

        result = []
        for k, v in sorted(months.items()):
            v["win_rate_pct"] = round((v["wins"] / v["trades_count"]) * 100.0, 1) if v["trades_count"] > 0 else 0.0
            result.append(v)
        return result


# Global Singleton Instance
backtesting_engine = BacktestingEngine()
