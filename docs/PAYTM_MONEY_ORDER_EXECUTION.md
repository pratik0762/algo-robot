# Paytm Money Order Execution & Broker Connector

## 1. Overview
The execution connector `PaytmMoneyBrokerAdapter` (`backend/app/broker_connectors/paytm_adapter.py`) integrates order routing and account ledger management with Paytm Money Open API via `pmClient.PMClient`.

---

## 2. Hard Safety Guard: `PAYTM_MONEY_LIVE_TRADING_ENABLED`
To protect user capital from unintended live executions during setup and automated testing:

```ini
PAYTM_MONEY_LIVE_TRADING_ENABLED=false
```

- When `false` (default):
  - Order requests bypass broker endpoints.
  - An internal paper ledger records the order with `is_simulated = True`.
  - Assigned ID format: `PAPER_PM_{timestamp}`.
  - Zero live funds or margin at risk.

- When `true`:
  - Validates active OAuth session with Paytm Money.
  - Resolves instrument `security_id` via `paytm_security_master`.
  - Dispatches live order using `pm.place_order()`.
  - Returns genuine exchange order ID.

---

## 3. Account Querying
- **Funds Summary:**
  `pm.funds_summary()` returns real available cash, used margin, and collateral limits. When session is offline, reports `0.0` balance with `OFFLINE` status; never fabricates fake live balances.
- **Positions:**
  `pm.position()` queries open intraday (MIS) and overnight delivery (CNC/NRML) positions.
- **Order Book:**
  `pm.order_book()` lists active, executed, and cancelled orders.
- **Order Modifications & Cancellations:**
  `pm.modify_order()` and `pm.cancel_order()` manage open pending limit and stop-loss orders.
