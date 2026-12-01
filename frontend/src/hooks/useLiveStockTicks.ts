'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { getApiBase, getWsBase } from '@/config/api';

export interface StockTickData {
  symbol: string;
  ltp: number;
  change: number;
  percent_change: number;
  open: number;
  high: number;
  low: number;
  high_52w?: number;
  low_52w?: number;
  previous_close: number;
  volume: number;
  bid: number;
  ask: number;
  last_tick_direction: 'UP' | 'DOWN' | 'FLAT';
  last_tick_time: string;
  data_status?: string;
  feed_source?: string;
}

export interface MarketStatusDetail {
  is_open: boolean;
  status: string;
  market_state: string;
  badge: string;
  headline: string;
  reason_category: string;
  reason: string;
  detailed_explanation: string;
  next_session: string;
  trading_hours: string;
  holiday_name?: string;
  holiday_desc?: string;
  current_time_ist?: string;
  exchange: string;
  settlement_note?: string;
}

export interface GiftNiftyLive {
  name: string;
  symbol: string;
  exchange: string;
  contract: string;
  source?: string;
  tv_symbol?: string;
  last_price: number;
  change: number;
  percent_change: number;
  open: number;
  high: number;
  low: number;
  high_52w?: number;
  low_52w?: number;
  previous_close: number;
  underlying_spot: number;
  basis_premium: number;
  volume_contracts: number;
  session_info: {
    is_open: boolean;
    session: string;
    session_name: string;
    status_label: string;
    trading_hours: string;
    badge: string;
  };
  is_trading_active: boolean;
  trading_session: string;
  badge: string;
  status: string;
  last_tick_direction?: 'UP' | 'DOWN' | 'FLAT';
  last_tick_time?: string;
}

export interface Nifty50Live {
  symbol: string;
  name: string;
  exchange: string;
  instrument_id: string;
  security_id: string;
  ltp: number | null;
  change: number | null;
  percent_change: number | null;
  open?: number | null;
  high?: number | null;
  low?: number | null;
  previous_close?: number | null;
  last_tick_direction?: 'UP' | 'DOWN' | 'FLAT';
  last_tick_time?: string;
  timestamp?: string | number | null;
  freshness_age_ms?: number | null;
  data_status: string;
  source: string;
  is_available: boolean;
  message?: string;
}

export function useLiveStockTicks() {
  const [ticks, setTicks] = useState<Record<string, StockTickData>>({});
  const [giftNifty, setGiftNifty] = useState<GiftNiftyLive | null>(null);
  const [nifty50, setNifty50] = useState<Nifty50Live | null>(null);
  const [flashMap, setFlashMap] = useState<Record<string, 'UP' | 'DOWN'>>({});
  const [giftFlash, setGiftFlash] = useState<'UP' | 'DOWN' | null>(null);
  const [isConnected, setIsConnected] = useState<boolean>(false);
  const [isMarketOpen, setIsMarketOpen] = useState<boolean>(false);
  const [marketStatus, setMarketStatus] = useState<string>('');
  const [marketStatusDetail, setMarketStatusDetail] = useState<MarketStatusDetail | null>(null);
  const [tickCount, setTickCount] = useState<number>(0);
  const [lastTickTime, setLastTickTime] = useState<string>('');

  const isMarketOpenRef = useRef<boolean>(false);
  const flashTimeouts = useRef<Record<string, NodeJS.Timeout>>({});
  const giftFlashTimeout = useRef<NodeJS.Timeout | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const pendingTicksRef = useRef<StockTickData[]>([]);
  const rafIdRef = useRef<number | null>(null);

  const handleIncomingTicks = useCallback((updatedList: StockTickData[]) => {
    if (!updatedList || updatedList.length === 0) return;

    const newFlash: Record<string, 'UP' | 'DOWN'> = {};

    setTicks((prev) => {
      const next = { ...prev };
      for (const item of updatedList) {
        const old = prev[item.symbol];
        if (old && old.ltp !== item.ltp && isMarketOpenRef.current) {
          const dir = item.ltp > old.ltp ? 'UP' : 'DOWN';
          newFlash[item.symbol] = dir;
        }
        next[item.symbol] = item;
      }
      return next;
    });

    // Trigger visual tick flash animation only during active market hours
    if (isMarketOpenRef.current && Object.keys(newFlash).length > 0) {
      setFlashMap((prev) => ({ ...prev, ...newFlash }));

      for (const sym of Object.keys(newFlash)) {
        if (flashTimeouts.current[sym]) {
          clearTimeout(flashTimeouts.current[sym]);
        }
        flashTimeouts.current[sym] = setTimeout(() => {
          setFlashMap((prev) => {
            const copy = { ...prev };
            delete copy[sym];
            return copy;
          });
        }, 500);
      }
    }

    setTickCount((prev) => prev + updatedList.length);
    setLastTickTime(new Date().toLocaleTimeString());
  }, []);

  // RequestAnimationFrame (RAF) Micro-Batcher (Zero main-thread blocking, 60 FPS synchronized)
  const scheduleBatchFlush = useCallback((ticks: StockTickData[]) => {
    if (!ticks || ticks.length === 0) return;
    pendingTicksRef.current.push(...ticks);

    if (rafIdRef.current === null && typeof window !== 'undefined') {
      rafIdRef.current = window.requestAnimationFrame(() => {
        rafIdRef.current = null;
        const currentBatch = pendingTicksRef.current;
        pendingTicksRef.current = [];
        if (currentBatch.length > 0) {
          handleIncomingTicks(currentBatch);
        }
      });
    }
  }, [handleIncomingTicks]);

  useEffect(() => {
    let sse: EventSource | null = null;
    let pollInterval: NodeJS.Timeout | null = null;

    const apiBase = getApiBase();
    const wsBase = getWsBase();

    let reconnectTimer: NodeJS.Timeout | null = null;
    let isCleanedUp = false;

    // 1. Initial REST snapshot to instantly populate prices with 0ms delay
    const fetchInitialSnapshot = async () => {
      try {
        const res = await fetch(`${apiBase}/api/stocks/live-ticks`);
        if (res.ok) {
          const data = await res.json();
          if (data.stocks) {
            const initialMap: Record<string, StockTickData> = {};
            data.stocks.forEach((s: StockTickData) => {
              initialMap[s.symbol] = s;
            });
            setTicks(initialMap);
            setIsConnected(true);
            if (data.gift_nifty) {
              setGiftNifty(data.gift_nifty);
            }
            if (data.nifty_50) {
              setNifty50(data.nifty_50);
            }
            const openState = Boolean(data.is_market_open);
            setIsMarketOpen(openState);
            isMarketOpenRef.current = openState;
            if (!openState) {
              setFlashMap({});
              setGiftFlash(null);
            }
            if (data.market_status) {
              setMarketStatus(data.market_status);
            }
            if (data.market_status_detail) {
              setMarketStatusDetail(data.market_status_detail);
            }
          }
        }
      } catch (err) {
        console.warn('Initial tick snapshot waiting for backend:', err);
      }
    };

    fetchInitialSnapshot();

    // 2. WebSocket connection with automatic exponential-free reconnection loop
    const connectWebSocket = () => {
      if (isCleanedUp) return;

      try {
        const ws = new WebSocket(`${wsBase}/ws/live-ticks`);
        wsRef.current = ws;

        ws.onopen = () => {
          setIsConnected(true);
          // If polling fallback was active, clear it now that WebSocket is alive
          if (pollInterval) {
            clearInterval(pollInterval);
            pollInterval = null;
          }
        };

        ws.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);
            if (data.type === 'SNAPSHOT') {
              if (data.stocks) {
                const snapshotMap: Record<string, StockTickData> = {};
                data.stocks.forEach((s: StockTickData) => {
                  snapshotMap[s.symbol] = s;
                });
                setTicks(snapshotMap);
              }
              if (data.gift_nifty) {
                setGiftNifty(data.gift_nifty);
              }
              const openState = Boolean(data.is_market_open);
              setIsMarketOpen(openState);
              isMarketOpenRef.current = openState;
              if (!openState) {
                setFlashMap({});
                setGiftFlash(null);
              }
              if (data.market_status) {
                setMarketStatus(data.market_status);
              }
              if (data.market_status_detail) {
                setMarketStatusDetail(data.market_status_detail);
              }
            } else if (data.type === 'TICK' && data.ticks) {
              scheduleBatchFlush(data.ticks);
            } else if (data.type === 'GIFT_NIFTY_TICK' && data.gift_nifty) {
              const g = data.gift_nifty;
              setGiftNifty((prev) => {
                if (prev && prev.last_price !== g.last_price) {
                  const dir = g.last_price > prev.last_price ? 'UP' : 'DOWN';
                  setGiftFlash(dir);
                  if (giftFlashTimeout.current) clearTimeout(giftFlashTimeout.current);
                  giftFlashTimeout.current = setTimeout(() => setGiftFlash(null), 600);
                }
                return g;
              });
            } else if (data.type === 'NIFTY_TICK' && data.nifty_50) {
              setNifty50(data.nifty_50);
            }
          } catch (e) {
            console.error('Error parsing tick message:', e);
          }
        };

        ws.onerror = () => {
          fallbackToPolling();
          scheduleReconnect();
        };

        ws.onclose = () => {
          setIsConnected(false);
          fallbackToPolling();
          scheduleReconnect();
        };
      } catch (e) {
        fallbackToPolling();
        scheduleReconnect();
      }
    };

    const scheduleReconnect = () => {
      if (isCleanedUp || reconnectTimer) return;
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        if (!isCleanedUp) {
          // Immediate initial snapshot for 0ms render before WebSocket handshakes
    fetch(`${apiBase}/api/stocks/live-ticks`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data || isCleanedUp) return;
        if (data.stocks && data.stocks.length > 0) {
          handleIncomingTicks(data.stocks);
        }
        if (data.gift_nifty) setGiftNifty(data.gift_nifty);
        if (data.nifty_50) setNifty50(data.nifty_50);
        if (data.market_status_detail) setMarketStatusDetail(data.market_status_detail);
      })
      .catch(() => {});

    connectWebSocket();
        }
      }, 2500);
    };

    // 3. Fallback to polling when WebSocket is temporarily offline
    const fallbackToPolling = () => {
      if (pollInterval || isCleanedUp) return;
      pollInterval = setInterval(async () => {
        try {
          const res = await fetch(`${apiBase}/api/stocks/live-ticks`);
          if (res.ok) {
            const data = await res.json();
            const openState = Boolean(data.is_market_open);
            setIsMarketOpen(openState);
            isMarketOpenRef.current = openState;

            if (data.stocks && data.stocks.length > 0) {
              handleIncomingTicks(data.stocks);
            }
            if (data.gift_nifty) {
              setGiftNifty(data.gift_nifty);
            }
            if (data.nifty_50) {
              setNifty50(data.nifty_50);
            }
            setIsConnected(true);
            if (data.market_status) {
              setMarketStatus(data.market_status);
            }
            if (data.market_status_detail) {
              setMarketStatusDetail(data.market_status_detail);
            }
          }
        } catch (e) {}
      }, 1000);
    };

    // Immediate initial snapshot for 0ms render before WebSocket handshakes
    fetch(`${apiBase}/api/stocks/live-ticks`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data || isCleanedUp) return;
        if (data.stocks && data.stocks.length > 0) {
          handleIncomingTicks(data.stocks);
        }
        if (data.gift_nifty) setGiftNifty(data.gift_nifty);
        if (data.nifty_50) setNifty50(data.nifty_50);
        if (data.market_status_detail) setMarketStatusDetail(data.market_status_detail);
      })
      .catch(() => {});

    connectWebSocket();

    return () => {
      isCleanedUp = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (rafIdRef.current !== null && typeof window !== 'undefined') {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      if (wsRef.current) wsRef.current.close();
      if (pollInterval) clearInterval(pollInterval);
      if (giftFlashTimeout.current) clearTimeout(giftFlashTimeout.current);
      Object.values(flashTimeouts.current).forEach(clearTimeout);
    };
  }, [handleIncomingTicks, scheduleBatchFlush]);

  return {
    ticks,
    giftNifty,
    nifty50,
    giftFlash,
    flashMap,
    isConnected,
    isMarketOpen,
    marketStatus,
    marketStatusDetail,
    tickCount,
    lastTickTime,
  };
}
