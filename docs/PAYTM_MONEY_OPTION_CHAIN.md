# Paytm Money Option Chain Architecture

## 1. Overview
The Option Chain module (`backend/app/option_chain_engine.py`) retrieves live traded call/put contracts, open interest, and traded volume using official pyPMClient SDK methods:

- `pm.get_option_chain_config(symbol)`
- `pm.get_option_chain(type, symbol, expiry)`

---

## 2. Dynamic Strike Formatting
Paytm Money Option Chain requests format parameters as:
- `type`: `"INDEX"` or `"EQUITY"`
- `symbol`: Clean symbol (e.g., `"NIFTY"`, `"BANKNIFTY"`, `"RELIANCE"`)
- `expiry`: Formatted date string (`DD-MM-YYYY`)

---

## 3. Real vs. Theoretical Fallback
1. **Live Traded Contracts:**
   - When pyPMClient returns traded contracts, strikes, LTP, volume, and open interest are mapped directly from real market data.
   - Response contains:
     ```json
     {
       "source": "PAYTM_MONEY_OPTION_CHAIN",
       "is_simulated": false,
       "market_status": "LIVE"
     }
     ```

2. **Off-Market / Theoretical Option Model:**
   - If market is closed or the live broker feed is offline, the mathematical Black-Scholes pricing engine generates theoretical strikes for strategy testing.
   - Response explicitly discloses:
     ```json
     {
       "source": "PAYTM_MONEY_THEORETICAL",
       "is_simulated": true,
       "market_status": "OFFLINE / THEORETICAL"
     }
     ```
   - Never masks theoretical values as real traded ticks.
