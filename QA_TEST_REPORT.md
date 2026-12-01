# Algo Robot — QA Test Report (2026-12-01, ~13:45–14:10 IST, market open)

Environment: Next.js dev server `localhost:3000`, FastAPI `localhost:8000`, built-in browser pane (not Chrome extension).
**Paytm Money live data is BLOCKED**: stored token is rejected by Paytm REST (`401 Unauthorized`) although
`/api/brokers/paytm/status` reports `CONNECTED`. Re-login on the Broker page is required for any LIVE verification.

## A. Summary (honest scope)
| Item | Count |
|---|---|
| Routes discovered | 18 (`/`, 52-week, broker, chart, companies, company/[symbol], data-center, deals, fii-dii, heatmap, historical-data, indices, news, option-chain, order-block, signals, strategy, terminal) |
| Routes returning HTTP 200 | 18 / 18 (first-hit dev compile 0.7–22 s; warm 0.3–3 s) |
| Routes inspected in browser (text, console, network) | 10 (`/`, signals, strategy, option-chain, broker, order-block, 52-week, chart, companies, data-center) |
| Routes only load-checked | 8 (company/[symbol], deals, fii-dii, heatmap, historical-data, indices, news, terminal) |
| Buttons / controls individually clicked | **Not done systematically** — NOT TESTED beyond page load, the Paper toggle (API) and a backtest run (API) |
| Bugs found / fixed / open | 8 found, 7 fixed, 1 partially fixed; 6 more open (section C) |
| Backend tests | 226 pass, 2 fail (same 2 data-dependent failures as before: `test_stage6_endpoint_symbol_resolution_non_404`, `test_canonical_universe_mapping`) |
| Frontend | `tsc --noEmit` clean |

This is **not** a QA approval: interactive coverage is incomplete and live Paytm data could not be verified.

## B. Page status
| Page | Status | Notes |
|---|---|---|
| `/` Dashboard / Financial Hub | PARTIALLY WORKING | Loads, no console errors after restart. Quotes are STALE DB snapshots (labelled so now). Index ticker comes from NSE client, not Paytm. |
| `/signals` | PARTIALLY WORKING | Loads, 0 active setups (no fresh candles/live feed). |
| `/strategy` | PARTIALLY WORKING | Loads; 404 on `/api/paper-trading/strategies` was a stale backend process, fixed by restart; Paper toggle API verified on/off. Builder modal not click-tested. |
| `/option-chain` | PARTIALLY WORKING | NIFTY chain now DATA_UNAVAILABLE (no live Paytm spot); stocks show THEORETICAL prices with banner. |
| `/broker` | PARTIALLY WORKING | Loads. Default selected broker is ZERODHA while Paytm is listed "Primary". Auth: BLOCKED. |
| `/order-block` | PARTIALLY WORKING | Loads, 0 setups. |
| `/52-week`, `/companies` | PARTIALLY WORKING | Load, no NaN/undefined. Data is the stale snapshot. |
| `/chart` (heat map) | PARTIALLY WORKING | Fixed (B3). 52W High shows 1017.5 < LTP 2322.4 for HDFCBANK (company-data 52W vs snapshot LTP mismatch) — open. |
| `/data-center` | FAIL (minor) | Shows "Market Closed • EOD Snapshots Active" at 13:53 IST while market is OPEN — open. |
| `/company/[symbol]`, `/deals`, `/fii-dii`, `/heatmap`, `/historical-data`, `/indices`, `/news`, `/terminal` | NOT TESTED | HTTP 200 only. |
| Backtesting (API) | PASS (API only) | `/api/backtest/run` ema_cross/15m: 464 candles, 10 trades, 0.6 s. |
| WebSocket `/ws/live-ticks` | BLOCKED | Connects; no live ticks without a Paytm session. |

## C. Bugs
| ID | Sev | Description | Root cause / file | Status |
|---|---|---|---|---|
| B1 | High | Invented bid/ask (LTP ± 0.05) shown as real | `market_data/live_quote_service.py`, `market_data/paytm_adapter.py` | Fixed — 0.0 = unavailable, UI shows N/A; retested via API + browser |
| B2 | High | Option chain fabricated OI / volume / bid-ask / build-up (sine curves), hard-coded spot 23850, **expired expiry** default | `option_chain_engine.py` `build_option_chain` | Fixed — OI etc. 0/"N/A", PCR/max-pain N/A, index chain empty when no live spot, expired expiries dropped, "THEORETICAL — NOT LIVE" banner (`option-chain/page.tsx`). 2 tests that encoded the old behaviour were updated |
| B3 | High | `/chart` shipped hard-coded fake prices (e.g. HDFCBANK 810.75) shown during load/failure | `chart/page.tsx` `FALLBACK_SECTORS` | Fixed — removed; empty state instead |
| B4 | High | Formula-seeded / fixture DB quotes served as "EOD · PAYTM_MONEY" (seed uses `ltp×1.35` 52W, fixture RELIANCE 1369.50); 10 of 13 sampled symbols disagree with Paytm candle closes by >10% (e.g. HDFCBANK 2322 vs candle ~800) | `seed_all_india_universe.py`, `LiveQuoteService.hydrate_initial_quotes`, `tick_engine._init_stocks` | **Partially fixed** — hydrated rows now STALE/`DB_SNAPSHOT`, seed-signature rows skipped, 52W no longer invented, persisted cache trusted only if tick-stamped. The stored *values* remain unverifiable until a live Paytm refresh |
| B5 | Medium | pytest runs wrote fixture ticks into the real `live_quotes_cache.json` | no test isolation | Fixed — `ALGO_LIVE_QUOTES_CACHE_FILE` override + `tests/conftest.py` |
| B6 | Medium | Cards said "LIVE TICK PRICE" whenever market hours, regardless of data status | `app/page.tsx` | Fixed — label from `data_status` (LIVE / SNAPSHOT / UNAVAILABLE) |
| B7 | Low | REST-poll wall-clock shown as `last_tick_time` | `live_quote_service.process_tick` | Fixed — blank for REST |
| B8 | Medium | `/strategy` 404 + paper toggle dead | backend process predated new endpoints | Fixed by restart (retested: toggle on/off OK) |

Open (not fixed, evidence in this session):
1. **Paytm status lies**: `/api/brokers/paytm/status` = CONNECTED/authenticated while REST returns 401. Needs a token-validity probe.
2. `/data-center` market-session banner wrong while open.
3. Heat map 52W range inconsistent with LTP.
4. Index ticker / indices page use NSE client (non-Paytm); GIFT NIFTY from TradingView; news from NSE.
5. `seed_all_india_universe.py` still creates formula-based `MarketQuote` rows for new instruments; `backend/algo_robot.db` (test DB) holds fixtures.
6. Broker form defaults to Zerodha; ESLint backlog (227 errors) from earlier audit.

## D. Performance (measured)
- Backend (127.0.0.1): `/api/health` 3 ms, `/api/indices` 24 ms, `/api/trade-signals` 126 ms, backtest run 598 ms.
- Next proxy `/api/trade-signals`: 31–125 ms. Using the hostname `localhost` from PowerShell adds ~2 s (IPv6 fallback; client-side only, the Next rewrite already targets 127.0.0.1).
- Dev-mode first compile per route 0.7–22 s (`/52-week` 22.6 s, `/company/RELIANCE` 13 s) — dev only.
- Dashboard issues ~9 `companies?index=` requests at load and repeated `trade-signals` polling; each request doubles in dev (React StrictMode). Memory/render profiling: NOT TESTED.

## E. Files changed this round (uncommitted)
`backend/app/market_data/live_quote_service.py`, `market_data/paytm_adapter.py`, `option_chain_engine.py`, `tick_engine.py`,
`backend/tests/conftest.py` (new), `tests/test_paytm_option_chain_universe.py`, `tests/test_phase5_derivatives.py`,
`frontend/src/app/page.tsx`, `src/app/chart/page.tsx`, `src/app/option-chain/page.tsx`, `src/hooks/useLiveStockTicks.ts`.
