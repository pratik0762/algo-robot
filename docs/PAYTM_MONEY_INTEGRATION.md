# Paytm Money Official pyPMClient Architecture & Integration

## 1. Overview
Algo Robot integrates with Paytm Money Open API exclusively using the official Python SDK (`pyPMClient`), located at `backend/pmClient`.

The system serves as the primary broker execution gateway and live market-data source for the entire Indian markets platform (NSE & BSE equities, indices, and derivatives).

---

## 2. Core Architecture Components

```
+-----------------------------------------------------------------------------------+
|                                  ALGO ROBOT                                       |
+-----------------------------------------------------------------------------------+
                                         |
         +-------------------------------+-------------------------------+
         |                               |                               |
         v                               v                               v
+------------------+           +-------------------+           +-------------------+
|  Centralized     |           |  Market Data Feed |           |  Broker Execution |
|  Authentication  |           |  & WebSockets     |           |  Connector        |
|  (paytm_auth.py) |           | (paytm_adapter.py)|           | (paytm_adapter.py)|
+------------------+           +-------------------+           +-------------------+
         |                               |                               |
         | PMClient singleton            | WebSocketClient (Mode 63)     | PMClient OMS
         v                               v                               v
+-----------------------------------------------------------------------------------+
|                     Official Paytm Money pyPMClient SDK                           |
|                      (https://github.com/paytmmoney/pyPMClient)                    |
+-----------------------------------------------------------------------------------+
                                         |
                                         v
+-----------------------------------------------------------------------------------+
|                       Paytm Money Open API & Broadcast Gateway                    |
+-----------------------------------------------------------------------------------+
```

---

## 3. Module Index

| Component | File Path | Role |
| :--- | :--- | :--- |
| **pyPMClient SDK** | `backend/pmClient/` | Bundled, pinned official SDK modules |
| **Centralized Auth** | `backend/app/market_data/paytm_auth.py` | Singleton PMClient, OAuth code exchange, AES-256 encrypted session caching |
| **API Endpoints** | `backend/app/market_data/api_router.py` | `/api/paytm/auth/*` and legacy `/api/broker/paytm/*` routes |
| **Market Data Feeds** | `backend/app/market_data/paytm_adapter.py` | Live quotes, tick normalization, WebSocketClient gateway |
| **Live Quote Poller** | `backend/app/market_data/live_quote_service.py` | `fetch_live_quotes_via_sdk` using `pm.get_live_market_data()` |
| **Security Master** | `backend/app/market_data/paytm_security_master.py` | CSV indexing and canonical identifier mapping across 109,356 securities |
| **Option Chain** | `backend/app/option_chain_engine.py` | Real-time option chains via `pm.get_option_chain()` with theoretical fallback flagging |
| **Historical Data** | `backend/app/market_data/historical/paytm_historical_adapter.py` | Direct authenticated REST Price Chart API (`/data/v1/price-charts/sym`) |
| **Broker Connector** | `backend/app/broker_connectors/paytm_adapter.py` | `PaytmMoneyBrokerAdapter` implementing `BaseBrokerClient` |
| **Safety Guard** | `backend/app/config.py` | Strict `PAYTM_MONEY_LIVE_TRADING_ENABLED=false` enforcement |

---

## 4. Design Tenets & Operational Rules

1. **Rule 1 (Real Market Data Only):**
   - Zero synthetic, randomized, or artificial prices in production.
   - When API feed is inactive, system explicitly reports `DATA_UNAVAILABLE` or theoretical fallback with `is_simulated = True`.

2. **Strict Execution Safety:**
   - Real orders are strictly blocked by default.
   - Live orders require `PAYTM_MONEY_LIVE_TRADING_ENABLED=true` in environment configuration.
   - In paper mode, simulated orders carry `is_simulated: True` and unique `PAPER_PM_` identifiers.
