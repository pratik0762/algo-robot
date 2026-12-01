# Algo Robot — Audit & Optimization Report (Pass 1, partial)

Date: 2026-12-01. Branch: `feature/paytm-pymclient-integration`. Nothing was committed or reset; the user's pre-existing uncommitted changes (6 source files + data caches) were left untouched.

## A. Executive Summary
This was a **partial first pass**, not the full 13-phase programme. Completed: baseline checks, static analysis, fixes for confirmed crash bugs, removal of fabricated data in two places, unused-import cleanup, stale-test repair, and a first security scan. **Not completed:** browser testing of every page, PostgreSQL index/migration work, WebSocket lifecycle review, before/after performance benchmarks, dead-component removal, React-compiler lint fixes, indicator/backtest look-ahead verification. The project must not be called bug-free.

## B. Errors Found and Fixed
| File | Error | Root cause | Solution | Status |
|---|---|---|---|---|
| backend/app/strategies/smc_strategies.py:503,527 | `NameError: curr_upper1 / curr_lower1` in VWAP mean-reversion target 2 | Typo: variables never defined (arrays are `upper1`/`lower1`) | Use `upper1[-1]` / `lower1[-1]` (the evident intent; rules unchanged) | Fixed, import-checked only (no dedicated test) |
| backend/app/main.py:1754, 3192 | Undefined `Session`, `datetime`, `timezone` (`/api/companies/{symbol}` annotation, `/api/notifications/test-webhook` crash) | Missing imports | Added imports | Fixed |
| backend/app/option_chain_engine.py:62 | `threading` used before import; `FO_UNIVERSE_LOCK` was always `None` | Import placed after use, `globals()` guard | Moved import to top, lock always created | Fixed |
| frontend/src/components/NseChartSignalModal.tsx | Fabricated candles/indicators (`Math.random`) shown when chart API failed | Synthetic fallback violates Paytm-only rule | Removed; shows explicit "UNAVAILABLE"/possibly STALE message | Fixed (tsc + build pass; not browser-tested) |
| backend/app/tick_engine.py:482,140,354 | Random volume at init; invented GIFT-Nifty volume default 3,480,000 | Placeholder values | Set to 0 until a genuine tick arrives | Fixed |
| tests/test_historical_market_data.py, tests/test_paytm_historical.py | Stale asserts (`INCOMPLETE_DATA` vs current `INSUFFICIENT_DATA`; hard-coded TCS price > 3000) | Test/contract drift | Accept both status values; assert price > 0 | Fixed |

## C. Dead / Duplicate Code Removed
- 190 unused imports removed across backend/app via `ruff --fix` (F401/F541), excluding `__init__.py` and the user's 5 uncommitted backend files. Full test suite re-run afterwards (no regressions).
- Unused `round2` helper removed from NseChartSignalModal.tsx.
- **No files, components, endpoints or dependencies were deleted.** Dead-component analysis was not done.

## D. Performance Improvements
Not measured. No benchmarks were run, so no improvement is claimed.

## E. Backend Improvements
Only the fixes above. Not reviewed: async/blocking I/O, WebSocket lifecycle, PostgreSQL pooling/indexes (default engine uses `pool_pre_ping` only; local DB is SQLite `algo_robot.db`), migrations.

## F. Frontend Improvements
Production build succeeds (20 routes). Bundle-size, virtualization, code-splitting work not done.

## G. Trading Accuracy Validation
Not done beyond the existing test suite (indicators/strategies/backtest/paper tests pass: see I). Look-ahead-bias and SL/target consistency review remain outstanding.

## H. Security Findings
- **`nginx/ssl/server.key` (a PEM private key) is tracked in git** (commit 8f23862). If it is a placeholder, remove it from the repo; if it was ever used for a real host, rotate it. Not changed (needs your decision).
- Bandit (high severity): only weak MD5 use in `news_engine.py:531` (cache key, low risk).
- No hard-coded API keys/tokens found by pattern scan; `.env` files not tracked (only `.env.example` files).
- CORS uses `allow_credentials=True` with an explicit origin list (not reviewed in depth).
- `npm`/Next.js 16.4.3 reports a known security advisory on build; recommended upgrade not applied (not requested). Run `npm audit` / upgrade deliberately.
- Python dependency audit (`pip-audit`) not run.

## I. Testing Results
| Test | Result | Details |
|---|---|---|
| `tsc --noEmit` | Pass | 0 errors, before and after |
| `next build` | Pass | 20 routes (warns about Next.js advisory) |
| ESLint | **Fail** (unchanged) | 227 errors / 459 warnings: 151 `no-explicit-any`, 56 `set-state-in-effect`, ~20 other; not fixed (stylistic/React-Compiler rules, high regression risk) |
| Ruff F-rules (backend) | Improved | F401 197→10 (remaining in user's uncommitted files), F821 6→0 |
| pytest (backend, `.venv`) | 215 pass / 2 fail | Baseline was 212 / 5. Remaining failures are data-dependent: `test_canonical_universe_mapping` (universe has 158 instruments, test expects >8000) and `test_stage6_endpoint_symbol_resolution_non_404` (COMP_20MICRONS missing from canonical universe). They need the full Paytm security-master download; not faked. |
| Browser/page testing | Not run | |
| WebSocket/DB integration | Not run beyond existing tests | |

## J. Remaining Issues
1. **Non-Paytm source:** `tradingview_client.py` streams GIFT Nifty from TradingView; `news_engine.py` calls nseindia.com APIs. These conflict with the "Paytm exclusive" rule (Paytm may not offer GIFT Nifty). Needs your decision.
2. `tick_engine.py` still contains a random-tick simulator, gated off by `DATA_SOURCE_MODE=REAL_ONLY` (default). Also seeds from hard-coded `BASE_EQUITY_PRICES` and a fabricated 52-week fallback (`ltp*1.25/0.80`) when no data exists; `index_constituents_data.py` carries hard-coded `base_price` values. These should be changed to UNAVAILABLE states (needs frontend handling).
3. Unfixed lint classes above; `react-hooks/immutability` (use-before-declare) in `52-week/page.tsx`, `page.tsx`, `PaperOrderModal.tsx`.
4. Duplicate `SessionLocal`/`AVAILABLE_STRATEGIES` re-imports inside functions in `main.py` (harmless).
5. Tracked TLS private key (see H).
6. Python tooling note: the bash `python` on this machine points to a different venv; use `D:\Algo Robot\.venv\Scripts\python.exe` for the project.

## K. Recommendations (priority order)
1. Decide on the committed TLS key and TradingView/NSE sources.
2. Replace remaining placeholder/seeded prices with explicit UNAVAILABLE/STALE states end to end.
3. Add unit tests for `smc_strategies` VWAP mean-reversion and the modal's unavailable state.
4. Run browser testing of all 19 pages and a WebSocket reconnect review.
5. Profile backtesting and DB queries; add PostgreSQL indexes via migrations.
6. Burn down ESLint errors incrementally (`any` types first), then upgrade Next.js.
