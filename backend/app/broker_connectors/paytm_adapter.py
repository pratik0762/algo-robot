"""
Paytm Money Broker Adapter
==========================
Official pyPMClient Execution connector for Paytm Money Open API:
- Integrates with centralized PaytmMoneyAuthService & singleton PMClient
- Strictly enforces safety guard: PAYTM_MONEY_LIVE_TRADING_ENABLED (default: False)
- Zero synthetic/fake orders in live mode; clear is_simulated flagging in paper mode
- Real-time funds summary, position reporting, and order book retrieval
"""

import logging
from typing import Dict, List, Any, Optional
from datetime import datetime, timezone
import uuid

from app.broker_connectors.base_broker import BaseBrokerClient
from app.market_data.paytm_auth import paytm_auth_service
from app.config import settings

logger = logging.getLogger("algo_robot.broker.paytm")


class PaytmMoneyBrokerAdapter(BaseBrokerClient):
    """Official pyPMClient execution adapter for Paytm Money Open API."""

    def __init__(self, config: Optional[Dict[str, Any]] = None):
        super().__init__("PAYTM_MONEY", config)
        self.auth_service = paytm_auth_service
        self.client_id = "PAYTM_USER"
        self._sync_state()

    def _sync_state(self):
        """Synchronizes connection status and access tokens from centralized auth service."""
        status = self.auth_service.get_status()
        self.is_connected = status.get("session_active", False)
        token = self.auth_service.get_access_token()
        if token:
            self.session_token = token
        if status.get("token_issued_at"):
            self.last_auth_time = status.get("token_issued_at")

    def authenticate(self, credentials: Dict[str, Any]) -> Dict[str, Any]:
        """Authenticates using API credentials or request_token exchange."""
        api_key = credentials.get("api_key")
        api_secret = credentials.get("api_secret")
        request_token = credentials.get("request_token")

        if api_key and api_secret:
            self.auth_service.configure_credentials(api_key, api_secret)

        if request_token:
            res = self.auth_service.generate_session(request_token=request_token)
            self._sync_state()
            return {
                "status": "success",
                "message": "Authenticated successfully with Paytm Money.",
                "data": res
            }

        self._sync_state()
        return {
            "status": "success" if self.is_connected else "pending",
            "message": "Paytm Money credentials configured. Awaiting OAuth token." if not self.is_connected else "Session active.",
            "login_url": self.auth_service.get_login_url()
        }

    def get_profile(self) -> Dict[str, Any]:
        """Returns masked, safe broker profile information."""
        self._sync_state()
        status = self.auth_service.get_safe_status()
        return {
            "broker": "PAYTM_MONEY",
            "client_id": self.client_id,
            "user_name": "Paytm Money Trader",
            "broker_status": "ACTIVE" if self.is_connected else "AWAITING_AUTH",
            "exchanges": ["NSE", "BSE"],
            "products": ["CNC", "MIS", "NRML"],
            "live_trading_enabled": settings.PAYTM_MONEY_LIVE_TRADING_ENABLED,
            "credentials_configured": status.get("credentials_configured", False),
            "session_active": self.is_connected,
            "token_expires_at": status.get("token_expires_at")
        }

    def get_funds(self) -> Dict[str, Any]:
        """
        Retrieves real-time funds and margin summary from Paytm Money.
        Returns genuine API metrics when session is active; never fabricates live balance.
        """
        self._sync_state()
        if not self.is_connected:
            return {
                "status": "OFFLINE",
                "message": "Paytm Money session inactive. Please login via OAuth.",
                "available_cash": 0.0,
                "collateral": 0.0,
                "used_margin": 0.0,
                "total_balance": 0.0,
                "equity_margin": 0.0
            }

        try:
            pm = self.auth_service.get_pm_client()
            resp = pm.funds_summary()
            if isinstance(resp, dict):
                data = resp.get("data", resp)
                available = float(data.get("available_cash", data.get("net_available_funds", 0.0)))
                collateral = float(data.get("collateral_amount", 0.0))
                used = float(data.get("utilized_amount", data.get("margin_used", 0.0)))
                total = float(data.get("total_account_value", available + collateral))
                return {
                    "status": "ONLINE",
                    "available_cash": available,
                    "collateral": collateral,
                    "used_margin": used,
                    "total_balance": total,
                    "equity_margin": available,
                    "raw_data": data
                }
            return {
                "status": "ONLINE",
                "available_cash": 0.0,
                "collateral": 0.0,
                "used_margin": 0.0,
                "total_balance": 0.0,
                "equity_margin": 0.0
            }
        except Exception as e:
            logger.error(f"Error fetching Paytm Money funds summary: {e}")
            return {
                "status": "ERROR",
                "message": str(e),
                "available_cash": 0.0,
                "collateral": 0.0,
                "used_margin": 0.0,
                "total_balance": 0.0,
                "equity_margin": 0.0
            }

    def get_positions(self) -> List[Dict[str, Any]]:
        """
        Retrieves active intraday and delivery positions from Paytm Money.
        """
        self._sync_state()
        if not self.is_connected:
            return []

        try:
            pm = self.auth_service.get_pm_client()
            resp = pm.position()
            positions_data = resp.get("data", []) if isinstance(resp, dict) else []
            normalized = []
            for item in positions_data:
                if isinstance(item, dict):
                    normalized.append({
                        "symbol": item.get("trading_symbol", item.get("symbol", "")),
                        "exchange": item.get("exchange", "NSE"),
                        "product": item.get("product", ""),
                        "quantity": int(item.get("net_quantity", item.get("quantity", 0))),
                        "buy_price": float(item.get("avg_buy_price", 0.0)),
                        "sell_price": float(item.get("avg_sell_price", 0.0)),
                        "pnl": float(item.get("pnl", 0.0)),
                        "raw": item
                    })
            return normalized
        except Exception as e:
            logger.error(f"Error fetching Paytm Money positions: {e}")
            return []

    def get_orders(self) -> List[Dict[str, Any]]:
        """
        Retrieves real-time order book from Paytm Money.
        """
        self._sync_state()
        if not self.is_connected:
            return []

        try:
            pm = self.auth_service.get_pm_client()
            resp = pm.order_book()
            orders_data = resp.get("data", []) if isinstance(resp, dict) else []
            normalized = []
            for item in orders_data:
                if isinstance(item, dict):
                    normalized.append({
                        "order_id": str(item.get("order_no", item.get("order_id", ""))),
                        "symbol": item.get("trading_symbol", item.get("symbol", "")),
                        "exchange": item.get("exchange", "NSE"),
                        "status": item.get("order_status", item.get("status", "")),
                        "quantity": int(item.get("quantity", 0)),
                        "price": float(item.get("price", 0.0)),
                        "trigger_price": float(item.get("trigger_price", 0.0)),
                        "order_type": item.get("order_type", ""),
                        "product": item.get("product", ""),
                        "transaction_type": item.get("txn_type", item.get("transaction_type", "")),
                        "raw": item
                    })
            return normalized
        except Exception as e:
            logger.error(f"Error fetching Paytm Money order book: {e}")
            return []

    def place_order(
        self,
        symbol: str,
        exchange: str,
        transaction_type: str,
        quantity: int,
        order_type: str,
        product: str,
        price: Optional[float] = None,
        trigger_price: Optional[float] = None,
        tag: str = "ALGO_ROBOT"
    ) -> Dict[str, Any]:
        """
        Order execution dispatcher:
        - If PAYTM_MONEY_LIVE_TRADING_ENABLED is False (default): Executes zero-risk paper trade
        - If PAYTM_MONEY_LIVE_TRADING_ENABLED is True: Routes live order to Paytm Money Open API
        """
        self._sync_state()

        # Strict safety check: Never place real orders unless explicitly enabled
        if not settings.PAYTM_MONEY_LIVE_TRADING_ENABLED:
            logger.info(
                f"[PAPER MODE] Routing simulated order for {symbol} {transaction_type} "
                f"qty={quantity} (PAYTM_MONEY_LIVE_TRADING_ENABLED=false)"
            )
            order_id = f"PAPER_PM_{int(datetime.now(timezone.utc).timestamp() * 1000)}"
            return {
                "status": "SUBMITTED",
                "order_id": order_id,
                "broker": "PAYTM_MONEY",
                "symbol": symbol,
                "exchange": exchange,
                "side": transaction_type,
                "quantity": quantity,
                "order_type": order_type,
                "product": product,
                "price": price or 0.0,
                "trigger_price": trigger_price or 0.0,
                "is_simulated": True,
                "tag": tag,
                "message": "Paper order recorded successfully. Live trading execution is disabled.",
                "placed_at": datetime.now(timezone.utc).isoformat()
            }

        # Live Order Execution Mode
        if not self.is_connected:
            return {
                "status": "REJECTED",
                "broker": "PAYTM_MONEY",
                "symbol": symbol,
                "message": "Cannot place live order: Paytm Money OAuth session is inactive.",
                "is_simulated": False
            }

        try:
            from app.market_data.paytm_security_master import paytm_security_master
            sec_id = paytm_security_master.resolve_paytm_id(exchange, symbol)
            if not sec_id:
                return {
                    "status": "REJECTED",
                    "broker": "PAYTM_MONEY",
                    "symbol": symbol,
                    "message": f"Security ID resolution failed for {symbol} on {exchange}",
                    "is_simulated": False
                }

            txn_type = "B" if transaction_type.upper() in ("BUY", "B") else "S"
            exch = exchange.upper()
            seg = "E" if exch in ("NSE", "BSE") else "D"
            prod = product.upper() if product else "CNC"
            ord_type = "MKT" if order_type.upper() == "MARKET" else ("LMT" if order_type.upper() == "LIMIT" else order_type.upper())
            val = "DAY"

            pm = self.auth_service.get_pm_client()
            resp = pm.place_order(
                txn_type=txn_type,
                exchange=exch,
                segment=seg,
                product=prod,
                security_id=str(sec_id),
                quantity=quantity,
                validity=val,
                order_type=ord_type,
                price=price or 0.0,
                source="N",
                off_mkt_flag="false",
                trigger_price=trigger_price or 0.0
            )

            order_no = ""
            if isinstance(resp, dict):
                data = resp.get("data", {})
                order_no = str(data.get("order_no", resp.get("order_no", "")))

            return {
                "status": "SUBMITTED" if order_no else "FAILED",
                "order_id": order_no or f"PM_ERR_{uuid.uuid4().hex[:8]}",
                "broker": "PAYTM_MONEY",
                "symbol": symbol,
                "exchange": exchange,
                "side": transaction_type,
                "quantity": quantity,
                "order_type": order_type,
                "product": product,
                "price": price,
                "is_simulated": False,
                "raw_response": resp,
                "placed_at": datetime.now(timezone.utc).isoformat()
            }
        except Exception as e:
            logger.error(f"Live order placement failed for {symbol}: {e}")
            return {
                "status": "REJECTED",
                "broker": "PAYTM_MONEY",
                "symbol": symbol,
                "message": f"Order rejected by broker: {str(e)}",
                "is_simulated": False
            }

    def cancel_order(self, order_id: str) -> Dict[str, Any]:
        """
        Cancels an open order:
        - Paper orders are cancelled immediately in the simulation ledger
        - Real orders call pm.cancel_order() if live trading is enabled
        """
        self._sync_state()

        if order_id.startswith("PAPER_") or not settings.PAYTM_MONEY_LIVE_TRADING_ENABLED:
            return {
                "status": "CANCELLED",
                "order_id": order_id,
                "broker": "PAYTM_MONEY",
                "is_simulated": True,
                "message": "Paper order cancelled in ledger",
                "cancelled_at": datetime.now(timezone.utc).isoformat()
            }

        try:
            pm = self.auth_service.get_pm_client()
            resp = pm.cancel_order(order_no=order_id)
            return {
                "status": "CANCELLED",
                "order_id": order_id,
                "broker": "PAYTM_MONEY",
                "is_simulated": False,
                "raw_response": resp,
                "cancelled_at": datetime.now(timezone.utc).isoformat()
            }
        except Exception as e:
            logger.error(f"Failed to cancel order {order_id}: {e}")
            return {
                "status": "FAILED",
                "order_id": order_id,
                "broker": "PAYTM_MONEY",
                "message": str(e),
                "is_simulated": False
            }
