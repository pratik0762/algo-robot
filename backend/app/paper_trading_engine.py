"""
Paper-Trading Live Execution Desk
==================================
Simulates institutional virtual broker order routing and real-time portfolio management.

Features:
- Persistent Virtual Portfolio (Cash, Margin, Realized/Unrealized P&L)
- Real-Time Mark-to-Market (MTM) evaluation against live market ticks
- Automated Order Execution:
  - Market & Limit order fills with realistic 0.05% slippage
  - Stop Loss & Target monitoring with auto-close
- Transaction costs deduction (STT, Exchange turnover, SEBI charges, Brokerage)
- Full Position Management: Add, scale, trail stop-loss, and manual close
"""

import os
import json
import uuid
from datetime import datetime, timezone
from typing import Dict, Any, List, Optional

try:
    from app.instrument_adapters import calculate_transaction_costs, NSE_FO_LOT_SIZES
except ImportError:
    def calculate_transaction_costs(inst, side, price, qty):
        turnover = price * qty
        return round(20.0 + turnover * 0.0005, 2)
    NSE_FO_LOT_SIZES = {"NIFTY": 25, "BANKNIFTY": 15, "RELIANCE": 250, "TCS": 175}

PORTFOLIO_FILE = os.path.join(os.path.dirname(__file__), "data", "paper_trading_portfolio.json")

DEFAULT_PORTFOLIO = {
    "account_id": "VIRTUAL-DESK-001",
    "initial_capital": 1000000.0,
    "cash_balance": 1000000.0,
    "used_margin": 0.0,
    "realized_pnl": 0.0,
    "total_charges": 0.0,
    "total_orders_placed": 0,
    "winning_trades": 0,
    "losing_trades": 0,
    "open_positions": [],
    "closed_trades": [],
    "last_updated": datetime.now(timezone.utc).isoformat()
}

class PaperTradingEngine:
    """Virtual Broker & Execution Simulator."""

    def __init__(self):
        self._ensure_storage()

    def _ensure_storage(self):
        os.makedirs(os.path.dirname(PORTFOLIO_FILE), exist_ok=True)
        if not os.path.exists(PORTFOLIO_FILE):
            self._save(DEFAULT_PORTFOLIO)

    def _load(self) -> Dict[str, Any]:
        try:
            with open(PORTFOLIO_FILE, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            return dict(DEFAULT_PORTFOLIO)

    def _save(self, data: Dict[str, Any]):
        data["last_updated"] = datetime.now(timezone.utc).isoformat()
        with open(PORTFOLIO_FILE, "w", encoding="utf-8") as f:
            json.dump(data, f, indent=2)

    def _get_verified_price(self, symbol: str) -> float:
        """Latest VERIFIED live Paytm price, or 0.0 when unavailable.

        A price is verified only when the NSE session is open and the tick engine holds a quote whose
        data_status is a live status (never EOD/STALE/UNAVAILABLE and never a baseline reference).
        There is no hard-coded or cached fallback: paper trades must use genuine market prices.
        """
        try:
            from app.tick_engine import tick_engine, is_indian_market_open
            if not is_indian_market_open():
                return 0.0
            q = tick_engine.stocks.get(symbol.upper())
            if not q:
                return 0.0
            status = str(q.get("data_status", "")).upper()
            if status not in ("REAL_LIVE", "LIVE") or not q.get("last_tick_time"):
                return 0.0
            return float(q.get("ltp") or 0.0)
        except Exception:
            return 0.0

    def check_exits(self) -> List[Dict[str, Any]]:
        """Closes open positions whose stop-loss or target has been reached at the verified live price."""
        closed: List[Dict[str, Any]] = []
        for pos in list(self._load().get("open_positions", [])):
            px = self._get_verified_price(pos["symbol"])
            if px <= 0:
                continue
            sl, tgt = pos.get("stop_loss"), pos.get("target")
            is_buy = pos["side"].upper() == "BUY"
            reason = None
            if sl and ((is_buy and px <= sl) or (not is_buy and px >= sl)):
                reason = "STOP_LOSS_HIT"
            elif tgt and ((is_buy and px >= tgt) or (not is_buy and px <= tgt)):
                reason = "TARGET_HIT"
            if reason:
                try:
                    closed.append(self.close_position(pos["position_id"], exit_reason=reason)["trade"])
                except ValueError:
                    continue
        return closed

    def get_portfolio(self) -> Dict[str, Any]:
        """Retrieve portfolio state with live updated MTM unrealized P&L."""
        portfolio = self._load()
        open_positions = portfolio.get("open_positions", [])

        total_unrealized_pnl = 0.0
        used_margin = 0.0

        for pos in open_positions:
            symbol = pos["symbol"]
            current_price = self._get_verified_price(symbol)
            pos["price_status"] = "LIVE" if current_price > 0 else "UNAVAILABLE"
            if current_price <= 0:
                current_price = pos.get("current_price") or pos["entry_price"]  # last known; flagged UNAVAILABLE

            pos["current_price"] = round(current_price, 2)
            qty = pos["quantity"]
            entry = pos["entry_price"]

            if pos["side"].upper() == "BUY":
                gross_mtm = (current_price - entry) * qty
            else:
                gross_mtm = (entry - current_price) * qty

            pos["unrealized_pnl"] = round(gross_mtm, 2)
            pos["pnl_pct"] = round((gross_mtm / (entry * qty)) * 100, 2) if (entry * qty) > 0 else 0.0
            total_unrealized_pnl += gross_mtm
            used_margin += pos.get("margin_allocated", entry * qty)

        portfolio["used_margin"] = round(used_margin, 2)
        portfolio["unrealized_pnl"] = round(total_unrealized_pnl, 2)
        portfolio["net_equity"] = round(portfolio["cash_balance"] + used_margin + total_unrealized_pnl, 2)
        portfolio["total_trades"] = len(portfolio.get("closed_trades", []))
        total_closed = portfolio["total_trades"]
        portfolio["win_rate_pct"] = round((portfolio["winning_trades"] / total_closed) * 100, 2) if total_closed > 0 else 0.0

        return portfolio

    def place_order(
        self,
        symbol: str,
        side: str,
        quantity: int,
        instrument_type: str = "EQUITY",
        order_type: str = "MARKET",
        price: Optional[float] = None,
        stop_loss: Optional[float] = None,
        target: Optional[float] = None,
        strategy_name: str = "Manual Paper Trade"
    ) -> Dict[str, Any]:
        """Execute a virtual paper trade order with margin validation and cost deductions."""
        portfolio = self._load()
        live_price = self._get_verified_price(symbol)
        if live_price <= 0:
            raise ValueError(
                f"No verified live Paytm price for {symbol.upper()} (market closed, feed unauthorized or data not LIVE). "
                "Paper order rejected."
            )
        exec_price = price if (order_type == "LIMIT" and price) else live_price

        # Realistic 0.05% slippage on market orders
        slippage = exec_price * 0.0005 if order_type == "MARKET" else 0.0
        fill_price = round(exec_price + slippage if side.upper() == "BUY" else exec_price - slippage, 2)

        order_value = fill_price * quantity
        margin_required = order_value if instrument_type.upper() == "EQUITY" else order_value * 0.20

        if portfolio["cash_balance"] < margin_required:
            raise ValueError(f"Insufficient virtual cash! Required: ₹{margin_required:,.2f}, Available: ₹{portfolio['cash_balance']:,.2f}")

        # Transaction charges on entry
        charges = calculate_transaction_costs(instrument_type, side, fill_price, quantity)

        # Deduct cash & allocate margin
        portfolio["cash_balance"] = round(portfolio["cash_balance"] - margin_required - charges, 2)
        portfolio["total_charges"] = round(portfolio.get("total_charges", 0.0) + charges, 2)
        portfolio["total_orders_placed"] = portfolio.get("total_orders_placed", 0) + 1

        position_id = f"POS-{uuid.uuid4().hex[:8].upper()}"
        new_position = {
            "position_id": position_id,
            "symbol": symbol.upper(),
            "instrument_type": instrument_type.upper(),
            "side": side.upper(),
            "quantity": quantity,
            "entry_price": fill_price,
            "current_price": fill_price,
            "unrealized_pnl": 0.0,
            "pnl_pct": 0.0,
            "margin_allocated": margin_required,
            "stop_loss": stop_loss,
            "target": target,
            "strategy_name": strategy_name,
            "entry_time": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")
        }

        portfolio["open_positions"].append(new_position)
        self._save(portfolio)

        return {
            "status": "success",
            "message": f"Virtual {side.upper()} order for {quantity} {symbol} filled at ₹{fill_price:,.2f}",
            "position": new_position
        }

    def close_position(self, position_id: str, exit_reason: str = "MANUAL_EXIT") -> Dict[str, Any]:
        """Close an existing virtual position at current market price."""
        portfolio = self._load()
        open_positions = portfolio.get("open_positions", [])

        pos_idx = next((i for i, p in enumerate(open_positions) if p["position_id"] == position_id), None)
        if pos_idx is None:
            raise ValueError(f"Position '{position_id}' not found.")

        pos = open_positions.pop(pos_idx)
        current_price = self._get_verified_price(pos["symbol"])
        if current_price <= 0:
            open_positions.append(pos)
            raise ValueError(f"No verified live price for {pos['symbol']}; cannot close at a made-up price.")
        qty = pos["quantity"]
        entry = pos["entry_price"]

        # Exit slippage
        slippage = current_price * 0.0005
        exit_fill = round(current_price - slippage if pos["side"] == "BUY" else current_price + slippage, 2)

        if pos["side"] == "BUY":
            gross_pnl = (exit_fill - entry) * qty
        else:
            gross_pnl = (entry - exit_fill) * qty

        # Exit transaction costs
        exit_side = "SELL" if pos["side"] == "BUY" else "BUY"
        exit_charges = calculate_transaction_costs(pos["instrument_type"], exit_side, exit_fill, qty)
        net_pnl = round(gross_pnl - exit_charges, 2)

        # Release margin and credit cash + net PnL
        margin_freed = pos.get("margin_allocated", entry * qty)
        portfolio["cash_balance"] = round(portfolio["cash_balance"] + margin_freed + net_pnl, 2)
        portfolio["realized_pnl"] = round(portfolio.get("realized_pnl", 0.0) + net_pnl, 2)
        portfolio["total_charges"] = round(portfolio.get("total_charges", 0.0) + exit_charges, 2)

        if net_pnl > 0:
            portfolio["winning_trades"] = portfolio.get("winning_trades", 0) + 1
        else:
            portfolio["losing_trades"] = portfolio.get("losing_trades", 0) + 1

        closed_record = {
            "position_id": pos["position_id"],
            "symbol": pos["symbol"],
            "instrument_type": pos["instrument_type"],
            "side": pos["side"],
            "quantity": qty,
            "entry_price": entry,
            "entry_time": pos["entry_time"],
            "exit_price": exit_fill,
            "exit_time": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC"),
            "exit_reason": exit_reason,
            "gross_pnl": round(gross_pnl, 2),
            "charges": exit_charges,
            "net_pnl": net_pnl,
            "return_pct": round((net_pnl / margin_freed) * 100, 2) if margin_freed > 0 else 0.0,
            "outcome": "PROFIT" if net_pnl > 0 else "LOSS"
        }

        portfolio.setdefault("closed_trades", []).append(closed_record)
        self._save(portfolio)

        return {
            "status": "success",
            "message": f"Position {pos['symbol']} closed at ₹{exit_fill:,.2f} ({closed_record['outcome']}: ₹{net_pnl:,.2f})",
            "trade": closed_record
        }

    def reset_portfolio(self, initial_capital: float = 1000000.0) -> Dict[str, Any]:
        """Reset virtual paper trading portfolio back to starting state."""
        new_portfolio = dict(DEFAULT_PORTFOLIO)
        new_portfolio["initial_capital"] = initial_capital
        new_portfolio["cash_balance"] = initial_capital
        self._save(new_portfolio)
        return {"status": "success", "message": f"Paper trading account reset to ₹{initial_capital:,.2f}"}

paper_trading_engine = PaperTradingEngine()

