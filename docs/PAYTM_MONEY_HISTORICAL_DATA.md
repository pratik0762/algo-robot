# Paytm Money Historical Market Data Architecture

## 1. Overview
Paytm Money Historical Chart Data is consumed via official Price Chart REST API endpoints.

Official Endpoint:
```http
POST https://developer.paytmmoney.com/data/v1/price-charts/sym
```
Header:
```http
x-jwt-token: {accessToken}
```

Request Payload:
```json
{
  "exchange": "NSE",
  "fromDate": "2024-01-01",
  "toDate": "2024-11-20",
  "instType": "EQUITY",
  "interval": "15",
  "symbol": "RELIANCE"
}
```

---

## 2. pyPMClient Status Note
In the official SDK `backend/pmClient/pmClient.py` (lines 340-356), the `price_chart_sym()` method is commented out in upstream repository source code.

Algo Robot maintains an enterprise-grade REST historical adapter (`PaytmHistoricalMarketDataAdapter` in `backend/app/market_data/historical/paytm_historical_adapter.py`) that interacts directly with this authorized endpoint using the active JWT token from centralized `paytm_auth_service`.

---

## 3. Strict Rule 1 Enforcement (No Synthetic Data)
- If the endpoint returns empty candles or error code `DATA_UNAVAILABLE`, the system marks data status as `DATA_UNAVAILABLE`.
- No third-party APIs (Yahoo Finance, TradingView scraping) are consulted.
- No synthetic candle generators or random walk calculations are permitted.
