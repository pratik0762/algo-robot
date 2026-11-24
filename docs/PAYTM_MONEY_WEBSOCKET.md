# Paytm Money WebSocket Streaming Architecture

## 1. Overview
Real-time market data streaming is provided through Paytm Money broadcast WebSocket servers (`developer-ws.paytmmoney.com`).

Algo Robot integrates both:
1. The official `pmClient.WebSocketClient` streaming wrapper.
2. Direct asyncio WebSocket client (`PaytmMoneyMarketDataAdapter`) for ultra-low-latency tick ingestion, packet unpacking, and event loop integration.

---

## 2. Subscription Modes & Preference Keys

Paytm Money WebSocket protocols require subscription preference strings formatted as:
```
{EXCHANGE}:{SECURITY_ID}:{SCRIP_TYPE}
```
Example: `NSE:2885:EQUITY` or `NSE:26000:INDEX`.

Streaming modes supported:
- **Mode 61 (LTP):** Last traded price, change, and trade timestamp.
- **Mode 62 (Quote):** OHLCV, LTP, change, change percentage, 52-week high/low.
- **Mode 63 (Full Depth):** Top 5 bids/asks with depth queues, open interest, VWAP, circuit limits.

---

## 3. Tick Normalization Pipeline

Raw binary and JSON tick dictionaries emitted from WebSocket streams are normalized into the platform's standard `NormalizedTick` model:

```python
NormalizedTick(
    symbol=canonical_symbol,
    exchange=exchange,
    instrument_token=security_id,
    ltp=last_price,
    change=change_absolute,
    percent_change=change_percent,
    open=open_price,
    high=high_price,
    low=low_price,
    close=prev_close,
    volume=volume_traded,
    bid=top_bid,
    ask=top_ask,
    bid_qty=top_bid_qty,
    ask_qty=top_ask_qty,
    oi=open_interest,
    timestamp=packet_timestamp,
    feed_source="PAYTM_MONEY_PYPMCLIENT_WS"
)
```

Ticks are subsequently broadcast across internal event queues to strategy runners, order-block calculation engines, and client WebSockets.
