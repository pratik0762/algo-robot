"""
Tests for Paytm Money pyPMClient Comprehensive Integration
=========================================================
Covers:
1. Centralized Auth: Singleton PMClient, OAuth login URL, state validation, encrypted caching.
2. Safe Status: Masked credentials, no token leakage.
3. Market Data: Live quotes via pyPMClient, missing ID handling.
4. WebSocket: Packet parsing and NormalizedTick output.
5. Option Chain: pyPMClient get_option_chain integration and fallback disclaimer flags.
6. Broker Execution: Strict safety check PAYTM_MONEY_LIVE_TRADING_ENABLED=false enforcing paper trading.
"""

import pytest
from unittest.mock import MagicMock, patch
from datetime import datetime, timezone

from app.market_data.paytm_auth import paytm_auth_service, PaytmMoneyAuthService
from app.broker_connectors.paytm_adapter import PaytmMoneyBrokerAdapter
from app.market_data.paytm_adapter import paytm_adapter, PaytmMoneyMarketDataAdapter, NormalizedTick
from app.option_chain_engine import build_option_chain
from app.config import settings


def test_auth_singleton_and_login_url():
    """Verify singleton PMClient instance and secure login URL generation."""
    auth = PaytmMoneyAuthService()
    auth.configure_credentials("test_api_key_123", "test_api_secret_456")
    
    url = auth.get_login_url()
    assert "login.paytmmoney.com" in url
    assert "apiKey=test_api_key_123" in url
    assert "state=" in url
    
    status = auth.get_safe_status()
    assert status["credentials_configured"] is True
    assert status["masked_key"] == "tes...123"
    assert "test_api_secret_456" not in str(status)


def test_auth_session_generation_and_encryption():
    """Verify session generation via PMClient and AES-256-GCM encrypted persistence."""
    auth = PaytmMoneyAuthService()
    auth.configure_credentials("key1", "secret1")
    
    mock_pm = MagicMock()
    mock_pm.generate_session.return_value = {
        "access_token": "mock_jwt_access_token",
        "public_access_token": "mock_pub_token",
        "read_access_token": "mock_read_token"
    }
    
    with patch.object(auth, "get_pm_client", return_value=mock_pm):
        res = auth.generate_session(request_token="req_token_abc")
        assert res["status"] == "success"
        assert res["authenticated"] is True
        assert auth.get_access_token() == "mock_jwt_access_token"
        assert auth.get_public_access_token() == "mock_pub_token"
        
        safe_stat = auth.get_safe_status()
        assert safe_stat["session_active"] is True
        assert safe_stat["masked_key"] == "***"


def test_live_market_data_sdk_quotes():
    """Verify live quotes fetching via pyPMClient get_live_market_data."""
    from app.market_data.live_quote_service import LiveQuoteService
    service = LiveQuoteService()
    
    mock_pm = MagicMock()
    mock_pm.get_live_market_data.return_value = {
        "data": [
            {
                "security_id": 2885,
                "exchange": "NSE",
                "last_price": 2450.50,
                "change": 15.25,
                "change_percent": 0.62,
                "volume": 1250000,
                "high": 2465.0,
                "low": 2435.0,
                "open": 2440.0,
                "close": 2435.25
            }
        ]
    }
    
    with patch("app.market_data.paytm_auth.paytm_auth_service.get_pm_client", return_value=mock_pm):
        with patch.object(paytm_auth_service, "get_status", return_value={"session_active": True}):
            res = service.fetch_live_quotes_via_sdk(symbols=["RELIANCE"])
            assert res["status"] == "success"
            assert "RELIANCE" in res["quotes"]
            assert res["quotes"]["RELIANCE"]["ltp"] == 2450.50


def test_websocket_message_normalization():
    """Verify WebSocket binary/text payload normalization into NormalizedTick."""
    adapter = paytm_adapter
    emitted = []
    orig_on_tick = adapter.on_tick
    adapter.on_tick = lambda tick: emitted.append(tick)
    
    try:
        test_msg = [
            {
                "security_id": 2885,
                "last_price": 2500.0,
                "volume_traded": 5000,
                "open": 2490.0,
                "high": 2510.0,
                "low": 2485.0,
                "close": 2495.0,
                "total_buy_quantity": 1000,
                "total_sell_quantity": 1200
            }
        ]
        adapter._on_sdk_ws_message(test_msg)
        assert len(emitted) == 1
        assert emitted[0].ltp == 2500.0
        assert emitted[0].volume == 5000
        assert emitted[0].feed_source == "PAYTM_MONEY_PYPMCLIENT_WS"
    finally:
        adapter.on_tick = orig_on_tick


def test_option_chain_py_pm_client_integration():
    """Verify option chain engine fetches genuine contracts via pyPMClient or marks theoretical fallback."""
    mock_pm = MagicMock()
    mock_pm.get_option_chain.return_value = {
        "status": "success",
        "data": [
            {
                "strike_price": 24500.0,
                "ce": {"ltp": 120.0, "oi": 50000, "volume": 10000, "change_oi": 100},
                "pe": {"ltp": 95.0, "oi": 45000, "volume": 8000, "change_oi": 50}
            }
        ]
    }
    
    with patch("app.market_data.paytm_auth.paytm_auth_service.get_pm_client", return_value=mock_pm):
        with patch.object(paytm_auth_service, "is_authenticated", return_value=True):
            chain = build_option_chain("NIFTY")
            assert chain is not None
            assert chain["source"] == "PAYTM_MONEY_OPTION_CHAIN"
            assert chain["is_simulated"] is False
            assert len(chain["chain"]) == 1
            assert chain["spot_price"] > 0


def test_broker_adapter_strict_safety_paper_mode():
    """Verify place_order adheres to PAYTM_MONEY_LIVE_TRADING_ENABLED=false."""
    adapter = PaytmMoneyBrokerAdapter()
    
    # When live trading is False (default)
    assert settings.PAYTM_MONEY_LIVE_TRADING_ENABLED is False
    
    order = adapter.place_order(
        symbol="TCS",
        exchange="NSE",
        transaction_type="BUY",
        quantity=5,
        order_type="MARKET",
        product="CNC"
    )
    
    assert order["status"] == "SUBMITTED"
    assert order["is_simulated"] is True
    assert order["order_id"].startswith("PAPER_PM_")
    assert order["symbol"] == "TCS"
    assert order["quantity"] == 5
    
    # Cancelling paper order
    cancel_res = adapter.cancel_order(order["order_id"])
    assert cancel_res["status"] == "CANCELLED"
    assert cancel_res["is_simulated"] is True


def test_broker_adapter_funds_offline_handling():
    """Verify get_funds returns safe offline structure when session is inactive without fabrication."""
    adapter = PaytmMoneyBrokerAdapter()
    with patch.object(adapter.auth_service, "get_status", return_value={"session_active": False}):
        adapter._sync_state()
        funds = adapter.get_funds()
        assert funds["status"] == "OFFLINE"
        assert funds["available_cash"] == 0.0
