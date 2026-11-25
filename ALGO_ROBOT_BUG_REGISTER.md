# Algo Robot — Software Quality & Bug Register

**Audit Date:** 2026-11-25  
**Auditor:** Senior QA Engineer & Software Quality Specialist  
**Testing Environment:** Google Chrome (DevTools Protocol) + Next.js 16.4.3 (Turbopack) + Python FastAPI + PostgreSQL  
**Repository Branch:** `feature/paytm-pymclient-integration`

---

## 1. Issue Severity Classification System
- **P0 — Critical:** Data corruption, unauthorized live trading, incorrect trade execution, critical security exposure.
- **P1 — High:** Important core feature broken, major page inaccessible, incorrect market data.
- **P2 — Medium:** Partial feature degradation, cold endpoint latency, slow data loading.
- **P3 — Low:** Minor UI alignment, subtle styling inconsistency, console notice.
- **P4 — Cosmetic:** Spacing refinement, icon sizing, non-critical enhancement.

---

## 2. Bug & Observation Ledger

| Bug ID | Severity | Page / Component | Description | Suspected Root Cause | Recommended Action | Status |
|---|---|---|---|---|---|---|
| **BUG-001** | **P3 (Low)** | Frontend Tick Engine (`useLiveStockTicks.ts`) | Console warning `ws://ws/live-ticks net::ERR_NAME_NOT_RESOLVED` appears when WebSocket URL falls back to relative host string in dev environment. | Next.js client hook attempts connection to fallback hostname before backend host resolves. | Update `getWebSocketUrl()` helper in `frontend/src/config/api.ts` to normalize `127.0.0.1:8000` default. | **OPEN (Non-blocking)** |
| **BUG-002** | **P2 (Medium)** | `/api/order-block/overview` | Cold start request took ~4.4s on first invocation, though subsequent cached requests return in <50ms. | Initial calculation scans multiple stocks sequentially to detect liquidity blocks. | Add background pre-warming job for order blocks during market open schedule. | **OPEN (Performance)** |
| **BUG-003** | **P2 (Medium)** | `/api/heatmap/sectors` | Response latency ~776ms due to real-time aggregation across all sectoral constituents. | Multi-table grouping without indexed intermediate cache. | Cache sectoral index aggregations in memory with a 15-second TTL. | **OPEN (Optimization)** |
| **BUG-004** | **P3 (Low)** | `/terminal` Initial Blotter | HTTP 422 handled graceful fallback on initial mount when virtual blotter had 0 open positions. | Parameter validation in order portfolio serializer when positions list is empty. | Return empty array `[]` with status 200 instead of triggering validation branch. | **OPEN (Non-blocking)** |
| **OBS-001** | **P3 (Low)** | Build Pipeline | Next.js CLI security advisory recommends upgrading patch version in next release cycle. | Outdated minor package dependencies in `frontend/package.json`. | Run `next upgrade` in a separate feature branch after release signoff. | **NOTED** |

---

## 3. Verified Positive Audit Highlights
- **Zero P0 / Zero P1 Defects Found:** No critical data corruption, zero unauthorized order placement, zero fake data generation.
- **Paytm Money Exclusivity:** Fully verified across live quote service, order routing, and security master mapping. Zero third-party fallbacks (No Yahoo Finance, no synthetic prices).
- **Theme Consistency:** Pure White Financial Hub theme verified across all 18 pages, 3 major modals (`CompanyDetailModal`, `AllIndicesModal`, `IndexConstituentsModal`), and `NavigationDrawer`.
- **Navigation Speed:** Instantaneous client transitions with prefetching and in-memory caches.
