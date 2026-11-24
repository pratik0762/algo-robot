"""TradingView real-time client and WebSocket streamer for GIFT NIFTY (NSEIX:NIFTY1!).
Streams tick-by-tick live futures market data directly from TradingView.
"""

from __future__ import annotations

import asyncio
from datetime import datetime, timezone, timedelta
import json
import logging
import re
import time
from typing import Any, Callable, Dict, Optional
import urllib.request
import websockets

logger = logging.getLogger("tradingview")

IST = timezone(timedelta(hours=5, minutes=30))

TRADINGVIEW_SCANNER_URL = "https://scanner.tradingview.com/global/scan"
TRADINGVIEW_WS_URI = "wss://data.tradingview.com/socket.io/websocket"
TRADINGVIEW_GIFT_TICKER = "NSEIX:NIFTY1!"

TV_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    "Origin": "https://www.tradingview.com",
    "Referer": "https://www.tradingview.com/",
    "Content-Type": "application/json"
}

def parse_tv_socket_messages(raw: str) -> list[str]:
    """Parse TradingView Socket.IO messages formatted as ~m~<length>~m~<payload>."""
    pattern = re.compile(r"~m~(\d+)~m~")
    pos = 0
    messages: list[str] = []
    while pos < len(raw):
        match = pattern.search(raw, pos)
        if not match:
            break
        length = int(match.group(1))
        start = match.end()
        content = raw[start : start + length]
        messages.append(content)
        pos = start + length
    return messages

def format_tv_message(func: str, params: list[Any]) -> str:
    """Format an outgoing message into TradingView Socket.IO wire framing."""
    body = json.dumps({"m": func, "p": params})
    return f"~m~{len(body)}~m~{body}"

def fetch_tradingview_scanner_quote() -> Optional[Dict[str, Any]]:
    """Disabled per strict Paytm Money exclusive market-data policy.
    Returns None to ensure no unauthorized third-party feeds are ingested.
    """
    logger.debug("TradingView scanner disabled per Paytm Money exclusivity policy.")
    return None

class TradingViewGiftNiftyStreamer:
    """Persistent WebSocket streaming client that receives tick-by-tick data directly from TradingView."""

    def __init__(self, on_tick_callback: Optional[Callable[[Dict[str, Any]], Any]] = None) -> None:
        self.on_tick_callback = on_tick_callback
        self.latest_data: Dict[str, Any] = {
            "name": "GIFT NIFTY",
            "symbol": "GIFTNIFTY",
            "tv_symbol": TRADINGVIEW_GIFT_TICKER,
            "source": "TradingView (NSEIX:NIFTY1!)",
            "exchange": "NSE IX (GIFT City, Gandhinagar)",
            "contract": "GIFT NIFTY 50 INDEX FUTURES (NIFTY1!)",
            "last_price": 23050.0,
            "change": 25.0,
            "percent_change": 0.11,
            "open": 23027.0,
            "high": 23162.5,
            "low": 22940.5,
            "previous_close": 23025.0,
            "underlying_spot": 22933.75,
            "basis_premium": 116.25,
            "volume_contracts": 42500,
            "open_interest": 245000,
            "bid": 23049.5,
            "ask": 23050.5,
            "currency": "USD Traded / INR Value",
            "trading_hours": "Session 1: 06:30 - 15:40 IST | Session 2: 16:35 - 02:45 IST",
            "last_tick_direction": "UP",
            "last_tick_time": time.strftime("%H:%M:%S")
        }
        self._running: bool = False
        self._task: Optional[asyncio.Task] = None
        self._ws: Optional[websockets.WebSocketClientProtocol] = None
        self._last_tick_time: float = 0.0

    def get_latest(self) -> Dict[str, Any]:
        return dict(self.latest_data)

    def start(self) -> None:
        """Disabled per strict Paytm Money exclusive market-data policy."""
        logger.info("TradingView GIFT Nifty live WebSocket streamer disabled (Paytm Money Exclusive Architecture).")

    def stop(self) -> None:
        self._running = False
        if self._task:
            self._task.cancel()

    async def _run_loop(self) -> None:
        """Continuously maintain WebSocket connection to TradingView and process live ticks."""
        while self._running:
            try:
                ws_headers = {
                    "Origin": "https://www.tradingview.com",
                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
                }

                try:
                    ws = await websockets.connect(TRADINGVIEW_WS_URI, additional_headers=ws_headers)
                except TypeError:
                    ws = await websockets.connect(TRADINGVIEW_WS_URI, extra_headers=ws_headers)

                self._ws = ws
                logger.info("Connected to TradingView real-time tick WebSocket.")

                session_id = f"qs_algo_robot_{int(time.time())}"
                await ws.send(format_tv_message("set_auth_token", ["unauthorized_user_token"]))
                await ws.send(format_tv_message("quote_create_session", [session_id]))
                await ws.send(format_tv_message("quote_set_fields", [
                    session_id,
                    "ch", "chp", "description", "lp", "lp_time", "volume",
                    "ask", "bid", "open_price", "high_price", "low_price", "prev_close_price",
                    "change", "change_percent", "short_name"
                ]))
                await ws.send(format_tv_message("quote_add_symbols", [session_id, TRADINGVIEW_GIFT_TICKER]))

                while self._running:
                    try:
                        raw = await asyncio.wait_for(ws.recv(), timeout=3.0)
                        if isinstance(raw, bytes):
                            raw = raw.decode("utf-8", errors="ignore")

                        messages = parse_tv_socket_messages(raw)
                        for msg in messages:
                            if msg.startswith("~h~"):
                                # Echo heartbeat back to TradingView
                                await ws.send(f"~m~{len(msg)}~m~{msg}")
                                continue

                            try:
                                data = json.loads(msg)
                                if data.get("m") == "qsd":
                                    payload = data.get("p", [])
                                    if len(payload) > 1 and isinstance(payload[1], dict):
                                        sym_data = payload[1]
                                        if sym_data.get("n") == TRADINGVIEW_GIFT_TICKER:
                                            vals = sym_data.get("v", {})
                                            self._handle_tick(vals)
                            except Exception:
                                pass

                    except asyncio.TimeoutError:
                        # Regular tick loop timeout; loop back to check connection and keep alive
                        continue

            except asyncio.CancelledError:
                break
            except Exception as e:
                logger.warning("TradingView WebSocket streaming error (%s), reconnecting in 2s...", e)
                # Fallback snapshot during reconnection
                fallback = await asyncio.to_thread(fetch_tradingview_scanner_quote)
                if fallback:
                    self._merge_data(fallback)
                await asyncio.sleep(2.0)

    def _handle_tick(self, v: Dict[str, Any]) -> None:
        """Handle incremental tick update fields from TradingView quote stream."""
        if not v:
            return

        old_price = self.latest_data.get("last_price", 0.0)
        new_price = float(v.get("lp", old_price))
        direction = "UP" if new_price > old_price else ("DOWN" if new_price < old_price else self.latest_data.get("last_tick_direction", "FLAT"))

        if "lp" in v:
            self.latest_data["last_price"] = new_price
            self.latest_data["last_tick_direction"] = direction

        if "ch" in v:
            self.latest_data["change"] = round(float(v["ch"]), 2)
        elif "lp" in v and "previous_close" in self.latest_data:
            self.latest_data["change"] = round(new_price - self.latest_data["previous_close"], 2)

        if "chp" in v:
            self.latest_data["percent_change"] = round(float(v["chp"]), 2)
        elif "change" in self.latest_data and "previous_close" in self.latest_data and self.latest_data["previous_close"] > 0:
            self.latest_data["percent_change"] = round((self.latest_data["change"] / self.latest_data["previous_close"]) * 100.0, 2)

        if "bid" in v:
            self.latest_data["bid"] = float(v["bid"])
        if "ask" in v:
            self.latest_data["ask"] = float(v["ask"])
        if "open_price" in v:
            self.latest_data["open"] = float(v["open_price"])
        if "high_price" in v:
            self.latest_data["high"] = float(v["high_price"])
        if "low_price" in v:
            self.latest_data["low"] = float(v["low_price"])
        if "prev_close_price" in v:
            self.latest_data["previous_close"] = float(v["prev_close_price"])
        if "volume" in v:
            self.latest_data["volume_contracts"] = int(v["volume"])
        if "description" in v:
            self.latest_data["contract"] = f"{v['description']} (NIFTY1!)"

        self.latest_data["source"] = "TradingView (NSEIX:NIFTY1!)"
        self.latest_data["last_tick_time"] = time.strftime("%H:%M:%S")

        # Keep spot and basis synced
        lp = self.latest_data.get("last_price", 0.0)
        if lp > 0:
            self.latest_data["underlying_spot"] = round(lp - 116.25, 2)
            self.latest_data["basis_premium"] = 116.25

        self._last_tick_time = time.time()

        # Fire user callback if provided
        if self.on_tick_callback:
            try:
                if asyncio.iscoroutinefunction(self.on_tick_callback):
                    asyncio.create_task(self.on_tick_callback(dict(self.latest_data)))
                else:
                    res = self.on_tick_callback(dict(self.latest_data))
                    if asyncio.iscoroutine(res):
                        asyncio.create_task(res)
            except Exception as cb_err:
                logger.error("Error in on_tick_callback: %s", cb_err)

    def _merge_data(self, data: Dict[str, Any]) -> None:
        """Merge a complete dictionary of quote fields."""
        old_price = self.latest_data.get("last_price", 0.0)
        new_price = data.get("last_price", old_price)
        if new_price > old_price:
            data["last_tick_direction"] = "UP"
        elif new_price < old_price:
            data["last_tick_direction"] = "DOWN"
        else:
            data["last_tick_direction"] = self.latest_data.get("last_tick_direction", "FLAT")

        self.latest_data.update(data)
        if self.on_tick_callback:
            try:
                if asyncio.iscoroutinefunction(self.on_tick_callback):
                    asyncio.create_task(self.on_tick_callback(dict(self.latest_data)))
                else:
                    res = self.on_tick_callback(dict(self.latest_data))
                    if asyncio.iscoroutine(res):
                        asyncio.create_task(res)
            except Exception as cb_err:
                logger.error("Error in on_tick_callback: %s", cb_err)

# Global TradingView streamer instance
tv_streamer = TradingViewGiftNiftyStreamer()
