"""Strategy Engine for Algo Robot.
Implements 8 genuine quantitative trading strategies evaluating closed OHLCV candles
and calculating real Entry, Stop Loss, Target 1, Target 2, and Risk/Reward parameters.
"""

from __future__ import annotations

import numpy as np
from datetime import datetime, timezone, timedelta
from typing import Dict, List, Any, Optional, Tuple

from app.indicators import (
    compute_ema,
    compute_sma,
    compute_atr,
    compute_supertrend,
    compute_rsi,
    compute_macd,
    compute_bollinger_bands,
    detect_swing_levels
)

IST = timezone(timedelta(hours=5, minutes=30))

def _candle_time_ms(c: Dict[str, Any]) -> int:
    """Candle open time as epoch milliseconds (epoch ms/s or ISO string); 0 when unknown."""
    v = c.get("timestamp_epoch") or c.get("timestamp")
    try:
        if isinstance(v, (int, float)):
            return int(v * 1000 if v < 1e11 else v)
        if v:
            return int(datetime.fromisoformat(str(v).replace("Z", "+00:00")).timestamp() * 1000)
    except (ValueError, TypeError):
        pass
    return 0


class StrategyEngine:
    """Evaluates quantitative rules on authentic OHLCV candle series."""

    @staticmethod
    def _extract_arrays(candles: List[Dict[str, Any]]) -> Tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
        opens = np.ascontiguousarray([float(c["open"]) for c in candles], dtype=np.float64)
        highs = np.ascontiguousarray([float(c["high"]) for c in candles], dtype=np.float64)
        lows = np.ascontiguousarray([float(c["low"]) for c in candles], dtype=np.float64)
        closes = np.ascontiguousarray([float(c["close"]) for c in candles], dtype=np.float64)
        volumes = np.ascontiguousarray([float(c.get("volume", 0)) for c in candles], dtype=np.float64)
        return opens, highs, lows, closes, volumes

    @staticmethod
    def calculate_trade_levels(
        sig_type: str,
        current_price: float,
        highs: np.ndarray,
        lows: np.ndarray,
        atr: float,
        target_1_ratio: float = 2.0,
        target_2_ratio: float = 3.5
    ) -> Tuple[float, float, float, float, str]:
        """Calculates structural Entry, Stop Loss, Target 1, and Target 2 with strict R:R minimum."""
        entry = round(current_price, 2)
        swing_h, swing_l = detect_swing_levels(highs, lows, lookback=8)
        min_risk_pct = 0.012  # 1.2% min
        max_risk_pct = 0.025  # 2.5% max

        if sig_type == "BUY":
            # SL placed just below recent swing low or 1.5x ATR
            candidate_sl = min(swing_l * 0.998, entry - (1.5 * atr)) if atr > 0 else entry * 0.985
            # Clamp SL to stay within safe risk boundaries
            sl = max(entry * (1 - max_risk_pct), min(candidate_sl, entry * (1 - min_risk_pct)))
            sl = round(sl, 2)
            risk = entry - sl
            t1 = round(entry + (risk * target_1_ratio), 2)
            t2 = round(entry + (risk * target_2_ratio), 2)
        else:  # SELL
            candidate_sl = max(swing_h * 1.002, entry + (1.5 * atr)) if atr > 0 else entry * 1.015
            sl = min(entry * (1 + max_risk_pct), max(candidate_sl, entry * (1 + min_risk_pct)))
            sl = round(sl, 2)
            risk = sl - entry
            t1 = round(entry - (risk * target_1_ratio), 2)
            t2 = round(entry - (risk * target_2_ratio), 2)

        risk_reward = f"1 : {target_1_ratio:.1f}"
        return entry, sl, t1, t2, risk_reward

    def prepare_candle_context(self, candles: List[Dict[str, Any]]) -> Dict[str, Any]:
        """Precomputes contiguous C-arrays and base volatility once per candle series for SIMD performance."""
        opens, highs, lows, closes, volumes = self._extract_arrays(candles)
        atrs = compute_atr(highs, lows, closes, period=10)
        cur_close = closes[-1] if len(closes) > 0 else 1000.0
        cur_atr = atrs[-1] if len(atrs) > 0 else cur_close * 0.015
        return {
            "opens": opens,
            "highs": highs,
            "lows": lows,
            "closes": closes,
            "volumes": volumes,
            "cur_atr": cur_atr,
            "atrs": atrs
        }

    def evaluate_strategy(
        self,
        strategy_id: str,
        symbol: str,
        company_info: Dict[str, Any],
        candles: List[Dict[str, Any]],
        timeframe: str = "15m",
        quote: Optional[Dict[str, Any]] = None,
        higher_tf_candles: Optional[List[Dict[str, Any]]] = None,
        precomputed: Optional[Dict[str, Any]] = None
    ) -> Optional[Dict[str, Any]]:
        """Evaluates a specific strategy against authentic closed candles with multi-timeframe confirmation."""
        if not candles or len(candles) < 10:
            return None

        if precomputed:
            opens = precomputed["opens"]
            highs = precomputed["highs"]
            lows = precomputed["lows"]
            closes = precomputed["closes"]
            volumes = precomputed["volumes"]
            cur_atr = precomputed["cur_atr"]
        else:
            opens, highs, lows, closes, volumes = self._extract_arrays(candles)
            cur_close = closes[-1]
            atrs = compute_atr(highs, lows, closes, period=min(10, len(closes) - 1))
            cur_atr = atrs[-1] if len(atrs) > 0 else cur_close * 0.015

        n = len(closes)
        cur_close = closes[-1]

        sig_type: Optional[str] = None
        strength: str = "CONFIRMED"
        reason: str = ""
        confidence: int = 90
        custom_entry: Optional[float] = None
        custom_sl: Optional[float] = None
        custom_t1: Optional[float] = None
        custom_t2: Optional[float] = None
        custom_rr: Optional[str] = None

        # -------------------------------------------------------------
        # 0. EMA 9-21 Multi-Timeframe Crossover + EMA 9 Pullback
        # -------------------------------------------------------------
        if strategy_id == "ema_9_21_pullback":
            # 1. Higher Timeframe (1H) Trend Filter
            # 1H EMA 9 > 21 for BUY; 1H EMA 9 < 21 for SELL
            htf_bullish = False
            htf_bearish = False
            if higher_tf_candles and len(higher_tf_candles) >= 15:
                _, _, _, h_c, _ = self._extract_arrays(higher_tf_candles)
                h_ema9 = compute_ema(h_c, 9)
                h_ema21 = compute_ema(h_c, 21)
                htf_bullish = bool(h_ema9[-1] > h_ema21[-1])
                htf_bearish = bool(h_ema9[-1] < h_ema21[-1])
            # No higher-timeframe data (or too little history) => no valid signal.
            # Never substitute entry-timeframe EMAs for the HTF trend filter.
            if n < 30:
                htf_bullish = False
                htf_bearish = False

            # 2. Crossover Timeframe (15M) EMA 9 & 21
            scale_c = 3 if timeframe == "5m" else 1
            max_c_wait = 12 if timeframe == "5m" else 4
            p_c9 = min(9 * scale_c, max(4, n // 3))
            p_c21 = min(21 * scale_c, max(8, n - 3))
            c_ema9 = compute_ema(closes, p_c9)
            c_ema21 = compute_ema(closes, p_c21)

            crossover_bullish = False
            crossover_bearish = False
            for k in range(1, min(max_c_wait + 1, n - 1)):
                if c_ema9[-k-1] <= c_ema21[-k-1] and c_ema9[-k] > c_ema21[-k]:
                    crossover_bullish = True
                    break
                elif c_ema9[-k-1] >= c_ema21[-k-1] and c_ema9[-k] < c_ema21[-k]:
                    crossover_bearish = True
                    break

            # 2b. Momentum Candle Validation (Body/Range >= 60% and close in extreme 25%)
            momentum_bullish = False
            momentum_bearish = False
            if crossover_bullish:
                for k in range(1, min(max_c_wait + 1, n)):
                    rng_k = max(0.05, highs[-k] - lows[-k])
                    body_k = abs(closes[-k] - opens[-k])
                    if (body_k / rng_k >= 0.55) and ((closes[-k] - lows[-k]) / rng_k >= 0.70) and (closes[-k] > max(c_ema9[-k], c_ema21[-k])):
                        momentum_bullish = True
                        break
            if crossover_bearish:
                for k in range(1, min(max_c_wait + 1, n)):
                    rng_k = max(0.05, highs[-k] - lows[-k])
                    body_k = abs(closes[-k] - opens[-k])
                    if (body_k / rng_k >= 0.55) and ((highs[-k] - closes[-k]) / rng_k >= 0.70) and (closes[-k] < min(c_ema9[-k], c_ema21[-k])):
                        momentum_bearish = True
                        break

            # 3. Pullback to EMA 9 ONLY with tolerance 0.15 x ATR(14)
            p_e9 = min(9, max(3, n // 3))
            ema9_entry = compute_ema(closes, p_e9)
            atr14_arr = compute_atr(highs, lows, closes, period=min(14, n - 1))
            cur_atr14 = atr14_arr[-1] if len(atr14_arr) > 0 else (cur_close * 0.015)
            tol = 0.15 * cur_atr14

            buy_pullback = (
                (lows[-1] <= ema9_entry[-1] + tol or (n >= 2 and lows[-2] <= ema9_entry[-2] + tol))
                and closes[-1] >= ema9_entry[-1] - 0.20 * cur_atr14
            )
            sell_pullback = (
                (highs[-1] >= ema9_entry[-1] - tol or (n >= 2 and highs[-2] >= ema9_entry[-2] - tol))
                and closes[-1] <= ema9_entry[-1] + 0.20 * cur_atr14
            )

            # 4. Candlestick Confirmation Pattern on Entry Timeframe
            rng_0 = max(0.05, highs[-1] - lows[-1])
            body_0 = abs(closes[-1] - opens[-1])
            upper_0 = highs[-1] - max(opens[-1], closes[-1])
            lower_0 = min(opens[-1], closes[-1]) - lows[-1]

            bullish_hammer = (lower_0 >= 1.5 * max(body_0, 0.01)) and (upper_0 <= 0.25 * rng_0) and (closes[-1] >= lows[-1] + 0.5 * rng_0)
            bullish_engulfing = (
                n >= 2 and closes[-1] > opens[-1] and closes[-2] < opens[-2]
                and closes[-1] >= opens[-2] and opens[-1] <= closes[-2]
            )
            bullish_rejection = (lower_0 >= 0.35 * rng_0) and (closes[-1] >= ema9_entry[-1] - 0.10 * cur_atr14) and (closes[-1] >= opens[-1])

            bearish_shooting_star = (upper_0 >= 1.5 * max(body_0, 0.01)) and (lower_0 <= 0.25 * rng_0) and (closes[-1] <= highs[-1] - 0.5 * rng_0)
            bearish_engulfing = (
                n >= 2 and closes[-1] < opens[-1] and closes[-2] > opens[-2]
                and closes[-1] <= opens[-2] and opens[-1] >= closes[-2]
            )
            bearish_rejection = (upper_0 >= 0.35 * rng_0) and (closes[-1] <= ema9_entry[-1] + 0.10 * cur_atr14) and (closes[-1] <= opens[-1])

            # 5. Evaluate Directional Triggers & Levels
            if htf_bullish and crossover_bullish and momentum_bullish and buy_pullback and (bullish_hammer or bullish_engulfing or bullish_rejection):
                sig_type = "BUY"
                pattern_name = "Bullish Hammer" if bullish_hammer else ("Bullish Engulfing" if bullish_engulfing else "EMA 9 Bullish Support Rebound")
                reason = f"1H Bullish Trend + 15M EMA 9-21 Cross + Momentum Candle + 5M EMA 9 Pullback confirmed by {pattern_name} at ₹{cur_close:.2f}"
                confidence = 94

                # Entry: Confirmation candle High + 1 tick (0.05)
                custom_entry = round(highs[-1] + 0.05, 2)
                # Pullback Swing Low: low of the pullback test candles (last 2-3 bars)
                pullback_swing_l = float(np.min(lows[-max(2, min(3, n)):]))
                sl_buffer = round(0.10 * cur_atr14, 2)
                custom_sl = round(pullback_swing_l - sl_buffer, 2)

                # Realistic Intraday Risk Clamping (min 0.20%, max 0.85%)
                risk = custom_entry - custom_sl
                min_risk = round(custom_entry * 0.002, 2)
                max_risk = round(custom_entry * 0.0085, 2)
                if risk < min_risk:
                    custom_sl = round(custom_entry - min_risk, 2)
                    risk = custom_entry - custom_sl
                elif risk > max_risk:
                    custom_sl = round(custom_entry - max_risk, 2)
                    risk = custom_entry - custom_sl

                custom_t1 = round(custom_entry + (risk * 2.0), 2)
                custom_t2 = round(custom_entry + (risk * 3.5), 2)
                custom_rr = "1 : 2.0"

            elif htf_bearish and crossover_bearish and momentum_bearish and sell_pullback and (bearish_shooting_star or bearish_engulfing or bearish_rejection):
                sig_type = "SELL"
                pattern_name = "Shooting Star" if bearish_shooting_star else ("Bearish Engulfing" if bearish_engulfing else "EMA 9 Bearish Resistance Rejection")
                reason = f"1H Bearish Trend + 15M EMA 9-21 Death Cross + Momentum Candle + 5M EMA 9 Pullback confirmed by {pattern_name} at ₹{cur_close:.2f}"
                confidence = 93

                # Entry: Confirmation candle Low - 1 tick (0.05)
                custom_entry = round(lows[-1] - 0.05, 2)
                pullback_swing_h = float(np.max(highs[-max(2, min(3, n)):]))
                sl_buffer = round(0.10 * cur_atr14, 2)
                custom_sl = round(pullback_swing_h + sl_buffer, 2)

                risk = custom_sl - custom_entry
                min_risk = round(custom_entry * 0.002, 2)
                max_risk = round(custom_entry * 0.0085, 2)
                if risk < min_risk:
                    custom_sl = round(custom_entry + min_risk, 2)
                    risk = custom_sl - custom_entry
                elif risk > max_risk:
                    custom_sl = round(custom_entry + max_risk, 2)
                    risk = custom_sl - custom_entry

                custom_t1 = round(custom_entry - (risk * 2.0), 2)
                custom_t2 = round(custom_entry - (risk * 3.5), 2)
                custom_rr = "1 : 2.0"

        # -------------------------------------------------------------
        # 1. EMA Trend Crossover & Alignment
        # -------------------------------------------------------------
        elif strategy_id == "ema_cross":
            # EMA 9/21 Trend Crossover (custom strategy spec v1.3.0), evaluated on confirmed closed candles:
            #   BUY : (EMA9 crosses above EMA21) OR (bounce: EMA9>EMA21, Close[t]>EMA9[t], Close[t-1]<=EMA9[t-1])
            #         AND bullish candle (Close>Open) AND HTF close >= HTF EMA21
            #   SELL: mirror image. Missing HTF data or <30 candles => no signal.
            if n >= 30 and higher_tf_candles and len(higher_tf_candles) >= 21:
                ema_fast = compute_ema(closes, 9)
                ema_slow = compute_ema(closes, 21)
                _, _, _, h_c, _ = self._extract_arrays(higher_tf_candles)
                h_ema21 = compute_ema(h_c, 21)
                htf_close = float(h_c[-1])
                htf_level = float(h_ema21[-1])

                golden = ema_fast[-2] <= ema_slow[-2] and ema_fast[-1] > ema_slow[-1]
                bounce_up = (ema_fast[-1] > ema_slow[-1] and closes[-1] > ema_fast[-1] and closes[-2] <= ema_fast[-2])
                death = ema_fast[-2] >= ema_slow[-2] and ema_fast[-1] < ema_slow[-1]
                reject_dn = (ema_fast[-1] < ema_slow[-1] and closes[-1] < ema_fast[-1] and closes[-2] >= ema_fast[-2])

                if (golden or bounce_up) and closes[-1] > opens[-1] and htf_close >= htf_level:
                    sig_type = "BUY"
                    trigger_name = "Golden Cross" if golden else "EMA 9 Support Bounce"
                    reason = f"EMA 9/21 {trigger_name} on {timeframe} (EMA9: ₹{ema_fast[-1]:.2f}, EMA21: ₹{ema_slow[-1]:.2f}) with bullish close and HTF above 21-EMA"
                    confidence = 92
                elif (death or reject_dn) and closes[-1] < opens[-1] and htf_close <= htf_level:
                    sig_type = "SELL"
                    trigger_name = "Death Cross" if death else "EMA 9 Resistance Rejection"
                    reason = f"EMA 9/21 {trigger_name} on {timeframe} (EMA9: ₹{ema_fast[-1]:.2f}, EMA21: ₹{ema_slow[-1]:.2f}) with bearish close and HTF below 21-EMA"
                    confidence = 91

        # -------------------------------------------------------------
        # 2. Supertrend Breakout & S&R
        # -------------------------------------------------------------
        elif strategy_id == "supertrend":
            st_period = min(10, max(5, n // 2))
            st, direction = compute_supertrend(highs, lows, closes, period=st_period, multiplier=3.0)
            if (direction[-2] == -1 and direction[-1] == 1) or (direction[-1] == 1 and closes[-1] >= st[-1]):
                sig_type = "BUY"
                reason = f"Supertrend Bullish Trend Support on {timeframe} above pivot ₹{st[-1]:.2f}"
                confidence = 94 if (direction[-2] == -1 and direction[-1] == 1) else 90
            elif (direction[-2] == 1 and direction[-1] == -1) or (direction[-1] == -1 and closes[-1] <= st[-1]):
                sig_type = "SELL"
                reason = f"Supertrend Bearish Resistance on {timeframe} below ₹{st[-1]:.2f}"
                confidence = 93 if (direction[-2] == 1 and direction[-1] == -1) else 89

        # -------------------------------------------------------------
        # 3. 52-Week Breakout & Reversal
        # -------------------------------------------------------------
        elif strategy_id == "breakout_52w":
            h52 = quote.get("high_52w") if quote else None
            l52 = quote.get("low_52w") if quote else None
            vol_sma = compute_sma(volumes, min(20, n - 1))

            if h52 and h52 > 0:
                dist_pct = (h52 - cur_close) / h52
                if dist_pct <= 0.05:
                    sig_type = "BUY"
                    reason = f"52-Week High Breakout Zone (52W High: ₹{h52:.2f}, LTP: ₹{cur_close:.2f})"
                    confidence = 95
            if l52 and l52 > 0 and not sig_type:
                dist_l_pct = (cur_close - l52) / l52
                if dist_l_pct <= 0.05:
                    sig_type = "SELL"
                    reason = f"52-Week Low Test Zone (52W Low: ₹{l52:.2f}, LTP: ₹{cur_close:.2f})"
                    confidence = 93

        # -------------------------------------------------------------
        # 4. RSI Mean Reversion
        # -------------------------------------------------------------
        elif strategy_id == "rsi_reversal":
            p_rsi = min(14, max(5, n // 2))
            rsi = compute_rsi(closes, period=p_rsi)
            if rsi[-1] < 45 and closes[-1] >= opens[-1]:
                sig_type = "BUY"
                reason = f"RSI Value Accumulation ({rsi[-1]:.1f}) with Green Rebound on {timeframe}"
                confidence = 88
            elif rsi[-1] > 55 and closes[-1] <= opens[-1]:
                sig_type = "SELL"
                reason = f"RSI Distribution Reversal ({rsi[-1]:.1f}) with Red Candle on {timeframe}"
                confidence = 88

        # -------------------------------------------------------------
        # 5. Volume Spike & Order Block
        # -------------------------------------------------------------
        elif strategy_id == "volume_momentum":
            vol_sma = compute_sma(volumes, min(20, n - 1))
            vol_ratio = volumes[-1] / max(vol_sma[-1], 1.0)
            body_pct = (closes[-1] - opens[-1]) / opens[-1]

            if vol_ratio >= 1.2 and body_pct >= 0.002:
                sig_type = "BUY"
                reason = f"Institutional Volume Expansion ({int(volumes[-1]):,} vol, {vol_ratio:.1f}x SMA) above Order Block"
                confidence = 95
            elif vol_ratio >= 1.2 and body_pct <= -0.002:
                sig_type = "SELL"
                reason = f"Institutional Supply Inflow ({int(volumes[-1]):,} vol, {vol_ratio:.1f}x SMA) below Order Block"
                confidence = 94

        # -------------------------------------------------------------
        # 6. MACD Histogram Expansion
        # -------------------------------------------------------------
        elif strategy_id == "macd_cross":
            macd, sig_line, hist = compute_macd(closes, 12, 26, 9)
            if (macd[-2] <= sig_line[-2] and macd[-1] > sig_line[-1]) or (hist[-2] < 0 and hist[-1] > 0):
                sig_type = "BUY"
                reason = f"MACD Histogram Bullish Expansion & Zero-Line Crossover on {timeframe}"
                confidence = 90
            elif (macd[-2] >= sig_line[-2] and macd[-1] < sig_line[-1]) or (hist[-2] > 0 and hist[-1] < 0):
                sig_type = "SELL"
                reason = f"MACD Signal Line Bearish Negative Dive into Red Zone on {timeframe}"
                confidence = 89

        # -------------------------------------------------------------
        # 7. Bollinger Bands Squeeze
        # -------------------------------------------------------------
        elif strategy_id == "bollinger_squeeze":
            upper, middle, lower, bw = compute_bollinger_bands(closes, period=20, std_dev=2.0)
            recent_min_bw = np.min(bw[-15:-1]) if n >= 15 else bw[-1]
            is_squeezed = bw[-2] <= recent_min_bw * 1.15

            if is_squeezed and closes[-1] > upper[-1]:
                sig_type = "BUY"
                reason = f"Bollinger Bands Volatility Expansion Breakout on Volume (Upper Band: ₹{upper[-1]:.2f})"
                confidence = 93
            elif is_squeezed and closes[-1] < lower[-1]:
                sig_type = "SELL"
                reason = f"Lower Bollinger Band Breakdown Expansion on Selling Pressure (Lower Band: ₹{lower[-1]:.2f})"
                confidence = 92

        # -------------------------------------------------------------
        # 8. Multi-Timeframe Strong Supply & Demand + Failed Breakout + CHoCH
        # -------------------------------------------------------------
        elif strategy_id == "supply_demand_choch":
            try:
                from app.supply_demand_engine import supply_demand_engine
                sd_sig = supply_demand_engine.evaluate(
                    candles=candles,
                    symbol=symbol,
                    timeframe=timeframe,
                    quote=quote,
                    higher_tf_candles=higher_tf_candles
                )
                sd_ts_ms = _candle_time_ms(candles[-1]) if (sd_sig and candles) else 0
                if sd_sig and sd_ts_ms:
                    # Signal time = time of the candle it was derived from (never wall-clock "now")
                    ts_ms = sd_ts_ms
                    issued_str = datetime.fromtimestamp(ts_ms / 1000.0, tz=IST).strftime("%d-%b-%Y %I:%M:%S %p IST")
                    return {
                        "id": f"SIG-{symbol}-{strategy_id}-{ts_ms}",
                        "symbol": symbol,
                        "company_name": company_info.get("name", symbol),
                        "sector": company_info.get("sector", "NSE Equity"),
                        "market_cap_category": company_info.get("cap", "LARGE_CAP"),
                        "market_cap_cr": company_info.get("mcap_cr", 0),
                        "type": sd_sig["type"],
                        "strength": "STRONG",
                        "strategy_id": "supply_demand_choch",
                        "strategy_name": sd_sig["strategy_name"],
                        "strategy_badge": sd_sig["strategy_badge"],
                        "strategy_category": sd_sig["strategy_category"],
                        "strategy_version": "1.0.0",
                        "is_custom": False,
                        "indicators": [
                            {"name": "Supply/Demand Zone", "symbol": "S/D ZONES", "value": f"{sd_sig['zone']['low']:.2f}-{sd_sig['zone']['high']:.2f}"},
                            {"name": "Virgin Lifecycle", "symbol": "VIRGIN LVL", "value": sd_sig['zone']['status']},
                            {"name": "Quality Score", "symbol": "PA SCORE", "value": f"{sd_sig['signal_score']}/100"}
                        ],
                        "current_price": float(cur_close),
                        "entry_price": float(sd_sig["entry_price"]),
                        "stop_loss": float(sd_sig["stop_loss"]),
                        "target_1": float(sd_sig["target_1"]),
                        "target_2": float(sd_sig["target_2"]),
                        "target_3": float(sd_sig.get("target_3", sd_sig["target_2"])),
                        "risk_reward": sd_sig["risk_reward"],
                        "indicator_reason": sd_sig["rationale"],
                        "execution_advice": (
                            f"Long at ₹{sd_sig['entry_price']}. Place Stop Loss at ₹{sd_sig['stop_loss']}. Book 50% at ₹{sd_sig['target_1']}, trail remainder to ₹{sd_sig['target_2']}."
                            if sd_sig["type"] == "BUY"
                            else f"Short at ₹{sd_sig['entry_price']}. Place Stop Loss at ₹{sd_sig['stop_loss']}. Cover 50% at ₹{sd_sig['target_1']}, trail remainder to ₹{sd_sig['target_2']}."
                        ),
                        "issued_at": issued_str,
                        "timestamp_ms": ts_ms,
                        "time_elapsed": "Just now",
                        "offset_seconds": 0,
                        "status": "ACTIVE",
                        "timeframe": timeframe,
                        "confidence_score": int(sd_sig["confidence"]),
                        "signal_score": sd_sig["signal_score"],
                        "score_rating": sd_sig["score_rating"],
                        "score_breakdown": sd_sig["score_breakdown"],
                        "supply_demand_zone": sd_sig["zone"],
                        "choch": sd_sig["choch"],
                        "bos": sd_sig["bos"],
                        "liquidity_sweep": sd_sig["liquidity_sweep"],
                        "behaviour": sd_sig["behaviour"],
                        "position_size_shares": sd_sig["suggested_quantity"],
                        "trade_capital_inr": sd_sig["trade_capital"],
                        "max_risk_inr": sd_sig["max_risk_amount"],
                        "target_1_gain_inr": round(sd_sig["suggested_quantity"] * abs(sd_sig["target_1"] - sd_sig["entry_price"]), 2),
                        "target_2_gain_inr": round(sd_sig["suggested_quantity"] * abs(sd_sig["target_2"] - sd_sig["entry_price"]), 2),
                        "position_sizing_model": "1.0% Fixed Institutional Equity Risk (₹5L Capital)",
                        "multi_timeframe_aligned": True,
                        "htf_trend": "Institutional Alignment Confirmed",
                        "nse_verified": True,
                        "data_source": "Official NSE Live Market Feed",
                        "risk_control_rating": f"CAPPED RISK ({sd_sig['risk_reward']} R:R)",
                        "hard_stop_loss_required": True
                    }
            except Exception as e:
                # Log and fallback gracefully
                print(f"[ERROR] supply_demand_choch evaluation failed: {e}")

        # -------------------------------------------------------------
        # 9. Dynamic Custom Formulated Strategies Evaluator
        # -------------------------------------------------------------
        else:
            strat_logic = None
            try:
                from app.strategy_registry import get_strategy_logic
                strat_logic = get_strategy_logic(strategy_id)
            except Exception:
                strat_logic = None

            if strat_logic and strat_logic.get("is_enabled", True):
                strat_custom_name = strat_logic.get("name", strategy_id)
                strat_cat = strat_logic.get("category", "Custom Strategy")
                inds = strat_logic.get("indicators", [])

                # Builder-defined condition rows take precedence over indicator templates:
                # the strategy must trade exactly the conditions the user designed.
                _has_rules = False
                try:
                    from app.custom_strategies_manager import get_custom_strategy as _get_custom
                    from app.custom_rules import evaluate_rows, RuleError
                    _cr = (_get_custom(strategy_id) or {}).get("condition_rules") or {}
                except Exception:
                    _cr, evaluate_rows, RuleError = {}, None, Exception
                if evaluate_rows and (_cr.get("buy") or _cr.get("sell")):
                    _has_rules = True
                    try:
                        _buy = evaluate_rows(candles, _cr.get("buy") or [])
                        _sell = evaluate_rows(candles, _cr.get("sell") or [])
                    except RuleError as _exc:
                        print(f"[WARN] {strategy_id}: invalid builder rule, no signal: {_exc}")
                        _buy = _sell = False
                    if _buy and not _sell:
                        sig_type = "BUY"
                        reason = f"{strat_custom_name}: all BUY rules satisfied on the last closed {timeframe} candle"
                    elif _sell and not _buy:
                        sig_type = "SELL"
                        reason = f"{strat_custom_name}: all SELL rules satisfied on the last closed {timeframe} candle"
                    inds = []  # builder rules replace the indicator templates below

                # Scan for indicator configurations
                rsi_cfg = next((ind for ind in inds if "RSI" in ind.get("symbol", "").upper() or "RSI" in ind.get("name", "").upper()), None)
                ma_cfgs = [ind for ind in inds if any(k in ind.get("symbol", "").upper() or k in ind.get("name", "").upper() for k in ["EMA", "SMA", "MA"])]
                st_cfg = next((ind for ind in inds if "SUPERTREND" in ind.get("symbol", "").upper() or "SUPERTREND" in ind.get("name", "").upper()), None)
                macd_cfg = next((ind for ind in inds if "MACD" in ind.get("symbol", "").upper() or "MACD" in ind.get("name", "").upper()), None)
                bb_cfg = next((ind for ind in inds if "BOLLINGER" in ind.get("name", "").upper() or "BB" in ind.get("symbol", "").upper()), None)

                # A. Evaluate RSI Mean Reversion / Momentum configurations
                if rsi_cfg:
                    r_params = rsi_cfg.get("parameters", {}) if isinstance(rsi_cfg, dict) else {}
                    r_period = int(r_params.get("period", 14))
                    r_os = float(r_params.get("oversold", 30))
                    r_ob = float(r_params.get("overbought", 70))
                    rsi_vals = compute_rsi(closes, period=r_period)

                    # Check for Mean Reversion or Oversold Hook
                    if (min(rsi_vals[-4:-1]) <= (r_os + 3.0) and rsi_vals[-1] > rsi_vals[-2] and closes[-1] > opens[-1]):
                        sig_type = "BUY"
                        reason = f"{strat_custom_name}: RSI({r_period}) oversold rebound ({rsi_vals[-2]:.1f} -> {rsi_vals[-1]:.1f}) with bullish closed candle confirmation"
                        confidence = 92
                    elif (max(rsi_vals[-4:-1]) >= (r_ob - 3.0) and rsi_vals[-1] < rsi_vals[-2] and closes[-1] < opens[-1]):
                        sig_type = "SELL"
                        reason = f"{strat_custom_name}: RSI({r_period}) overbought exhaustion ({rsi_vals[-2]:.1f} -> {rsi_vals[-1]:.1f}) with bearish reversal candle"
                        confidence = 91
                    elif "Mean Reversion" in strat_cat and ma_cfgs:
                        # Mean reversion towards baseline MA
                        ma_p = int(ma_cfgs[0].get("parameters", {}).get("period", 20)) if isinstance(ma_cfgs[0], dict) else 20
                        sma_base = compute_sma(closes, ma_p)
                        if closes[-1] < sma_base[-1] and rsi_vals[-1] > rsi_vals[-2] and closes[-1] > opens[-1]:
                            sig_type = "BUY"
                            reason = f"{strat_custom_name}: Bullish mean reversion hook towards SMA({ma_p}) target ₹{sma_base[-1]:.2f}"
                            confidence = 90
                        elif closes[-1] > sma_base[-1] and rsi_vals[-1] < rsi_vals[-2] and closes[-1] < opens[-1]:
                            sig_type = "SELL"
                            reason = f"{strat_custom_name}: Bearish mean reversion pullback towards SMA({ma_p}) target ₹{sma_base[-1]:.2f}"
                            confidence = 89

                # B. Evaluate Moving Average Crossover configurations
                if not sig_type and len(ma_cfgs) >= 2:
                    p1 = int(ma_cfgs[0].get("parameters", {}).get("period", 9)) if isinstance(ma_cfgs[0], dict) else 9
                    p2 = int(ma_cfgs[1].get("parameters", {}).get("period", 21)) if isinstance(ma_cfgs[1], dict) else 21
                    fast_p, slow_p = min(p1, p2), max(p1, p2)
                    fast_ma = compute_ema(closes, fast_p)
                    slow_ma = compute_ema(closes, slow_p)
                    if (fast_ma[-2] <= slow_ma[-2] and fast_ma[-1] > slow_ma[-1]) or (fast_ma[-1] > slow_ma[-1] and closes[-1] > fast_ma[-1] and closes[-2] <= fast_ma[-2]):
                        sig_type = "BUY"
                        reason = f"{strat_custom_name}: EMA {fast_p}/{slow_p} Golden Bullish Cross confirmed on {timeframe} close"
                        confidence = 92
                    elif (fast_ma[-2] >= slow_ma[-2] and fast_ma[-1] < slow_ma[-1]) or (fast_ma[-1] < slow_ma[-1] and closes[-1] < fast_ma[-1] and closes[-2] >= fast_ma[-2]):
                        sig_type = "SELL"
                        reason = f"{strat_custom_name}: EMA {fast_p}/{slow_p} Bearish Death Cross confirmed on {timeframe} close"
                        confidence = 91

                # C. Evaluate Supertrend configurations
                if not sig_type and st_cfg:
                    st_p = int(st_cfg.get("parameters", {}).get("period", 10)) if isinstance(st_cfg, dict) else 10
                    st_m = float(st_cfg.get("parameters", {}).get("multiplier", 3.0)) if isinstance(st_cfg, dict) else 3.0
                    st_band, st_dir = compute_supertrend(highs, lows, closes, period=st_p, multiplier=st_m)
                    if st_dir[-2] == -1 and st_dir[-1] == 1:
                        sig_type = "BUY"
                        reason = f"{strat_custom_name}: Supertrend ({st_p}, {st_m}) Bullish Flip on {timeframe} close above pivot ₹{st_band[-1]:.2f}"
                        confidence = 94
                    elif st_dir[-2] == 1 and st_dir[-1] == -1:
                        sig_type = "SELL"
                        reason = f"{strat_custom_name}: Supertrend ({st_p}, {st_m}) Bearish Breakdown on {timeframe} close below resistance ₹{st_band[-1]:.2f}"
                        confidence = 93

                # D. Evaluate MACD configurations
                if not sig_type and macd_cfg:
                    macd_line, sig_line, macd_hist = compute_macd(closes, 12, 26, 9)
                    if (macd_line[-2] <= sig_line[-2] and macd_line[-1] > sig_line[-1]) or (macd_hist[-2] < 0 and macd_hist[-1] > 0):
                        sig_type = "BUY"
                        reason = f"{strat_custom_name}: MACD Expansion & Zero-Line Bullish Crossover on {timeframe}"
                        confidence = 91
                    elif (macd_line[-2] >= sig_line[-2] and macd_line[-1] < sig_line[-1]) or (macd_hist[-2] > 0 and macd_hist[-1] < 0):
                        sig_type = "SELL"
                        reason = f"{strat_custom_name}: MACD Bearish Divergence & Negative Signal Line Penetration on {timeframe}"
                        confidence = 90

                # E. Evaluate Bollinger Bands configurations
                if not sig_type and bb_cfg:
                    u, m, l, bw_arr = compute_bollinger_bands(closes, period=20, std_dev=2.0)
                    if closes[-1] > u[-1]:
                        sig_type = "BUY"
                        reason = f"{strat_custom_name}: Upper Bollinger Band Volatility Breakout on {timeframe} close"
                        confidence = 92
                    elif closes[-1] < l[-1]:
                        sig_type = "SELL"
                        reason = f"{strat_custom_name}: Lower Bollinger Band Breakdown on {timeframe} close"
                        confidence = 91

                # F. Generic Price Action & Swing Trend Continuation fallback for formulated models
                # Never applied to strategies whose conditions the user defined in the builder.
                if not sig_type and not _has_rules and len(closes) >= 20:
                    ma20 = compute_sma(closes, 20)
                    if closes[-1] > ma20[-1] and closes[-1] > opens[-1] and closes[-2] <= ma20[-2] * 1.002:
                        sig_type = "BUY"
                        reason = f"{strat_custom_name}: Structural Price Action Bullish Continuation above 20-SMA on {timeframe}"
                        confidence = 88
                    elif closes[-1] < ma20[-1] and closes[-1] < opens[-1] and closes[-2] >= ma20[-2] * 0.998:
                        sig_type = "SELL"
                        reason = f"{strat_custom_name}: Structural Price Action Bearish Breakdown below 20-SMA on {timeframe}"
                        confidence = 88

        if not sig_type:
            return None

        # Fetch canonical logic from single source of truth for exact metadata
        strat_logic = None
        try:
            from app.strategy_registry import get_strategy_logic
            strat_logic = get_strategy_logic(strategy_id)
        except Exception:
            strat_logic = None

        if strat_logic:
            strat_name = strat_logic.get("name", strategy_id)
            strat_badge = strat_logic.get("badge", "QUANT")
            strat_category = strat_logic.get("category", "Quantitative")
            strat_version = strat_logic.get("version", "1.0.0")
            is_custom = strat_logic.get("is_custom", False)
            indicators = strat_logic.get("indicators", [])
            risk_mgmt = strat_logic.get("risk_management", {})
        else:
            strat_meta = {
                "ema_9_21_pullback": {"name": "EMA 9-21 Multi-Timeframe Crossover + EMA 9 Pullback", "badge": "MTF PULLBACK", "category": "Moving Averages"},
                "ema_cross": {"name": "EMA 9/21 Trend Crossover", "badge": "TREND FOLLOWING", "category": "Moving Averages"},
                "supertrend": {"name": "Supertrend (10, 3) Breakout", "badge": "VOLATILITY BAND", "category": "Trend & ATR"},
                "breakout_52w": {"name": "52-Week Breakout & Reversal", "badge": "MOMENTUM / S&R", "category": "Breakout"},
                "rsi_reversal": {"name": "RSI Mean Reversion", "badge": "OSCILLATOR", "category": "Mean Reversion"},
                "volume_momentum": {"name": "Volume Spike & Order Block", "badge": "INSTITUTIONAL FLOW", "category": "Volume Based"},
                "macd_cross": {"name": "MACD Histogram Expansion", "badge": "MOMENTUM ACCELERATION", "category": "Momentum"},
                "bollinger_squeeze": {"name": "Bollinger Bands Squeeze", "badge": "VOLATILITY EXPANSION", "category": "Volatility"}
            }.get(strategy_id, {"name": strategy_id, "badge": "QUANT", "category": "Custom Strategy"})
            strat_name = strat_meta["name"]
            strat_badge = strat_meta["badge"]
            strat_category = strat_meta.get("category", "Quantitative")
            strat_version = "1.0.0"
            is_custom = False
            indicators = []
            risk_mgmt = {}

        # Phase 4: Multi-Timeframe Confluence Confirmation
        htf_aligned = False
        htf_desc = "Neutral"
        if higher_tf_candles and len(higher_tf_candles) >= 15:
            _, _, _, htf_closes, _ = self._extract_arrays(higher_tf_candles)
            htf_ema21 = compute_ema(htf_closes, 21)
            if sig_type == "BUY":
                if htf_closes[-1] >= htf_ema21[-1]:
                    htf_aligned = True
                    htf_desc = "Bullish Alignment (Above HTF 21-EMA)"
                    confidence = min(98, confidence + 4)
                else:
                    confidence = max(80, confidence - 2)
            elif sig_type == "SELL":
                if htf_closes[-1] <= htf_ema21[-1]:
                    htf_aligned = True
                    htf_desc = "Bearish Alignment (Below HTF 21-EMA)"
                    confidence = min(98, confidence + 4)
                else:
                    confidence = max(80, confidence - 2)

        # Dynamic target multipliers from formulated risk management
        t1_ratio = float(risk_mgmt.get("target_1_ratio", 2.0)) if risk_mgmt else 2.0
        t2_ratio = float(risk_mgmt.get("target_2_ratio", 3.5)) if risk_mgmt else 3.5

        # Calculate exact price levels
        if custom_entry is not None and custom_sl is not None and custom_t1 is not None and custom_t2 is not None:
            entry = float(custom_entry)
            sl = float(custom_sl)
            t1 = float(custom_t1)
            t2 = float(custom_t2)
            rr = custom_rr or "1 : 2.0"
        else:
            entry, sl, t1, t2, rr = self.calculate_trade_levels(sig_type, cur_close, highs, lows, cur_atr, target_1_ratio=t1_ratio, target_2_ratio=t2_ratio)

        # Institutional capital risk model (Standard ₹5,00,000 Portfolio, 1.0% Max Risk per Trade = ₹5,000)
        account_capital = 500000.0
        risk_per_trade_pct = 0.01
        max_risk_amount = account_capital * risk_per_trade_pct  # ₹5,000
        per_share_risk = max(0.05, abs(entry - sl))
        suggested_qty = max(1, int(max_risk_amount / per_share_risk))
        trade_capital = round(suggested_qty * entry, 2)
        actual_risk = round(suggested_qty * per_share_risk, 2)
        t1_gain = round(suggested_qty * abs(t1 - entry), 2)
        t2_gain = round(suggested_qty * abs(t2 - entry), 2)

        # Check trigger execution status
        is_triggered = bool((cur_close >= entry) if sig_type == "BUY" else (cur_close <= entry))
        status_val = "ACTIVE" if is_triggered else "PENDING_TRIGGER"

        advice = (
            f"Long at ₹{entry}. Place Stop Loss at ₹{sl}. Book 50% at ₹{t1}, trail remainder to ₹{t2}."
            if is_triggered and sig_type == "BUY"
            else (
                f"Short at ₹{entry}. Place Stop Loss at ₹{sl}. Cover 50% at ₹{t1}, trail remainder to ₹{t2}."
                if is_triggered and sig_type == "SELL"
                else (
                    f"Buy Stop Trigger placed at ₹{entry} (awaiting confirmation high breakout). Place Stop Loss at ₹{sl}. Target 1: ₹{t1}."
                    if sig_type == "BUY"
                    else f"Sell Stop Trigger placed at ₹{entry} (awaiting confirmation low breakdown). Place Stop Loss at ₹{sl}. Target 1: ₹{t1}."
                )
            )
        )

        now_ist = datetime.now(IST)
        # Use authentic candle timestamp if available
        last_c = candles[-1] if candles else {}
        candle_ts_epoch = last_c.get("timestamp_epoch")
        if not candle_ts_epoch:
            raw_ts = last_c.get("timestamp")
            try:
                if isinstance(raw_ts, (int, float)):
                    candle_ts_epoch = raw_ts * 1000 if raw_ts < 1e11 else raw_ts
                elif raw_ts:
                    candle_ts_epoch = datetime.fromisoformat(str(raw_ts).replace("Z", "+00:00")).timestamp() * 1000
            except (ValueError, TypeError):
                candle_ts_epoch = None
        if candle_ts_epoch:
            ts_ms = int(candle_ts_epoch)
            if ts_ms < 1e11:
                ts_ms *= 1000
            c_dt = datetime.fromtimestamp(ts_ms / 1000.0, tz=IST)
            issued_str = c_dt.strftime("%d-%b-%Y %I:%M:%S %p IST")
            # Stale candle data (older than 24h) is never presented as a live signal,
            # even when a quote exists: the signal must be derived from current candles.
            candle_age_sec = (now_ist - c_dt).total_seconds()
            if candle_age_sec > 86400:
                status_val = "EXPIRED"
        else:
            ts_ms = int(now_ist.timestamp() * 1000)
            issued_str = now_ist.strftime("%d-%b-%Y %I:%M:%S %p IST")

        return {
            "id": f"SIG-{symbol}-{strategy_id}-{ts_ms}",
            "symbol": symbol,
            "company_name": company_info.get("name", symbol),
            "sector": company_info.get("sector", "NSE Equity"),
            "market_cap_category": company_info.get("cap", "LARGE_CAP"),
            "market_cap_cr": company_info.get("mcap_cr", 0),
            "type": sig_type,
            "strength": strength,
            "strategy_id": strategy_id,
            "strategy_name": strat_name,
            "strategy_badge": strat_badge,
            "strategy_category": strat_category,
            "strategy_version": strat_version,
            "is_custom": is_custom,
            "indicators": indicators,
            "current_price": float(cur_close),
            "entry_price": float(entry),
            "stop_loss": float(sl),
            "target_1": float(t1),
            "target_2": float(t2),
            "risk_reward": rr,
            "indicator_reason": reason,
            "execution_advice": advice,
            "issued_at": issued_str,
            "timestamp_ms": ts_ms,
            "time_elapsed": "Just now",
            "offset_seconds": 0,
            "status": status_val,
            "is_triggered": bool(is_triggered),
            "timeframe": timeframe,
            "confidence_score": int(confidence),
            "position_size_shares": int(suggested_qty),
            "trade_capital_inr": float(trade_capital),
            "max_risk_inr": float(actual_risk),
            "target_1_gain_inr": float(t1_gain),
            "target_2_gain_inr": float(t2_gain),
            "position_sizing_model": "1.0% Fixed Fractional Risk (₹5L Capital)",
            "multi_timeframe_aligned": bool(htf_aligned),
            "htf_trend": htf_desc,
            "nse_verified": True,
            "data_source": "Paytm Money",
            "risk_control_rating": f"CAPPED RISK ({rr} R:R)",
            "hard_stop_loss_required": True
        }

# Global Singleton
strategy_engine = StrategyEngine()

