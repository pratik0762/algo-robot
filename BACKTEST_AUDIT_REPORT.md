# Algo Robot — Backtesting Audit Report (2026-12-01)

**Scope:** legacy engine `backend/app/backtesting_engine.py` (used by `POST /api/backtest/run` for all registered/custom strategies),
its data feed (`MarketDataService` → cached Paytm candles), API, and the Strategy-page Backtest modal.
**Strategy rules were not touched.** Every strategy was executed through the unchanged `strategy_engine.evaluate_strategy`.

## 0. Final status
| Area | Status |
|---|---|
| Engine mechanics (entry/exit/stop/target/charges/P&L/metrics) | **PASS** — 6,068 / 6,068 trades independently re-derived from raw candles with 0 mismatches (+ 11 unit tests) |
| Frontend ↔ backend result match | **PASS** (EMA 9/21, 15m, 5 symbols: UI 11 trades / ₹11,690.82 / 45.45 % / PF 1.31 / DD 3.2 % / charges ₹2,796.74 = API) |
| Reproducibility | **PASS** (two identical API runs → identical trades and capital) |
| Look-ahead | **PASS for the engine** (closed-candle prefix only, closed HTF only, next-bar-open entry). Internal indicator code of each strategy only receives that prefix |
| Historical data authenticity | **BLOCKED / PARTIALLY VERIFIED** — Paytm historical API returns 403 (token expired); only the cached Paytm candles could be checked (internally consistent, but short and ~2 weeks stale) |
| Statistical validity of results | **FAIL (data-limited)** — intraday history is 1 week (5m 7 days, 15m 125 bars ≈ 5 days, 1H ≈ 148 bars, 1D ≈ 127 bars). No trend/sideways/volatility regime coverage is possible |
| Chrome historical-chart comparison | **PARTIALLY VERIFIED** — trades verified against the same cached candles the chart uses (HDFCBANK trade shown below); the on-screen chart with indicator overlays and trade markers was **NOT TESTED** |
| Strategy-config vs execution parity | **PARTIALLY VERIFIED** — see §3 |
| Exports (CSV/Excel) | **NOT TESTED** (UI has a CSV button; the file was not downloaded/compared) |
| Brokerage rates vs Paytm's real schedule | **NOT TESTED** (model is an NSE intraday approximation; unchanged) |

## 1. Bugs found in the backtest engine
| ID | Sev | Finding (evidence) | Fix |
|---|---|---|---|
| BT-1 | High | **Symbols were simulated one after another**, so capital, position sizing, equity curve and drawdown were order-dependent and sized on *future* P&L of previously processed symbols (e.g. rsi_reversal 1D "max DD 85 %") | One chronological timeline across all symbols with one shared realised capital |
| BT-2 | High | **Entry at a price that never traded**: entry used the strategy's computed level; 41 of 3,107 trades entered outside the signal bar's range (e.g. BHARTIARTL entry 2117.21 vs bar high 2116.10) | Entry = next candle open + slippage; signal skipped if that open is already beyond stop / T1 (`skipped_gap_signals`) |
| BT-3 | Medium | **Target exits priced at a level the bar never reached** when the bar gapped through (e.g. ITC 1H exit 286.07, bar low 286.70; SELL ONGC exit 228.4 vs bar high 227.71) — 19 trades | Limit fill = better of open/target; stop fill = worse of open/stop (unchanged) |
| BT-4 | High | **History truncated to the last 200 bars** (`limit=200`) — 5m series lost 40 % of cached data; HTF limited to 300 | Full cached series used |
| BT-5 | Medium | Equity curve started at `now − 30 days` (fabricated timestamp) and per-bar timestamp fell back to wall-clock | First candle timestamp; per-bar timestamps from candles only |
| BT-6 | Medium | Flat zero-volume placeholder bars (15 series), bars at/after 15:30, invalid index timestamps (BANKNIFTY series) and duplicates were simulated | Dropped and counted in `data_provenance.candles_dropped`; never interpolated |
| BT-7 | Medium | Profit factor used **gross** P&L of net-winning trades; break-even trades counted as losses; "risk_reward" = avg win/avg loss | PF on net P&L (gross PF also reported), separate break-even count |
| BT-8 | Medium | Sharpe/Sortino annualised per-trade returns with √252 | Computed on daily P&L only when ≥ 20 trading days, otherwise 0 with an explicit note |
| BT-9 | Low | Monthly breakdown bucketed by entry month; no R-multiple, signal time, slippage cost, expectancy, largest win/loss, daily/weekly/yearly P&L | Added (`period_pnl`, `r_multiple`, `slippage_cost`, `signal_time`, `exchange`, `timeframe`, …) |
| BT-10 | Info | Registry lists 6 strategies + "all", but Supertrend / MACD / Bollinger exist in `strategy_engine` and on the Strategy page without being registered | Backtested explicitly; **needs a decision** (see §3) |

Files: `backend/app/backtesting_engine.py` (`BacktestingEngine.run_backtest`, `_prepare_candles`, `_calculate_metrics`, `_period_pnl`, `_compute_monthly_breakdown`), `backend/tests/test_backtest_engine_accuracy.py` (new).
**Unchanged by design:** charge model (`TransactionCostModel`), strategy rules, Paytm data layer.

## 2. Historical data verification (cached Paytm candles, 193 series)
- Series: 5m 16, 15m 71, 1H 34, 1D 72. Ranges: 5m 2026-11-06 → 11-17; 15m 11-09 → 11-16; 1H to 11-13; 1D 127 bars to 11-13. **Latest data is ≥ 2 weeks old.**
- OHLC integrity: 0 violations (`low ≤ open/close ≤ high`), 0 duplicates, 0 unordered, 0 non-positive prices.
- Issues: 15 flat zero-volume bars, 1 bar at 15:30, 7 series (BANKNIFTY et al.) with invalid timestamps → excluded.
- Gaps / holidays / corporate-action adjustment: **not assessed** (history too short to contain a corporate action; missing-bar counts not computed).
- Source authenticity can only be asserted from file provenance (`PAYTM_NSE_*` caches); live Paytm re-fetch is blocked (HTTP 403).

## 3. Strategy configuration parity
- The 6 registered strategies run through `evaluate_strategy` identically in live signals and backtests (same function).
- `ema_cross` is stored as a *custom* strategy with empty `condition_rules`; its backtest therefore uses the built-in EMA implementation, not builder rules — **consistent, but the saved builder config contains no conditions to compare**.
- `breakout_52w` produced **0 trades on every timeframe**: it needs ~52 weeks of daily history and only ~127 daily bars are cached → data-limited, not a silent rule drop. `ema_9_21_pullback` needs 5m/15m/1H, so 1D = 0 by design. `all` is a meta id (0 trades).
- The Strategy page shows hard-coded marketing "win rates" (e.g. 74 %, 71 %) that no backtest supports — **FAIL**, not changed; please confirm whether to remove them.
- Not checked: whether the 3 unregistered strategies' page text matches their `strategy_engine` branches; the SMC_/QUANT_ engine in `backend/app/backtesting/engine.py` (no registered strategy routes to it) — **NOT TESTED**.

## 4. Execution assumptions (disclosed)
Signals on closed bars; next-bar-open market entry + 0.05 % slippage each side; stop assumed first if stop and target are in the same bar (no finer data); stops fill at worse of open/stop, targets at better of open/target; risk 1.5 % of **realised** capital per trade, unlimited concurrent positions and no margin cap (so many simultaneous positions inflate drawdowns on 69-symbol runs); charges = ₹20/0.03 % brokerage, STT 0.025 % sell, NSE 0.00325 %, GST 18 %, SEBI, stamp 0.003 % buy; open trades are force-closed at the last cached bar (`CLOSED_AT_SERIES_END`, 13.4 % of trades — an artefact of the short history).

## 5. Independent verification evidence
- Script re-derived, for **every** trade: entry bar, entry price (= open·(1±slip)), SL/T first-touch exit bar and reason, exit price, gross P&L, charges, net P&L, R-multiple, chronological exit order, final capital, win rate, profit factor, max drawdown, total charges → **0 mismatches in 6,068 trades**. Caveat: it encodes the same disclosed execution model, so it proves implementation correctness, not that the model matches a real broker.
- Worked example (HDFCBANK, EMA 9/21, 15m): signal bar 2026-11-09 10:45 (O786.20 H789.50 L786.20 C788.65) → entry bar 11:00 open 788.85 → fill 789.24 (+0.05 % slip), SL 779.19, T1 807.57. Lowest low before exit 788.50, highest high 801.90 (no level touched). Exit bar 2026-11-11 09:15 (O810.10 H813.70 L805.70) high ≥ 807.57 and open > target → limit fills at open 810.10 → 809.69 after slippage; qty 746 = ⌊500,000·1.5 % / 10.05⌋; gross ₹15,255.70, charges ₹262.81, net ₹14,992.89 = 2.0 R. ✔ matches API and UI row BT-HDFCBANK-1.
- Tests: `pytest` → 237 passed, 2 failed (same two data-dependent failures as before, unrelated: `test_stage6_endpoint_symbol_resolution_non_404`, `test_canonical_universe_mapping`).

## 6. Results (after fixes) — full matrix: 9 strategies × 4 timeframes, 40 cells, 6,068 trades
Universe per timeframe: every cached symbol with ≥ 30 valid bars (5m: 16, 15m: 69, 1H: 32, 1D: 69). Nothing skipped silently; zero-trade cells are listed.
**Do not read these as strategy quality**: 1 week of intraday data, one regime, 13.4 % forced exits.
Whole-book net profit factor = 0.90.

### Strategy × timeframe
| Strategy | TF | Symbols | Trades | Win % | Net P&L (₹) | PF (net) | Max DD % | Charges (₹) | Slippage (₹) | Expectancy (₹) | Avg R | Max W/L streak |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| ema_9_21_pullback | 5m | 16 | 0 | 0.0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0/0 |
| ema_9_21_pullback | 15m | 69 | 21 | 23.81 | -90,702 | 0.35 | 19.56 | 13,767 | 35,643 | -4,319 | -0.63 | 2/7 |
| ema_9_21_pullback | 1H | 32 | 19 | 21.05 | -60,136 | 0.65 | 23.04 | 9,662 | 24,497 | -3,165 | -0.39 | 1/8 |
| ema_9_21_pullback | 1D | 69 | 0 | 0.0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0/0 |
| ema_cross | 5m | 16 | 0 | 0.0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0/0 |
| ema_cross | 15m | 69 | 72 | 48.61 | 62,405 | 1.22 | 18.29 | 19,608 | 45,239 | 867 | 0.14 | 4/12 |
| ema_cross | 1H | 32 | 113 | 38.05 | -5,514 | 0.99 | 36.81 | 20,821 | 43,254 | -49 | 0.04 | 6/13 |
| ema_cross | 1D | 69 | 0 | 0.0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0/0 |
| breakout_52w | 5m | 16 | 0 | 0.0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0/0 |
| breakout_52w | 15m | 69 | 0 | 0.0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0/0 |
| breakout_52w | 1H | 32 | 0 | 0.0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0/0 |
| breakout_52w | 1D | 69 | 0 | 0.0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0/0 |
| rsi_reversal | 5m | 16 | 68 | 42.65 | -25,423 | 0.91 | 24.53 | 16,117 | 35,974 | -374 | -0.04 | 4/6 |
| rsi_reversal | 15m | 69 | 239 | 32.64 | -384,784 | 0.4 | 80.7 | 34,809 | 65,649 | -1,610 | -0.3 | 10/26 |
| rsi_reversal | 1H | 32 | 303 | 32.34 | -327,930 | 0.7 | 76.06 | 46,069 | 88,874 | -1,082 | -0.22 | 7/20 |
| rsi_reversal | 1D | 69 | 825 | 31.39 | -444,526 | 0.72 | 93.93 | 62,407 | 86,799 | -539 | -0.14 | 11/28 |
| volume_momentum | 5m | 16 | 54 | 35.19 | -50,535 | 0.8 | 17.31 | 13,151 | 29,514 | -936 | -0.11 | 3/8 |
| volume_momentum | 15m | 69 | 174 | 39.08 | -89,267 | 0.86 | 36.29 | 35,003 | 74,724 | -513 | -0.09 | 4/13 |
| volume_momentum | 1H | 32 | 209 | 42.58 | 115,252 | 1.12 | 15.43 | 38,597 | 80,170 | 551 | 0.07 | 11/7 |
| volume_momentum | 1D | 69 | 688 | 33.14 | -282,742 | 0.84 | 78.44 | 71,272 | 108,807 | -411 | -0.08 | 14/21 |
| supply_demand_choch | 5m | 16 | 70 | 41.43 | -7,133 | 0.98 | 20.4 | 27,484 | 67,352 | -102 | -0.01 | 5/6 |
| supply_demand_choch | 15m | 69 | 138 | 36.96 | -209,343 | 0.6 | 53.19 | 28,958 | 62,585 | -1,517 | -0.25 | 7/14 |
| supply_demand_choch | 1H | 32 | 87 | 41.38 | 19,339 | 1.06 | 16.05 | 12,208 | 22,649 | 222 | 0.05 | 5/8 |
| supply_demand_choch | 1D | 69 | 78 | 43.59 | 64,037 | 1.22 | 24.34 | 6,762 | 8,851 | 821 | 0.11 | 5/14 |
| supertrend | 5m | 16 | 50 | 46.0 | 41,935 | 1.2 | 21.06 | 12,669 | 28,654 | 839 | 0.16 | 8/11 |
| supertrend | 15m | 69 | 171 | 47.37 | 289,992 | 1.43 | 17.68 | 44,481 | 101,453 | 1,696 | 0.21 | 15/8 |
| supertrend | 1H | 32 | 245 | 40.0 | 63,723 | 1.06 | 44.71 | 40,303 | 80,209 | 260 | 0.08 | 8/15 |
| supertrend | 1D | 69 | 1168 | 35.02 | -401,575 | 0.89 | 83.96 | 135,151 | 226,238 | -344 | -0.06 | 10/26 |
| macd_cross | 5m | 16 | 64 | 35.94 | -110,600 | 0.63 | 27.0 | 14,904 | 33,148 | -1,728 | -0.25 | 7/6 |
| macd_cross | 15m | 69 | 170 | 40.59 | -50,869 | 0.91 | 37.87 | 34,559 | 73,993 | -299 | -0.01 | 8/22 |
| macd_cross | 1H | 32 | 144 | 39.58 | 23,498 | 1.04 | 23.52 | 23,880 | 47,695 | 163 | 0.04 | 5/10 |
| macd_cross | 1D | 69 | 418 | 32.3 | -260,536 | 0.8 | 70.23 | 47,611 | 77,711 | -623 | -0.1 | 7/12 |
| bollinger_squeeze | 5m | 16 | 54 | 31.48 | -118,638 | 0.54 | 30.6 | 12,675 | 28,277 | -2,197 | -0.32 | 4/9 |
| bollinger_squeeze | 15m | 69 | 116 | 43.97 | -49,905 | 0.88 | 25.08 | 24,801 | 53,921 | -430 | -0.05 | 9/10 |
| bollinger_squeeze | 1H | 32 | 80 | 35.0 | -69,943 | 0.82 | 34.18 | 12,331 | 23,890 | -874 | -0.1 | 5/15 |
| bollinger_squeeze | 1D | 69 | 230 | 38.7 | 276,303 | 1.26 | 30.87 | 37,839 | 75,024 | 1,201 | 0.19 | 9/13 |

### Before vs after (6 registered strategies)
| Strategy | TF | Trades before → after | Net P&L before → after (₹) | Max DD % before → after |
|---|---|---|---|---|
| ema_9_21_pullback | 5m | 0 → 0 | 0 → 0 | 0.0 → 0 |
| ema_9_21_pullback | 15m | 21 → 21 | -101,205 → -90,702 | 20.24 → 19.56 |
| ema_9_21_pullback | 1H | 20 → 19 | -108,197 → -60,136 | 23.63 → 23.04 |
| ema_9_21_pullback | 1D | 0 → 0 | 0 → 0 | 0.0 → 0 |
| ema_cross | 5m | 0 → 0 | 0 → 0 | 0.0 → 0 |
| ema_cross | 15m | 72 → 72 | 74,914 → 62,405 | 8.07 → 18.29 |
| ema_cross | 1H | 114 → 113 | 8,745 → -5,514 | 19.34 → 36.81 |
| ema_cross | 1D | 0 → 0 | 0 → 0 | 0.0 → 0 |
| breakout_52w | 5m | 0 → 0 | 0 → 0 | 0.0 → 0 |
| breakout_52w | 15m | 0 → 0 | 0 → 0 | 0.0 → 0 |
| breakout_52w | 1H | 0 → 0 | 0 → 0 | 0.0 → 0 |
| breakout_52w | 1D | 0 → 0 | 0 → 0 | 0.0 → 0 |
| rsi_reversal | 5m | 39 → 68 | -12,504 → -25,423 | 9.63 → 24.53 |
| rsi_reversal | 15m | 240 → 239 | -333,457 → -384,784 | 68.42 → 80.7 |
| rsi_reversal | 1H | 304 → 303 | -328,165 → -327,930 | 66.02 → 76.06 |
| rsi_reversal | 1D | 831 → 825 | -417,982 → -444,526 | 85.44 → 93.93 |
| volume_momentum | 5m | 37 → 54 | -126,508 → -50,535 | 28.7 → 17.31 |
| volume_momentum | 15m | 174 → 174 | -121,631 → -89,267 | 26.31 → 36.29 |
| volume_momentum | 1H | 209 → 209 | 95,246 → 115,252 | 26.63 → 15.43 |
| volume_momentum | 1D | 691 → 688 | -326,258 → -282,742 | 73.45 → 78.44 |
| supply_demand_choch | 5m | 52 → 70 | -114,881 → -7,133 | 22.98 → 20.4 |
| supply_demand_choch | 15m | 138 → 138 | -184,282 → -209,343 | 37.57 → 53.19 |
| supply_demand_choch | 1H | 87 → 87 | 16,937 → 19,339 | 18.26 → 16.05 |
| supply_demand_choch | 1D | 78 → 78 | 52,011 → 64,037 | 13.15 → 24.34 |

### Strategy-wise
| Strategy | Trades | Win % | Net P&L (₹) | Charges (₹) |
|---|---|---|---|---|
| ema_cross | 185 | 42.2 | 56,891 | 40,429 |
| bollinger_squeeze | 480 | 38.5 | 37,818 | 87,647 |
| supertrend | 1634 | 37.4 | -5,925 | 232,604 |
| supply_demand_choch | 373 | 40.2 | -133,101 | 75,412 |
| ema_9_21_pullback | 40 | 22.5 | -150,838 | 23,429 |
| volume_momentum | 1125 | 35.9 | -307,292 | 158,023 |
| macd_cross | 796 | 35.7 | -398,507 | 120,954 |
| rsi_reversal | 1435 | 32.3 | -1,182,662 | 159,403 |

### Timeframe-wise
| Timeframe | Trades | Win % | Net P&L (₹) | Charges (₹) |
|---|---|---|---|---|
| 15m | 1101 | 39.8 | -522,473 | 235,986 |
| 1D | 3407 | 33.9 | -1,049,039 | 361,042 |
| 1H | 1200 | 37.8 | -241,710 | 203,872 |
| 5m | 360 | 38.9 | -270,395 | 97,001 |

### Long vs short
| Direction | Trades | Win % | Net P&L (₹) | Charges (₹) |
|---|---|---|---|---|
| Long (BUY) | 3175 | 36.9 | 230,991 | 461,569 |
| Short (SELL) | 2893 | 35.1 | -2,314,608 | 436,331 |

### Entry-hour (session) performance
| Entry hour | Trades | Win % | Net P&L (₹) | Charges (₹) |
|---|---|---|---|---|
| 09:00 IST | 3853 | 34.2 | -1,783,488 | 454,278 |
| 10:00 IST | 346 | 39.9 | -103,509 | 60,232 |
| 11:00 IST | 596 | 40.3 | -9,913 | 112,985 |
| 12:00 IST | 380 | 38.9 | -25,933 | 78,315 |
| 13:00 IST | 239 | 37.7 | -142,118 | 49,042 |
| 14:00 IST | 393 | 41.5 | 260,328 | 86,887 |
| 15:00 IST | 261 | 34.5 | -278,983 | 56,161 |

### Exit reasons
| Exit reason | Trades | Win % | Net P&L (₹) | Charges (₹) |
|---|---|---|---|---|
| TARGET_1_HIT | 1598 | 99.9 | 14,866,833 | 219,483 |
| TARGET_2_HIT | 106 | 100.0 | 1,637,566 | 14,114 |
| CLOSED_AT_SERIES_END | 811 | 59.4 | 887,735 | 132,491 |
| STOP_LOSS_HIT | 3553 | 0.0 | -19,475,751 | 531,812 |

### Instrument-wise: best 10 of 69
| Instrument | Trades | Win % | Net P&L (₹) | Charges (₹) |
|---|---|---|---|---|
| TITAN | 97 | 48.5 | 252,119 | 15,358 |
| MAPMYINDIA | 132 | 38.6 | 152,813 | 18,981 |
| DIXON | 132 | 41.7 | 122,281 | 20,578 |
| TATAMOTORS | 77 | 35.1 | 117,793 | 9,920 |
| TRENT | 141 | 45.4 | 115,784 | 25,740 |
| LT | 91 | 44.0 | 110,208 | 14,565 |
| KOTAKBANK | 61 | 50.8 | 101,173 | 8,065 |
| HINDALCO | 64 | 32.8 | 99,598 | 8,420 |
| ICICIBANK | 92 | 45.7 | 92,371 | 17,378 |
| POLYCAB | 127 | 41.7 | 91,230 | 20,721 |

### Instrument-wise: worst 10
| Instrument | Trades | Win % | Net P&L (₹) | Charges (₹) |
|---|---|---|---|---|
| ADANIPORTS | 70 | 27.1 | -127,631 | 8,950 |
| BRITANNIA | 59 | 20.3 | -158,107 | 7,341 |
| COALINDIA | 51 | 15.7 | -133,832 | 6,331 |
| COFORGE | 144 | 30.6 | -225,143 | 22,509 |
| CYIENT | 158 | 26.6 | -374,827 | 23,900 |
| INFY | 124 | 29.0 | -328,652 | 20,567 |
| KAYNES | 139 | 30.2 | -137,434 | 19,524 |
| PERSISTENT | 123 | 30.9 | -301,522 | 20,815 |
| SUNPHARMA | 94 | 31.9 | -146,282 | 14,643 |
| TEJASNET | 141 | 29.8 | -231,597 | 20,620 |

## 7. Remaining errors and limitations
1. **Live Paytm data blocked** (403 historical / 401 REST): re-login on the Broker page, then re-run a longer fetch; the whole results section must be regenerated on ≥ 1 year of history before any strategy is judged.
2. No equity/drawdown PNG charts or monthly heat-map produced (matplotlib not installed); the equity curve, monthly breakdown and `period_pnl` (daily/weekly/monthly/yearly) are in the API response and the equity curve renders in the modal.
3. Full 6,068-trade ledger: `backtest_audit/trade_ledger_after.csv` (generated from the same run; the UI export was not compared).
4. The modal does not yet show the new fields (signal time, R-multiple, slippage cost, break-even count).
5. Shared-capital model has no margin/concurrency cap.
6. Stop-vs-target same-bar ambiguity resolved conservatively; no 1-minute data exists to refine it.
7. Walk-forward endpoint, optimizer (`strategy_optimizer.py`) and multi-leg options backtest were not re-verified (they call this engine, so their numbers changed with the fixes).
