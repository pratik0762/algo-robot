# PAYTM MONEY PRE-MIGRATION AUDIT REPORT
**Algo Robot Quantitative Trading Platform**  
**Audit Date:** 2026-11-24  
**Primary Objective:** Upgrade and safely replace incomplete/placeholder Paytm Money implementations with official `pyPMClient` Python SDK while strictly preserving PostgreSQL data, existing UI contracts, strategy engines, and zero-synthetic market data principles.

---

## 1. Executive Summary

Algo Robot uses Paytm Money as its exclusive live and historical market-data provider and execution broker. Prior audits identified several placeholder or incomplete implementations:
- `backend/app/broker_connectors/paytm_adapter.py`: Generated simulated order IDs (`PM_<timestamp>`), hardcoded funds (₹250,000), and returned empty lists for orders and positions.
- Previous Yahoo Finance fallbacks in `market_data_service.py` and `tick_engine.py` (now eliminated).
- Previous synthetic price generators in `market_heatmap_engine.py` (now replaced with authentic data).
- The official `pyPMClient` SDK is bundled locally at `backend/pmClient/` and provides official bindings for Authentication, Live Market Data REST Quotes, WebSocket Streaming, Option Chains, Order Management, Positions, and Funds.

This pre-migration audit catalogs all components, contracts, fallback paths, and sets out the safe replacement strategy.

---

## 2. Inventory of Files & Modules Involved

### Core Market Data & Authentication
| File Path | Role | Status / Action Needed |
|:---|:---|:---|
| `backend/pmClient/` | Official pyPMClient SDK codebase | Verified present, imports `PMClient` & `WebSocketClient` cleanly. |
| `backend/app/market_data/paytm_auth.py` | Centralized OAuth & session lifecycle manager | Enhance with centralized singleton `PMClient` instance, validate state anti-CSRF, safe status endpoint. |
| `backend/app/market_data/paytm_db_service.py` | PostgreSQL vaulting for credentials & OAuth states | Verified AES-256-GCM encryption & state expiry. Retain and wire to SDK session persistence. |
| `backend/app/market_data/paytm_adapter.py` | Live WebSocket market data streaming adapter | Integrate `pmClient.WebSocketClient`, normalize ticks to `NormalizedTick`. |
| `backend/app/market_data/live_quote_service.py` | In-memory quote cache & tick dispatcher | Wire to consume official `pm.get_live_market_data()` and SDK WebSocket feeds. |
| `backend/app/market_data/historical/paytm_historical_adapter.py` | Historical OHLCV candle adapter | Verified: Uses official documented `POST /data/v1/price-charts/sym`. pyPMClient has this commented out; retain official REST adapter. |
| `backend/app/market_data/paytm_security_master.py` | Instrument resolution (109,357 records) | Verified: Maps symbols to official Paytm security IDs. |
| `backend/app/market_data/paytm_bulk_downloader.py` | Bulk historical downloader with checkpointing | Verified: Enforces rate-limiting and download statuses. |
| `backend/app/market_data/api_router.py` | Public REST endpoints | Add `/api/paytm/auth/*` routes while preserving `/api/broker/paytm/*`. |

### Execution & OMS
| File Path | Role | Status / Action Needed |
|:---|:---|:---|
| `backend/app/broker_connectors/paytm_adapter.py` | Broker execution client (`PaytmMoneyBrokerAdapter`) | Replace fake orders, hardcoded funds, and empty positions with `pm.*` SDK methods guarded by `PAYTM_MONEY_LIVE_TRADING_ENABLED=false`. |
| `backend/app/broker_connectors/base_broker.py` | Abstract broker interface | Normalize response dictionary contracts. |
| `backend/app/oms/broker_router.py` | OMS order routing gateway | Ensure normalized order submission and rejection handling. |

### Derivatives & Options
| File Path | Role | Status / Action Needed |
|:---|:---|:---|
| `backend/app/derivatives/options_chain_service.py` | Option chain data provider | Upgrade to call `pm.get_option_chain()` and `pm.get_option_chain_config()`. |
| `backend/app/option_chain_engine.py` | Option chain analytics (PCR, Max Pain, Greeks) | Retain mathematical models, feed from verified SDK option chain. |

---

## 3. Discovered Placeholder & Fallback Paths

1. **Broker Execution Placeholder (`backend/app/broker_connectors/paytm_adapter.py`)**:
   - `place_order()` returned hardcoded `"status": "SUBMITTED"` and `order_id = f"PM_{int(time.time()*1000)}"`.
   - `cancel_order()` returned hardcoded `"status": "CANCELLED"`.
   - `get_funds()` returned static ₹2,50,000 cash balance.
   - `get_positions()` and `get_orders()` returned empty lists `[]`.
   - **Resolution:** Bind to `pm.place_order()`, `pm.cancel_order()`, `pm.funds_summary()`, `pm.position()`, and `pm.order_book()`. When `PAYTM_MONEY_LIVE_TRADING_ENABLED=false`, simulate paper order execution locally and clearly mark `is_simulated: True`.

2. **Historical Data pyPMClient SDK Status**:
   - Inspection of `backend/pmClient/pmClient.py` lines 340-356 confirmed that `price_chart_sym` is commented out in pyPMClient.
   - **Resolution:** Per Phase 7 requirements, Algo Robot retains the official direct Paytm Money Price Chart REST API (`POST https://developer.paytmmoney.com/data/v1/price-charts/sym` with `x-jwt-token`), ensuring 100% genuine data access without third-party fallbacks.

3. **External Third-Party Fallbacks**:
   - Yahoo Finance queries in `market_data_service.py` and `tick_engine.py` have been excised.
   - TradingView scanner quote streaming in `tradingview_client.py` has been disabled per Paytm exclusivity rules.
   - Synthetic random variations in `market_heatmap_engine.py` have been eliminated.

---

## 4. Current Authentication & Token Lifecycle Architecture

- **Initiation:** User clicks "Connect Paytm Money" -> Backend calls `paytm_auth_service.get_login_url(state)`.
- **OAuth State:** Backend generates 256-bit state via `create_oauth_state()`, vaults it with TTL (600s) in PostgreSQL table `OAuthState` to prevent CSRF and replay attacks.
- **Paytm Redirect:** User signs in via official Paytm Money merchant login URL.
- **Callback:** Paytm redirects with `request_token` and `state` to `/api/paytm/auth/callback` (or `/api/broker/paytm/callback`).
- **Validation:** State is verified with constant-time lookup and marked `is_used=True`.
- **Token Exchange:** Backend invokes `pm.generate_session(request_token=request_token)` to acquire `access_token`, `public_access_token`, and `read_access_token`.
- **Encryption at Rest:** Tokens and credentials are encrypted using AES-256-GCM via `encryption_service` and vaulted in `BrokerCredential` table.
- **WebSocket Auto-Connect:** On successful authentication, post-auth callbacks awaken `PaytmMoneyMarketDataAdapter` and trigger WebSocket broadcast connection using `public_access_token`.

---

## 5. Security & Risk Controls

1. **Zero Real Orders in Dev/Test:**
   - Environment variable `PAYTM_MONEY_LIVE_TRADING_ENABLED=false` enforced at adapter level.
   - Automated tests strictly mock all broker and market-data responses; no real network calls to trade endpoints occur.
2. **Token Secrecy:**
   - No JWT tokens returned to frontend. Frontend receives status booleans (`authenticated`, `has_access_token`, `websocket_connected`).
   - Logging filters mask API keys, secrets, and JWT tokens (`val[:3] + "..." + val[-3:]`).
3. **Database Safety:**
   - Non-destructive schema migrations only. Existing `Company`, `Instrument`, `HistoricalCandle`, and `BrokerCredential` rows are preserved.

---

## 6. Required Environment Variables

```env
PAYTM_MONEY_API_KEY=your_api_key_here
PAYTM_MONEY_API_SECRET=your_api_secret_here
PAYTM_MONEY_REDIRECT_URI=http://localhost:8000/api/paytm/auth/callback
PAYTM_MONEY_ACCESS_TOKEN=
PAYTM_MONEY_PUBLIC_ACCESS_TOKEN=
PAYTM_MONEY_READ_ACCESS_TOKEN=

PAYTM_MONEY_LIVE_TRADING_ENABLED=false
PAYTM_MONEY_TOKEN_ENCRYPTION_KEY=your_aes256_gcm_hex_key

PAYTM_MONEY_AUTH_STATE_TTL_SECONDS=600
PAYTM_MONEY_WEBSOCKET_AUTO_CONNECT=true
PAYTM_MONEY_WEBSOCKET_RECONNECT=true
PAYTM_MONEY_DATA_MODE=PAYTM_ONLY
```

---

## 7. Migration Plan & Sequence
- **Phase 1:** Clean Git branch and checkpoint commit (`feature/paytm-pymclient-integration`).
- **Phase 2:** Verify pyPMClient imports and requirements.
- **Phase 3 & 4:** Centralize authentication and token vaulting with unified API routes.
- **Phase 5 & 6:** Replace market data quotes with `pm.get_live_market_data()` and WebSocket with `WebSocketClient`.
- **Phase 7 & 8:** Retain verified historical REST adapter and bind option chain to `pm.get_option_chain()`.
- **Phase 9:** Implement genuine pyPMClient execution methods with strict live trading guard.
- **Phase 10 & 11:** Write mock unit tests and update frontend login UI.
- **Phase 12-15:** Final documentation, test runs, and migration delivery report.
