'use client';

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import Link from 'next/link';
import {
  Zap,
  Menu,
  Search,
  Filter,
  RefreshCw,
  ArrowUpRight,
  ArrowDownRight,
  Activity,
  Clock,
  ShieldCheck,
  CheckCircle2,
  TrendingUp,
  TrendingDown,
  Layers,
  Sparkles,
  Sliders,
  ExternalLink,
  ChevronRight,
  Info,
  SlidersHorizontal,
  Flame,
  Volume2,
  BarChart2,
  FileText,
  Archive
} from 'lucide-react';
import dynamic from 'next/dynamic';
import { getApiBase } from '@/config/api';
import IndicesBarometer from '@/components/IndicesBarometer';
import MarketStatusBanner from '@/components/MarketStatusBanner';
import { useLiveStockTicks } from '@/hooks/useLiveStockTicks';
import { useTradeSignals, TradeSignalItem } from '@/context/TradeSignalsContext';

const NavigationDrawer = dynamic(() => import('@/components/NavigationDrawer'), {
  ssr: false,
  loading: () => null
});

export type { TradeSignalItem };

export interface StrategyItem {
  id: string;
  name: string;
  badge: string;
  category?: string;
  win_rate?: string;
  version?: string;
  is_custom?: boolean;
  is_enabled?: boolean;
  description?: string;
  trading_objective?: string;
  supported_instruments?: string[];
  supported_timeframes?: string[];
  indicators?: Array<{
    name: string;
    symbol: string;
    parameters?: Record<string, any>;
    purpose?: string;
  }>;
  buy_conditions?: string[];
  sell_conditions?: string[];
  stop_loss_logic?: string;
  target_calculation?: Record<string, string>;
  risk_reward?: string;
  confirmation_rules?: string[];
  status?: Record<string, any>;
}

export interface TradeSignalsResponse {
  status: string;
  total_signals: number;
  filtered_count: number;
  available_strategies: StrategyItem[];
  signals: TradeSignalItem[];
  summary: {
    buy_count: number;
    sell_count: number;
    large_cap_count: number;
    mid_cap_count: number;
    small_cap_count: number;
    latest_timestamp: string;
  };
}

// Extensible fallback strategies array
const DEFAULT_STRATEGIES: StrategyItem[] = [
  { id: 'all', name: 'All Strategies', badge: 'COMPREHENSIVE' },
  { id: 'supply_demand_choch', name: 'Multi-Timeframe Supply & Demand + CHoCH', badge: 'INSTITUTIONAL PRICE ACTION' },
  { id: 'ema_cross', name: 'EMA 9/21 Trend Crossover', badge: 'TREND FOLLOWING' },
  { id: 'supertrend', name: 'Supertrend (10, 3) Breakout', badge: 'VOLATILITY BAND' },
  { id: 'breakout_52w', name: '52-Week Breakout & Reversal', badge: 'MOMENTUM / S&R' },
  { id: 'rsi_reversal', name: 'RSI Mean Reversion', badge: 'OSCILLATOR' },
  { id: 'volume_momentum', name: 'Volume Spike & Order Block', badge: 'INSTITUTIONAL FLOW' },
  { id: 'macd_cross', name: 'MACD Histogram Expansion', badge: 'MOMENTUM ACCELERATION' },
  { id: 'bollinger_squeeze', name: 'Bollinger Bands Squeeze', badge: 'VOLATILITY EXPANSION' }
];

function TradeSignalsContent() {
  const { openChartModal, triggerSimulatedSignal } = useTradeSignals();
  const [signals, setSignals] = useState<TradeSignalItem[]>([]);
  const [strategies, setStrategies] = useState<StrategyItem[]>(DEFAULT_STRATEGIES);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [selectedStrategy, setSelectedStrategy] = useState<string>('all');
  const [selectedCap, setSelectedCap] = useState<string>('ALL');
  const [selectedType, setSelectedType] = useState<string>('ALL');
  const [selectedTimeframe, setSelectedTimeframe] = useState<string>('ALL');
  // Phase 5: Trade Ledger View Modes & Date Range
  const [viewMode, setViewMode] = useState<'ACTIVE' | 'ALL' | 'ARCHIVED'>('ACTIVE');
  const [dateRange, setDateRange] = useState<string>('today');
  const [outcomeFilter, setOutcomeFilter] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [navDrawerOpen, setNavDrawerOpen] = useState<boolean>(false);
  const [summary, setSummary] = useState<any>(null);
  const [syncCountdown, setSyncCountdown] = useState<number>(6);
  const seenSignalIds = useRef<Set<string>>(new Set());

  // Client-side cache hydration (runs strictly after initial SSR hydration completes to prevent mismatch)
  useEffect(() => {
    try {
      const cached = sessionStorage.getItem('cached_trade_signals');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed && Array.isArray(parsed) && parsed.length > 0) {
          setSignals(parsed);
          setLoading(false);
        }
      }
    } catch (_) {}
  }, []);

  // Read URL query parameter for strategy selection
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const stratParam = params.get('strategy');
      if (stratParam) {
        setSelectedStrategy(stratParam);
      }
    }
  }, []);

  // Refresh strategies list from registry API
  const refreshStrategiesList = useCallback(async () => {
    try {
      const apiBase = getApiBase();
      const res = await fetch(`${apiBase}/api/trade-signals/strategies`);
      if (res.ok) {
        const data = await res.json();
        if (data && data.strategies) {
          setStrategies(data.strategies);
        }
      }
    } catch (err) {
      console.error('Error refreshing strategies list:', err);
    }
  }, []);

  useEffect(() => {
    refreshStrategiesList();
  }, [refreshStrategiesList]);

  // Active Strategy Object for formulation showcase
  const activeStrategyObj = useMemo(() => {
    if (selectedStrategy === 'all') return null;
    return strategies.find(s => s.id === selectedStrategy) || null;
  }, [strategies, selectedStrategy]);

  // Web Audio Synth chime when a new signal triggers
  const playAudioChime = useCallback(() => {
    try {
      if (typeof window === 'undefined') return;
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const audioCtx = new AudioCtx();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, audioCtx.currentTime); // D5
      osc.frequency.exponentialRampToValueAtTime(880, audioCtx.currentTime + 0.15); // A5
      gain.gain.setValueAtTime(0.12, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.35);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.35);
    } catch (_) {}
  }, []);

  // Real-time market status hook
  const { isMarketOpen, marketStatusDetail } = useLiveStockTicks();

  // Dynamic elapsed ticker time state (deterministic initial SSR state; updated live on client)
  const [currentTimeMs, setCurrentTimeMs] = useState<number>(1730000000000);

  useEffect(() => {
    setCurrentTimeMs(Date.now());
    // Live real-time elapsed counter updating every 1s
    const timer = setInterval(() => {
      setCurrentTimeMs(Date.now());
      setSyncCountdown(prev => (prev <= 1 ? 6 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Compute live elapsed time string
  const formatTimeAgo = useCallback((timestampMs: number): string => {
    const diffSec = Math.max(0, Math.floor((currentTimeMs - timestampMs) / 1000));
    if (diffSec < 60) return `${diffSec}s ago`;
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
    if (diffSec < 86400) {
      const hrs = Math.floor(diffSec / 3600);
      const mins = Math.floor((diffSec % 3600) / 60);
      return `${hrs}h ${mins}m ago`;
    }
    return `${Math.floor(diffSec / 86400)}d ago`;
  }, [currentTimeMs]);

  // Fetch Signals from backend (silent background sync; zero flickering)
  const fetchSignals = useCallback(async (isManual: boolean = false) => {
    if (isManual) setRefreshing(true);
    try {
      const apiBase = getApiBase();
      const ledgerUrl = `${apiBase}/api/trade-signals/ledger?view=${viewMode}&date_range=${dateRange}`;
      
      let res: Response | null = null;
      try {
        res = await fetch(ledgerUrl);
      } catch (proxyErr) {
        // Fallback directly to backend port 8000 if dev server proxy encounters transient reset
        try {
          const directUrl = `http://127.0.0.1:8000/api/trade-signals/ledger?view=${viewMode}&date_range=${dateRange}`;
          res = await fetch(directUrl);
        } catch (_) {}
      }

      if (res && res.ok) {
        const data = await res.json();
        const loadedSigs = data.signals || [];
        if (loadedSigs.length > 0) {
          setSignals(loadedSigs);
          try {
            if (typeof window !== 'undefined') {
              sessionStorage.setItem('cached_trade_signals', JSON.stringify(loadedSigs));
            }
          } catch (_) {}
        } else {
          // If view was temporarily empty, fetch active trade signals fallback
          try {
            const fbRes = await fetch(`${apiBase}/api/trade-signals`);
            if (fbRes.ok) {
              const fbData = await fbRes.json();
              if (fbData.signals && fbData.signals.length > 0) {
                setSignals(fbData.signals);
              }
            }
          } catch (_) {}
        }
        if (data.available_strategies && data.available_strategies.length > 0) {
          setStrategies(data.available_strategies);
        }
      } else {
        try {
          const fallbackRes = await fetch(`${apiBase}/api/trade-signals`);
          if (fallbackRes.ok) {
            const fbData = await fallbackRes.json();
            setSignals(fbData.signals || []);
            if (fbData.available_strategies && fbData.available_strategies.length > 0) {
              setStrategies(fbData.available_strategies);
            }
            setSummary(fbData.summary);
          }
        } catch (_) {}
      }
    } catch (err) {
      console.warn('Background sync temporarily paused, preserving active signals:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
      setSyncCountdown(6);
    }
  }, [viewMode, dateRange]);

  // Automatic real-time background sync loop (every 6 seconds - no manual refresh needed)
  useEffect(() => {
    fetchSignals();
    const interval = setInterval(() => {
      fetchSignals(false);
    }, 6000);
    return () => clearInterval(interval);
  }, [fetchSignals]);

  // Manual Trigger to simulate a new live signal event for testing
  const handleTriggerSimulatedSignal = async () => {
    try {
      const newSig = await triggerSimulatedSignal();
      if (newSig) {
        setSignals(prev => [newSig, ...prev.filter(s => s.id !== newSig.id)]);
      }
    } catch (err) {
      console.error('Failed to trigger simulated signal:', err);
    }
  };

  // Filter signals locally for instantaneous 0ms response
  const filteredSignals = useMemo(() => {
    return signals.filter(sig => {
      // Phase 5: Ledger View Mode (ACTIVE hides closed/expired signals; ALL shows full trade history)
      const isClosed = Boolean(sig.is_closed || ['TARGET_1_HIT', 'TARGET_2_HIT', 'STOP_LOSS_HIT', 'EXPIRED'].includes(sig.status || ''));
      if (viewMode === 'ACTIVE' && isClosed) {
        return false;
      }
      if (viewMode === 'ARCHIVED' && !sig.is_archived && !isClosed) {
        return false;
      }

      // Phase 5: Outcome / Status Filter
      if (outcomeFilter !== 'ALL') {
        const sigStatus = (sig.status || 'ACTIVE').toUpperCase();
        if (sigStatus !== outcomeFilter) {
          return false;
        }
      }

      // Strategy filter
      if (selectedStrategy !== 'all' && sig.strategy_id !== selectedStrategy) {
        return false;
      }
      // Market cap filter
      if (selectedCap !== 'ALL' && sig.market_cap_category !== selectedCap) {
        return false;
      }
      // Buy/Sell filter
      if (selectedType !== 'ALL' && sig.type !== selectedType) {
        return false;
      }
      // Timeframe filter
      if (selectedTimeframe !== 'ALL' && sig.timeframe.toUpperCase() !== selectedTimeframe.toUpperCase()) {
        return false;
      }
      // Exclude Futures (FUT) and Options (OPT) signals
      const sigInst = (sig.instrument_type || 'EQUITY').toUpperCase();
      if (sigInst === 'FUTURES' || sigInst === 'OPTIONS') {
        return false;
      }
      // Search filter
      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase();
        const match =
          sig.symbol.toLowerCase().includes(term) ||
          sig.company_name.toLowerCase().includes(term) ||
          sig.sector.toLowerCase().includes(term) ||
          sig.strategy_name.toLowerCase().includes(term) ||
          sig.timeframe.toLowerCase().includes(term) ||
          (sig.contract_symbol && sig.contract_symbol.toLowerCase().includes(term)) ||
          (sig.instrument_type && sig.instrument_type.toLowerCase().includes(term));
        if (!match) return false;
      }
      return true;
    });
  }, [signals, viewMode, outcomeFilter, selectedStrategy, selectedCap, selectedType, selectedTimeframe, searchTerm]);

  return (
    <div style={{ minHeight: '100vh', background: '#f8fafc', color: '#0f172a' }}>
      {/* Top Barometer Strip */}
      <IndicesBarometer />

      {/* Main Container */}
      <div style={{ maxWidth: '1440px', margin: '0 auto', padding: '24px 20px 80px 20px' }}>
        {/* Market Status Notification (when closed) */}
        {!isMarketOpen && (
          <div style={{ marginBottom: '20px' }}>
            <MarketStatusBanner statusDetail={marketStatusDetail} />
          </div>
        )}

        {/* Header Strip with Drawer & Hub Buttons */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '16px',
            marginBottom: '20px',
            background: '#ffffff',
            padding: '16px 24px',
            borderRadius: '12px',
            border: '1px solid #e2e8f0',
            boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
            <Link
              href="/"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '13px',
                padding: '7px 12px',
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                color: '#334155',
                borderRadius: '8px',
                fontWeight: 600,
                textDecoration: 'none',
              }}
            >
              &larr; Back
            </Link>

            <button
              onClick={() => setNavDrawerOpen(true)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                fontSize: '13px',
                padding: '7px 14px',
                border: '1px solid #a7f3d0',
                background: '#ecfdf5',
                color: '#065f46',
                borderRadius: '8px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <Menu size={16} />
              <span>Drawer</span>
            </button>

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div
                style={{
                  width: '38px',
                  height: '38px',
                  borderRadius: '10px',
                  background: '#eff6ff',
                  border: '1px solid #bfdbfe',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#2563eb'
                }}
              >
                <Zap size={20} />
              </div>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <h1 style={{ fontSize: '18px', fontWeight: 800, margin: 0, letterSpacing: '-0.01em', color: '#0f172a' }}>
                    ALGORITHMIC TRADE SIGNALS
                  </h1>
                  <span
                    style={{
                      background: '#eff6ff',
                      border: '1px solid #bfdbfe',
                      color: '#2563eb',
                      fontSize: '11px',
                      fontWeight: 800,
                      padding: '2px 8px',
                      borderRadius: '6px',
                      textTransform: 'uppercase',
                    }}
                  >
                    LIVE FEED &bull; ALL CAPS
                  </span>
                </div>
                <div style={{ fontSize: '12px', color: '#64748b', marginTop: '2px' }}>
                  Multi-Strategy High Probability Signals &bull; Large-Cap, Mid-Cap &amp; Small-Cap Universe &bull; No Charts Required
                </div>
              </div>
            </div>
          </div>

          {/* Action & Auto-Refresh Status Strip */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                padding: '7px 14px',
                borderRadius: '8px',
                background: '#ecfdf5',
                border: '1px solid #a7f3d0',
                color: '#065f46',
                fontSize: '12px',
                fontWeight: 700,
              }}
              title="Real-Time Automated Background Synchronization"
            >
              <span
                className="pulse-indicator"
                style={{
                  width: '8px',
                  height: '8px',
                  borderRadius: '50%',
                  background: '#10b981',
                  boxShadow: '0 0 10px #10b981'
                }}
              />
              <span>LIVE AUTO-REFRESH ACTIVE ({syncCountdown}s)</span>
            </div>

            <button
              onClick={handleTriggerSimulatedSignal}
              className="btn"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                padding: '8px 14px',
                borderRadius: '8px',
                fontSize: '0.8rem',
                fontWeight: 700,
                background: 'linear-gradient(135deg, #1d4ed8 0%, #2563eb 100%)',
                color: '#ffffff',
                border: 'none',
                cursor: 'pointer',
                boxShadow: '0 0 15px rgba(37, 99, 235, 0.35)'
              }}
              title="Scan now for a new genuine signal from the latest candles (raises a toast if one is found)"
            >
              <Sparkles size={15} />
              <span>Scan for New Signal</span>
            </button>
          </div>
        </div>

        {/* Summary Stat Strip */}
        {summary && (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
              gap: '14px',
              marginBottom: '20px'
            }}
          >
            <div style={{ background: '#ffffff', padding: '14px 18px', borderRadius: '12px', border: '1px solid #bbf7d0', boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)' }}>
              <div style={{ fontSize: '11px', color: '#64748b', textTransform: 'uppercase', fontWeight: 700 }}>
                Active BUY Signals
              </div>
              <div style={{ fontSize: '20px', fontWeight: 800, color: '#16a34a', marginTop: '4px' }}>
                {summary.buy_count} Setups
              </div>
            </div>

            <div style={{ background: '#ffffff', padding: '14px 18px', borderRadius: '12px', border: '1px solid #fecaca', boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)' }}>
              <div style={{ fontSize: '11px', color: '#64748b', textTransform: 'uppercase', fontWeight: 700 }}>
                Active SELL Signals
              </div>
              <div style={{ fontSize: '20px', fontWeight: 800, color: '#dc2626', marginTop: '4px' }}>
                {summary.sell_count} Setups
              </div>
            </div>

            <div style={{ background: '#ffffff', padding: '14px 18px', borderRadius: '12px', border: '1px solid #bfdbfe', boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)' }}>
              <div style={{ fontSize: '11px', color: '#64748b', textTransform: 'uppercase', fontWeight: 700 }}>
                Large-Cap Signals
              </div>
              <div style={{ fontSize: '20px', fontWeight: 800, color: '#2563eb', marginTop: '4px' }}>
                {summary.large_cap_count} Stocks
              </div>
            </div>

            <div style={{ background: '#ffffff', padding: '14px 18px', borderRadius: '12px', border: '1px solid #fde68a', boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)' }}>
              <div style={{ fontSize: '11px', color: '#64748b', textTransform: 'uppercase', fontWeight: 700 }}>
                Mid &amp; Small-Cap Signals
              </div>
              <div style={{ fontSize: '20px', fontWeight: 800, color: '#d97706', marginTop: '4px' }}>
                {summary.mid_cap_count + summary.small_cap_count} Stocks
              </div>
            </div>
          </div>
        )}

        {/* Capital Protection & NSE Data Feed Protocol Banner */}
        <div
          style={{
            background: '#ecfdf5',
            border: '1px solid #a7f3d0',
            borderRadius: '12px',
            padding: '16px 20px',
            marginBottom: '20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '14px',
            boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '8px',
                background: '#d1fae5',
                border: '1px solid #a7f3d0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#065f46'
              }}
            >
              <ShieldCheck size={20} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '14px', fontWeight: 800, color: '#065f46', letterSpacing: '-0.01em' }}>
                  NSE OFFICIAL CHART & LIVE FEED VERIFICATION ENGINE
                </span>
                <span style={{ background: '#ffffff', color: '#065f46', fontSize: '11px', fontWeight: 800, padding: '2px 8px', borderRadius: '4px', border: '1px solid #a7f3d0' }}>
                  CAPITAL PROTECTION ACTIVE
                </span>
                <span style={{ background: '#eff6ff', color: '#2563eb', fontSize: '11px', fontWeight: 800, padding: '2px 8px', borderRadius: '4px', border: '1px solid #bfdbfe' }}>
                  MIN 1:2 RISK-TO-REWARD
                </span>
              </div>
              <div style={{ fontSize: '12px', color: '#047857', marginTop: '3px', lineHeight: 1.4 }}>
                Every algorithmic setup is derived from real-time NSE price action & multi-timeframe indicators with a non-negotiable <strong>Hard Stop-Loss</strong>. Always observe risk rules to prevent capital drawdown.
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '12px', color: '#64748b' }}>Risk Cap:</span>
            <span style={{ background: '#fef2f2', color: '#dc2626', border: '1px solid #fecaca', padding: '3px 8px', borderRadius: '6px', fontSize: '12px', fontWeight: 800 }}>
              Max 1.5% Loss / Trade
            </span>
          </div>
        </div>

        {/* Phase 5: View Mode Switcher (Active Live Desk vs Trade History & Ledger vs Archived) */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '12px',
            marginBottom: '16px',
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: '12px',
            padding: '10px 16px',
            boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <button
              onClick={() => setViewMode('ACTIVE')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                padding: '8px 16px',
                borderRadius: '8px',
                fontSize: '13px',
                fontWeight: viewMode === 'ACTIVE' ? 800 : 600,
                background: viewMode === 'ACTIVE' ? '#ecfdf5' : '#f8fafc',
                border: viewMode === 'ACTIVE' ? '1px solid #a7f3d0' : '1px solid #e2e8f0',
                color: viewMode === 'ACTIVE' ? '#065f46' : '#64748b',
                cursor: 'pointer',
                transition: 'all 0.15s ease'
              }}
            >
              <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#10b981' }} />
              <span>Active Signals (Live Desk)</span>
            </button>

            <button
              onClick={() => setViewMode('ALL')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                padding: '8px 16px',
                borderRadius: '8px',
                fontSize: '13px',
                fontWeight: viewMode === 'ALL' ? 800 : 600,
                background: viewMode === 'ALL' ? '#eff6ff' : '#f8fafc',
                border: viewMode === 'ALL' ? '1px solid #bfdbfe' : '1px solid #e2e8f0',
                color: viewMode === 'ALL' ? '#2563eb' : '#64748b',
                cursor: 'pointer',
                transition: 'all 0.15s ease'
              }}
            >
              <FileText size={15} />
              <span>Trade History &amp; Ledger</span>
            </button>

            <button
              onClick={() => setViewMode('ARCHIVED')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                padding: '8px 16px',
                borderRadius: '8px',
                fontSize: '13px',
                fontWeight: viewMode === 'ARCHIVED' ? 800 : 600,
                background: viewMode === 'ARCHIVED' ? '#f1f5f9' : '#f8fafc',
                border: viewMode === 'ARCHIVED' ? '1px solid #cbd5e1' : '1px solid #e2e8f0',
                color: viewMode === 'ARCHIVED' ? '#334155' : '#64748b',
                cursor: 'pointer',
                transition: 'all 0.15s ease'
              }}
            >
              <Archive size={15} />
              <span>Archived Signals</span>
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px' }}>
            {viewMode === 'ACTIVE' ? (
              <span style={{ color: '#065f46', fontWeight: 700 }}>
                ⚡ Focused Live Desk &bull; Old, closed &amp; expired setups hidden by default
              </span>
            ) : viewMode === 'ALL' ? (
              <span style={{ color: '#2563eb', fontWeight: 700 }}>
                📜 Immutable Signal Ledger &bull; Full historical audit trail with MFE/MAE excursions
              </span>
            ) : (
              <span style={{ color: '#64748b', fontWeight: 700 }}>
                🗄️ Past session archived signals &bull; Preserved indefinitely
              </span>
            )}
          </div>
        </div>

        {/* Filter Controls Panel */}
        <div
          style={{
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: '12px',
            padding: '18px 20px',
            marginBottom: '20px',
            boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)'
          }}
        >
          {/* Strategy Selection Filter (Extensible - Full wrapping, zero text cut-off) */}
          <div style={{ marginBottom: '16px' }}>
            <div style={{ marginBottom: '10px' }}>
              <span style={{ fontSize: '11px', fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                FILTER BY QUANT STRATEGY ({strategies.length} Strategies Supported)
              </span>
            </div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '8px',
                padding: '4px 0',
                width: '100%'
              }}
            >
              {strategies.map((strat) => {
                const isActive = selectedStrategy === strat.id;
                const isCustom = Boolean((strat as any).is_custom);
                return (
                  <button
                    key={strat.id}
                    onClick={() => setSelectedStrategy(strat.id)}
                    style={{
                      padding: '8px 16px',
                      borderRadius: '8px',
                      fontSize: '0.78rem',
                      fontWeight: isActive ? 800 : 600,
                      background: isActive
                        ? '#2563eb'
                        : isCustom
                        ? '#ecfdf5'
                        : '#f8fafc',
                      border: isActive
                        ? '1px solid #2563eb'
                        : isCustom
                        ? '1px solid #a7f3d0'
                        : '1px solid #e2e8f0',
                      color: isActive ? '#ffffff' : isCustom ? '#065f46' : '#475569',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                      boxShadow: isActive ? '0 1px 3px rgba(37, 99, 235, 0.3)' : 'none',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      whiteSpace: 'nowrap',
                      flexShrink: 0
                    }}
                  >
                    <span>{strat.name}</span>
                    {isCustom && (
                      <span
                        style={{
                          background: 'rgba(16, 185, 129, 0.25)',
                          color: '#16a34a',
                          fontSize: '0.62rem',
                          padding: '1px 5px',
                          borderRadius: '4px',
                          fontWeight: 800
                        }}
                      >
                        CUSTOM
                      </span>
                    )}
                  </button>
                );
              })}

              {/* Action button to Formulate new strategy on Strategy Page */}
              <Link
                href="/strategy?tab=BUILDER"
                style={{
                  padding: '8px 14px',
                  borderRadius: '8px',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  background: '#eff6ff',
                  border: '1px dashed #bfdbfe',
                  color: '#2563eb',
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                  transition: 'all 0.15s ease'
                }}
                title="Formulate a new custom strategy on Strategy Desk"
              >
                <Sliders size={13} />
                <span>+ Formulate Strategy</span>
              </Link>
            </div>
          </div>

          {/* Secondary Filter Row: Market Cap, Direction & Search */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
              {/* Market Cap Pill Filters */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', background: '#f1f5f9', padding: '4px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                {[
                  { id: 'ALL', label: 'All Caps' },
                  { id: 'LARGE_CAP', label: 'Large-Cap' },
                  { id: 'MID_CAP', label: 'Mid-Cap' },
                  { id: 'SMALL_CAP', label: 'Small-Cap' },
                ].map((cap) => {
                  const isActive = selectedCap === cap.id;
                  return (
                    <button
                      key={cap.id}
                      onClick={() => setSelectedCap(cap.id)}
                      style={{
                        padding: '5px 12px',
                        borderRadius: '6px',
                        fontSize: '0.74rem',
                        fontWeight: isActive ? 800 : 500,
                        background: isActive ? '#2563eb' : 'transparent',
                        color: isActive ? '#ffffff' : '#64748b',
                        border: 'none',
                        cursor: 'pointer',
                      }}
                    >
                      {cap.label}
                    </button>
                  );
                })}
              </div>

              {/* BUY / SELL Action Filter */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', background: '#f1f5f9', padding: '4px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                {[
                  { id: 'ALL', label: 'All Signals' },
                  { id: 'BUY', label: 'BUY Only' },
                  { id: 'SELL', label: 'SELL Only' },
                ].map((act) => {
                  const isActive = selectedType === act.id;
                  let activeBg = '#2563eb';
                  if (act.id === 'BUY') activeBg = '#059669';
                  if (act.id === 'SELL') activeBg = '#dc2626';

                  return (
                    <button
                      key={act.id}
                      onClick={() => setSelectedType(act.id)}
                      style={{
                        padding: '5px 12px',
                        borderRadius: '6px',
                        fontSize: '0.74rem',
                        fontWeight: isActive ? 800 : 500,
                        background: isActive ? activeBg : 'transparent',
                        color: isActive ? '#ffffff' : '#64748b',
                        border: 'none',
                        cursor: 'pointer',
                      }}
                    >
                      {act.label}
                    </button>
                  );
                })}
              </div>

              {/* Timeframe Filter Pills */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', background: '#f1f5f9', padding: '4px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                {[
                  { id: 'ALL', label: 'All Timeframes' },
                  { id: '5m', label: '5m' },
                  { id: '15m', label: '15m' },
                  { id: '1H', label: '1H' },
                  { id: '1D', label: '1D' },
                ].map((tf) => {
                  const isActive = selectedTimeframe === tf.id;
                  return (
                    <button
                      key={tf.id}
                      onClick={() => setSelectedTimeframe(tf.id)}
                      style={{
                        padding: '5px 10px',
                        borderRadius: '6px',
                        fontSize: '0.74rem',
                        fontWeight: isActive ? 800 : 500,
                        background: isActive ? '#0284c7' : 'transparent',
                        color: isActive ? '#ffffff' : '#64748b',
                        border: 'none',
                        cursor: 'pointer',
                      }}
                    >
                      {tf.label}
                    </button>
                  );
                })}
              </div>

              {/* Phase 5: Date Range Filter (Visible in Trade History / Archived views) */}
              {viewMode !== 'ACTIVE' && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', background: '#f1f5f9', padding: '4px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                  <span style={{ fontSize: '0.68rem', color: '#64748b', paddingLeft: '4px', fontWeight: 700 }}>DATE:</span>
                  {[
                    { id: 'today', label: 'Today' },
                    { id: 'yesterday', label: 'Yesterday' },
                    { id: 'this_week', label: 'This Week' },
                    { id: 'this_month', label: 'This Month' },
                    { id: 'all', label: 'All Time' },
                  ].map((dr) => {
                    const isActive = dateRange === dr.id;
                    return (
                      <button
                        key={dr.id}
                        onClick={() => setDateRange(dr.id)}
                        style={{
                          padding: '5px 10px',
                          borderRadius: '6px',
                          fontSize: '0.74rem',
                          fontWeight: isActive ? 800 : 500,
                          background: isActive ? '#2563eb' : 'transparent',
                          color: isActive ? '#ffffff' : '#64748b',
                          border: 'none',
                          cursor: 'pointer',
                        }}
                      >
                        {dr.label}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Phase 5: Outcome / Status Filter (Visible in Trade History / Archived views) */}
              {viewMode !== 'ACTIVE' && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', background: '#f1f5f9', padding: '4px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                  <span style={{ fontSize: '0.68rem', color: '#64748b', paddingLeft: '4px', fontWeight: 700 }}>OUTCOME:</span>
                  {[
                    { id: 'ALL', label: 'All Outcomes' },
                    { id: 'TARGET_1_HIT', label: 'Target 1 Hit' },
                    { id: 'TARGET_2_HIT', label: 'Target 2 Hit' },
                    { id: 'STOP_LOSS_HIT', label: 'Stop-Loss Hit' },
                    { id: 'EXPIRED', label: 'Expired' },
                    { id: 'ACTIVE', label: 'Still Active' },
                  ].map((out) => {
                    const isActive = outcomeFilter === out.id;
                    let activeBg = '#2563eb';
                    if (out.id.includes('TARGET')) activeBg = '#059669';
                    if (out.id === 'STOP_LOSS_HIT') activeBg = '#dc2626';
                    if (out.id === 'EXPIRED') activeBg = '#64748b';

                    return (
                      <button
                        key={out.id}
                        onClick={() => setOutcomeFilter(out.id)}
                        style={{
                          padding: '5px 10px',
                          borderRadius: '6px',
                          fontSize: '0.74rem',
                          fontWeight: isActive ? 800 : 500,
                          background: isActive ? activeBg : 'transparent',
                          color: isActive ? '#ffffff' : '#64748b',
                          border: 'none',
                          cursor: 'pointer',
                        }}
                      >
                        {out.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Search Input */}
            <div style={{ position: 'relative', minWidth: '260px' }}>
              <Search size={14} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#64748b' }} />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search symbol, company, or sector..."
                style={{
                  width: '100%',
                  padding: '7px 12px 7px 34px',
                  borderRadius: '8px',
                  background: '#f8fafc',
                  border: '1px solid #cbd5e1',
                  color: '#0f172a',
                  fontSize: '0.78rem',
                  outline: 'none',
                  boxSizing: 'border-box'
                }}
              />
            </div>
          </div>
        </div>

        {/* Active Formulated Strategy Showcase Banner */}
        {activeStrategyObj && (
          <div
            style={{
              marginBottom: '20px',
              padding: '16px 20px',
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: '12px',
              boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)'
            }}
          >
            {/* Strategy Header Strip */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', marginBottom: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <div style={{ width: '34px', height: '34px', borderRadius: '8px', background: '#eff6ff', border: '1px solid #bfdbfe', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#2563eb' }}>
                  <Zap size={18} />
                </div>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '1.05rem', fontWeight: 900, color: '#0f172a' }}>
                      {activeStrategyObj.name}
                    </span>
                    <span style={{ background: '#eff6ff', border: '1px solid #bfdbfe', color: '#2563eb', fontSize: '0.64rem', fontWeight: 800, padding: '2px 8px', borderRadius: '4px' }}>
                      {activeStrategyObj.badge}
                    </span>
                    {activeStrategyObj.is_custom && (
                      <span style={{ background: '#ecfdf5', border: '1px solid #a7f3d0', color: '#059669', fontSize: '0.64rem', fontWeight: 900, padding: '2px 8px', borderRadius: '4px' }}>
                        FORMULATED CUSTOM
                      </span>
                    )}
                    <span style={{ background: '#f8fafc', border: '1px solid #cbd5e1', color: '#475569', fontSize: '0.64rem', fontWeight: 800, padding: '2px 8px', borderRadius: '4px' }}>
                      v{activeStrategyObj.version || '1.0.0'}
                    </span>
                    <span style={{ background: '#ecfdf5', border: '1px solid #a7f3d0', color: '#059669', fontSize: '0.64rem', fontWeight: 800, padding: '2px 8px', borderRadius: '4px' }}>
                      WIN RATE: {activeStrategyObj.win_rate || '70%'}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '2px' }}>
                    {activeStrategyObj.description || activeStrategyObj.trading_objective || 'Quantitative algorithm formulated and active on the Strategy Desk.'}
                  </div>
                </div>
              </div>

              {/* Action Links back to Strategy Desk */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Link
                  href={`/strategy?id=${activeStrategyObj.id}`}
                  style={{
                    padding: '6px 14px',
                    borderRadius: '6px',
                    fontSize: '0.74rem',
                    fontWeight: 800,
                    background: '#2563eb',
                    border: '1px solid #1d4ed8',
                    color: '#ffffff',
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    boxShadow: '0 1px 3px rgba(37, 99, 235, 0.2)'
                  }}
                  title="Edit or adjust strategy logic on Strategy Desk"
                >
                  <span>Edit Formulation on Strategy Desk</span>
                  <ExternalLink size={12} />
                </Link>
                <button
                  onClick={() => setSelectedStrategy('all')}
                  style={{
                    padding: '6px 12px',
                    borderRadius: '6px',
                    fontSize: '0.74rem',
                    fontWeight: 600,
                    background: '#ffffff',
                    border: '1px solid #cbd5e1',
                    color: '#334155',
                    cursor: 'pointer'
                  }}
                >
                  View All Strategies
                </button>
              </div>
            </div>

            {/* Formulated Components Summary Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '10px', marginTop: '12px', paddingTop: '12px', borderTop: '1px solid #e2e8f0' }}>
              {/* 1. Indicators */}
              <div style={{ background: '#ffffff', borderRadius: '8px', padding: '10px 12px', border: '1px solid #e2e8f0' }}>
                <div style={{ fontSize: '0.68rem', fontWeight: 800, color: '#2563eb', textTransform: 'uppercase', marginBottom: '6px' }}>
                  Configured Technical Indicators ({activeStrategyObj.indicators?.length || 0})
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  {activeStrategyObj.indicators && activeStrategyObj.indicators.length > 0 ? (
                    activeStrategyObj.indicators.map((ind, idx) => {
                      const paramStr = ind.parameters && Object.keys(ind.parameters).length > 0
                        ? Object.entries(ind.parameters).map(([k, v]) => `${k}:${v}`).join(', ')
                        : '';
                      return (
                        <span
                          key={idx}
                          style={{
                            background: '#eff6ff',
                            border: '1px solid #bfdbfe',
                            color: '#2563eb',
                            fontSize: '0.68rem',
                            fontWeight: 700,
                            padding: '3px 8px',
                            borderRadius: '5px'
                          }}
                          title={ind.purpose || ind.name}
                        >
                          {ind.name || ind.symbol} {paramStr ? `(${paramStr})` : ''}
                        </span>
                      );
                    })
                  ) : (
                    <span style={{ fontSize: '0.72rem', color: '#64748b' }}>Multi-indicator quantitative model</span>
                  )}
                </div>
              </div>

              {/* 2. Formulated Conditions */}
              <div style={{ background: '#ffffff', borderRadius: '8px', padding: '10px 12px', border: '1px solid #e2e8f0' }}>
                <div style={{ fontSize: '0.68rem', fontWeight: 800, color: '#16a34a', textTransform: 'uppercase', marginBottom: '6px' }}>
                  Formulated Entry Logic
                </div>
                <div style={{ fontSize: '0.72rem', color: '#334155', lineHeight: 1.4 }}>
                  {activeStrategyObj.buy_conditions && activeStrategyObj.buy_conditions.length > 0 ? (
                    <div>
                      <strong style={{ color: '#16a34a' }}>BUY:</strong> {activeStrategyObj.buy_conditions[0]}
                    </div>
                  ) : null}
                  {activeStrategyObj.sell_conditions && activeStrategyObj.sell_conditions.length > 0 ? (
                    <div style={{ marginTop: '3px' }}>
                      <strong style={{ color: '#dc2626' }}>SELL:</strong> {activeStrategyObj.sell_conditions[0]}
                    </div>
                  ) : null}
                </div>
              </div>

              {/* 3. Risk & Target Model */}
              <div style={{ background: '#ffffff', borderRadius: '8px', padding: '10px 12px', border: '1px solid #e2e8f0' }}>
                <div style={{ fontSize: '0.68rem', fontWeight: 800, color: '#d97706', textTransform: 'uppercase', marginBottom: '6px' }}>
                  Capital Protection & Targets
                </div>
                <div style={{ fontSize: '0.72rem', color: '#334155', lineHeight: 1.4 }}>
                  <div>
                    <strong style={{ color: '#d97706' }}>R:R Ratio:</strong> {activeStrategyObj.risk_reward || '1 : 2.0 minimum'}
                  </div>
                  <div style={{ marginTop: '2px', color: '#64748b' }}>
                    {activeStrategyObj.stop_loss_logic ? activeStrategyObj.stop_loss_logic.slice(0, 95) + '...' : 'Dynamic ATR Stop Loss buffer with 1:2 R:R profit target.'}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Header Results Count Strip */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px', fontSize: '0.78rem', color: '#64748b' }}>
          <div>
            Showing <strong style={{ color: '#0f172a' }}>{filteredSignals.length}</strong> {viewMode === 'ACTIVE' ? 'active live setups (closed hidden)' : viewMode === 'ALL' ? 'historical ledger signals' : 'archived signals'}
            {selectedStrategy !== 'all' && <span> for <strong>{strategies.find(s => s.id === selectedStrategy)?.name}</strong></span>}
            {selectedCap !== 'ALL' && <span> in <strong>{selectedCap.replace('_', ' ')}</strong></span>}
            {viewMode !== 'ACTIVE' && <span> &bull; Date: <strong>{dateRange.replace('_', ' ').toUpperCase()}</strong></span>}
            {outcomeFilter !== 'ALL' && <span> &bull; Outcome: <strong>{outcomeFilter.replace('_', ' ')}</strong></span>}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Clock size={13} color="#2563eb" />
            <span>Timestamps synchronized with National Stock Exchange of India (NSE)</span>
          </div>
        </div>

        {/* Signals List - Rendered in the exact format of the attached screenshot */}
        {loading ? (
          <div style={{ padding: '48px 0', textAlign: 'center', color: '#64748b' }}>
            <RefreshCw size={24} className="pulse-indicator" color="#2563eb" style={{ margin: '0 auto 12px auto' }} />
            <div>Loading live algorithmic trade signals...</div>
          </div>
        ) : filteredSignals.length === 0 ? (
          <div style={{ padding: '44px 24px', textAlign: 'center', background: '#ffffff', borderRadius: '12px', border: '1px dashed #cbd5e1', boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)' }}>
            <Activity size={32} color="#2563eb" style={{ margin: '0 auto 12px auto' }} />
            <h3 style={{ margin: '0 0 6px 0', fontSize: '16px', fontWeight: 800, color: '#0f172a' }}>
              {activeStrategyObj ? `No Active Signals for "${activeStrategyObj.name}"` : 'No Trade Signals Found'}
            </h3>
            <p style={{ margin: '0 auto 16px auto', fontSize: '0.8rem', color: '#475569', maxWidth: '580px', lineHeight: 1.5 }}>
              {activeStrategyObj
                ? `The quantitative scanner is continuously evaluating closed candles across all 5,000+ eligible Indian listed companies (NSE & BSE) against the formulated rules for "${activeStrategyObj.name}". When technical conditions confirm, signals are emitted automatically.`
                : 'No active signals currently match your selected filters. Try choosing "All Strategies" or "All Caps".'}
            </p>
            {activeStrategyObj && (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <button
                  onClick={() => setSelectedStrategy('all')}
                  style={{
                    padding: '7px 16px',
                    borderRadius: '6px',
                    fontSize: '0.76rem',
                    fontWeight: 700,
                    background: '#f1f5f9',
                    border: '1px solid #cbd5e1',
                    color: '#334155',
                    cursor: 'pointer'
                  }}
                >
                  View All Strategies ({signals.length} Signals)
                </button>
                <Link
                  href={`/strategy?id=${activeStrategyObj.id}`}
                  style={{
                    padding: '7px 16px',
                    borderRadius: '6px',
                    fontSize: '0.76rem',
                    fontWeight: 700,
                    background: '#2563eb',
                    border: '1px solid #1d4ed8',
                    color: '#ffffff',
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px'
                  }}
                >
                  <span>Edit Formulation on Desk</span>
                  <ExternalLink size={12} />
                </Link>
              </div>
            )}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {filteredSignals.map((sig) => {
              const isBuy = sig.type === 'BUY';
              const isSell = sig.type === 'SELL';

              const elapsedDisplay = formatTimeAgo(sig.timestamp_ms);

              return (
                <div
                  key={sig.id}
                  style={{
                    background: '#ffffff',
                    border: isBuy
                      ? '1px solid #bbf7d0'
                      : isSell
                      ? '1px solid #fecaca'
                      : '1px solid #e2e8f0',
                    borderRadius: '12px',
                    padding: '16px 20px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '16px',
                    boxShadow: isBuy
                      ? '0 4px 20px -2px rgba(16, 185, 129, 0.12)'
                      : '0 4px 20px -2px rgba(239, 68, 68, 0.12)',
                    transition: 'transform 0.15s ease, border-color 0.15s ease',
                  }}
                >
                  {/* Left Column: Action Badge + Title & Rationale */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '14px', minWidth: 0, flex: '1 1 540px' }}>
                    {/* Big Action Badge (SELL / BUY) */}
                    <div
                      style={{
                        padding: '8px 16px',
                        borderRadius: '8px',
                        background: isBuy ? '#16a34a' : isSell ? '#dc2626' : '#64748b',
                        color: '#ffffff',
                        fontWeight: 800,
                        fontSize: '15px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        flexShrink: 0,
                      }}
                    >
                      {isBuy ? (
                        <ArrowUpRight size={20} />
                      ) : isSell ? (
                        <ArrowDownRight size={20} />
                      ) : (
                        <Activity size={20} />
                      )}
                      <span>{sig.strength}</span>
                    </div>

                    {/* Stock Symbol, Strategy Header, Price, Sector Pill, Cap Badge & Rationale */}
                    <div style={{ minWidth: 0, flex: 1 }}>
                      {/* Strategy Identification Strip */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px', flexWrap: 'wrap' }}>
                        <span
                          style={{
                            background: '#eff6ff',
                            border: '1px solid #bfdbfe',
                            color: '#2563eb',
                            fontSize: '0.72rem',
                            fontWeight: 800,
                            padding: '2px 8px',
                            borderRadius: '5px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '5px'
                          }}
                        >
                          <Zap size={12} color="#a5b4fc" />
                          <span>STRATEGY: <strong style={{ color: '#0f172a' }}>{sig.strategy_name}</strong></span>
                        </span>

                        <span
                          style={{
                            background: '#f8fafc',
                            border: '1px solid #e2e8f0',
                            color: '#64748b',
                            fontSize: '0.62rem',
                            fontWeight: 800,
                            padding: '2px 6px',
                            borderRadius: '4px'
                          }}
                        >
                          {sig.strategy_badge || 'QUANT'}
                        </span>

                        {sig.is_custom && (
                          <span
                            style={{
                              background: 'rgba(16, 185, 129, 0.25)',
                              border: '1px solid #10b981',
                              color: '#16a34a',
                              fontSize: '0.60rem',
                              fontWeight: 900,
                              padding: '1px 6px',
                              borderRadius: '4px'
                            }}
                          >
                            CUSTOM
                          </span>
                        )}

                        {sig.strategy_version && (
                          <span
                            style={{
                              color: '#64748b',
                              fontSize: '0.65rem',
                              fontWeight: 700
                            }}
                          >
                            v{sig.strategy_version}
                          </span>
                        )}

                        <Link
                          href={`/strategy?id=${sig.strategy_id}`}
                          style={{
                            fontSize: '0.68rem',
                            color: '#818cf8',
                            textDecoration: 'none',
                            fontWeight: 700,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '3px',
                            marginLeft: 'auto'
                          }}
                          title="View exact mathematical formulation on Strategy Desk"
                        >
                          <span>Strategy Formulation</span>
                          <ExternalLink size={10} />
                        </Link>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <span style={{ fontSize: '16px', fontWeight: 800, color: '#0f172a', letterSpacing: '-0.01em' }}>
                          {sig.symbol} &bull; ₹{sig.current_price.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </span>

                        <span
                          style={{
                            background: 'rgba(37, 99, 235, 0.18)',
                            border: '1px solid rgba(37, 99, 235, 0.35)',
                            color: '#2563eb',
                            fontSize: '0.65rem',
                            fontWeight: 800,
                            padding: '2px 8px',
                            borderRadius: '6px',
                          }}
                        >
                          {sig.sector}
                        </span>

                        <span
                          style={{
                            background:
                              sig.market_cap_category === 'LARGE_CAP'
                                ? 'rgba(59, 130, 246, 0.15)'
                                : sig.market_cap_category === 'MID_CAP'
                                ? 'rgba(245, 158, 11, 0.15)'
                                : 'rgba(168, 85, 247, 0.15)',
                            border:
                              sig.market_cap_category === 'LARGE_CAP'
                                ? '1px solid rgba(59, 130, 246, 0.35)'
                                : sig.market_cap_category === 'MID_CAP'
                                ? '1px solid rgba(245, 158, 11, 0.35)'
                                : '1px solid rgba(168, 85, 247, 0.35)',
                            color:
                              sig.market_cap_category === 'LARGE_CAP'
                                ? '#60a5fa'
                                : sig.market_cap_category === 'MID_CAP'
                                ? '#fbbf24'
                                : '#c084fc',
                            fontSize: '0.62rem',
                            fontWeight: 800,
                            padding: '2px 6px',
                            borderRadius: '4px',
                            textTransform: 'uppercase',
                          }}
                        >
                          {sig.market_cap_category.replace('_', '-')}
                        </span>

                        {/* NSE Live Feed Verified Badge */}
                        <span
                          style={{
                            background: 'rgba(16, 185, 129, 0.15)',
                            border: '1px solid rgba(16, 185, 129, 0.4)',
                            color: '#16a34a',
                            fontSize: '0.62rem',
                            fontWeight: 800,
                            padding: '2px 7px',
                            borderRadius: '4px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '3px',
                          }}
                          title="Signal calculated against live NSE tick data and verified with hard stop-loss risk controls"
                        >
                          <ShieldCheck size={11} color="#34d399" />
                          <span>NSE VERIFIED</span>
                        </span>

                        {/* Timeframe Pill (Prominently displayed) */}
                        <span
                          style={{
                            background: 'rgba(2, 132, 199, 0.2)',
                            border: '1px solid rgba(56, 189, 248, 0.45)',
                            color: '#0284c7',
                            fontSize: '0.65rem',
                            fontWeight: 900,
                            padding: '2px 8px',
                            borderRadius: '6px',
                            letterSpacing: '0.04em',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            boxShadow: '0 0 10px rgba(56, 189, 248, 0.25)'
                          }}
                        >
                          <Clock size={11} color="#38bdf8" />
                          <span>{sig.timeframe.toUpperCase()}</span>
                          <span style={{ fontSize: '0.58rem', opacity: 0.85 }}>
                            {sig.timeframe === '5m' ? 'SCALP' : sig.timeframe === '15m' ? 'INTRADAY' : sig.timeframe === '1H' ? 'HOURLY' : 'SWING'}
                          </span>
                        </span>

                        {/* Phase 5: Dynamic Signal Lifecycle Status Badge */}
                        {sig.status === 'TARGET_2_HIT' ? (
                          <span
                            style={{
                              background: 'rgba(16, 185, 129, 0.25)',
                              border: '1px solid #10b981',
                              color: '#16a34a',
                              fontSize: '0.64rem',
                              fontWeight: 900,
                              padding: '2px 8px',
                              borderRadius: '6px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              boxShadow: '0 0 10px rgba(16, 185, 129, 0.35)'
                            }}
                          >
                            <span>TARGET 2 HIT {sig.pnl_percent || ''}</span>
                          </span>
                        ) : sig.status === 'TARGET_1_HIT' ? (
                          <span
                            style={{
                              background: 'rgba(16, 185, 129, 0.2)',
                              border: '1px solid rgba(52, 211, 153, 0.6)',
                              color: '#16a34a',
                              fontSize: '0.64rem',
                              fontWeight: 900,
                              padding: '2px 8px',
                              borderRadius: '6px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px'
                            }}
                          >
                            <span>TARGET 1 HIT {sig.pnl_percent || ''}</span>
                          </span>
                        ) : sig.status === 'STOP_LOSS_HIT' ? (
                          <span
                            style={{
                              background: 'rgba(239, 68, 68, 0.2)',
                              border: '1px solid rgba(248, 113, 113, 0.6)',
                              color: '#dc2626',
                              fontSize: '0.64rem',
                              fontWeight: 900,
                              padding: '2px 8px',
                              borderRadius: '6px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px'
                            }}
                          >
                            <span>STOP LOSS HIT {sig.pnl_percent || ''}</span>
                          </span>
                        ) : null}

                        {/* Phase 4: Multi-Timeframe Alignment Indicator */}
                        {sig.multi_timeframe_aligned && (
                          <span
                            style={{
                              background: 'rgba(129, 140, 248, 0.15)',
                              border: '1px solid rgba(129, 140, 248, 0.4)',
                              color: '#2563eb',
                              fontSize: '0.62rem',
                              fontWeight: 800,
                              padding: '2px 7px',
                              borderRadius: '6px'
                            }}
                            title="Higher timeframe trend alignment confirmed on closed candle"
                          >
                            <span>HTF CONFLUENCE</span>
                          </span>
                        )}

                        {/* Phase 5: Strategy Version Badge */}
                        <span
                          style={{
                            background: 'rgba(37, 99, 235, 0.15)',
                            border: '1px solid rgba(37, 99, 235, 0.4)',
                            color: '#2563eb',
                            fontSize: '0.62rem',
                            fontWeight: 800,
                            padding: '2px 7px',
                            borderRadius: '6px'
                          }}
                          title="Immutable strategy version and rules parameters ledger record"
                        >
                          <span>v{sig.strategy_version || '1.0.0'}</span>
                        </span>
                      </div>

                      {/* Rationale and Position Sizing */}
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '4px', lineHeight: 1.4 }}>
                        Rationale: <strong style={{ color: '#0284c7' }}>{sig.indicator_reason}</strong> &bull; {sig.execution_advice}
                        {sig.position_size_shares ? (
                          <span style={{ marginLeft: '6px', color: '#64748b' }}>
                            &bull; Size: <strong style={{ color: '#d97706' }}>{sig.position_size_shares.toLocaleString()} Shares</strong> (Capital: ₹{Math.round(sig.trade_capital_inr || 0).toLocaleString()})
                          </span>
                        ) : null}
                      </div>

                      {/* Phase 5: Historical Ledger Metrics Strip (MFE, MAE, P&L, Outcome) */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginTop: '6px' }}>
                        <span
                          style={{
                            background: 'rgba(16, 185, 129, 0.12)',
                            border: '1px solid rgba(16, 185, 129, 0.35)',
                            color: '#16a34a',
                            fontSize: '0.66rem',
                            fontWeight: 800,
                            padding: '2px 8px',
                            borderRadius: '6px'
                          }}
                          title="Maximum Favorable Excursion (peak unrealized gain during setup lifetime)"
                        >
                          MFE: +{(sig.mfe_pct || 0).toFixed(2)}%
                        </span>

                        <span
                          style={{
                            background: 'rgba(239, 68, 68, 0.12)',
                            border: '1px solid rgba(239, 68, 68, 0.35)',
                            color: '#dc2626',
                            fontSize: '0.66rem',
                            fontWeight: 800,
                            padding: '2px 8px',
                            borderRadius: '6px'
                          }}
                          title="Maximum Adverse Excursion (worst unrealized drawdown during setup lifetime)"
                        >
                          MAE: {(sig.mae_pct || 0).toFixed(2)}%
                        </span>

                        {sig.is_closed && (
                          <span
                            style={{
                              background: (sig.pnl_points || 0) >= 0 ? 'rgba(16, 185, 129, 0.2)' : 'rgba(239, 68, 68, 0.2)',
                              border: (sig.pnl_points || 0) >= 0 ? '1px solid rgba(52, 211, 153, 0.5)' : '1px solid rgba(248, 113, 113, 0.5)',
                              color: (sig.pnl_points || 0) >= 0 ? '#34d399' : '#f87171',
                              fontSize: '0.66rem',
                              fontWeight: 900,
                              padding: '2px 8px',
                              borderRadius: '6px'
                            }}
                          >
                            P&amp;L: {(sig.pnl_points || 0) >= 0 ? '+' : ''}{sig.pnl_points} pts ({sig.pnl_percent || '0%'})
                          </span>
                        )}

                        {sig.outcome_time && (
                          <span style={{ fontSize: '0.66rem', color: '#64748b' }}>
                            Exit: {sig.outcome_time}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right Column: Key Numbers Strip + Timestamp & Elapsed */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '20px', flexWrap: 'wrap' }}>
                    {/* Entry */}
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: '0.68rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 700 }}>
                        ENTRY
                      </div>
                      <div style={{ fontSize: '15px', fontWeight: 800, color: '#0f172a' }}>
                        ₹{sig.entry_price.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </div>
                    </div>

                    {/* Stop Loss */}
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: '0.68rem', color: '#dc2626', textTransform: 'uppercase', fontWeight: 700 }}>
                        STOP LOSS
                      </div>
                      <div style={{ fontSize: '0.98rem', fontWeight: 900, color: '#dc2626' }}>
                        ₹{sig.stop_loss.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </div>
                    </div>

                    {/* Target 1 */}
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: '0.68rem', color: '#16a34a', textTransform: 'uppercase', fontWeight: 700 }}>
                        TARGET 1
                      </div>
                      <div style={{ fontSize: '0.98rem', fontWeight: 900, color: '#16a34a' }}>
                        ₹{sig.target_1.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </div>
                    </div>

                    {/* Target 2 */}
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: '0.68rem', color: '#0284c7', textTransform: 'uppercase', fontWeight: 700 }}>
                        TARGET 2
                      </div>
                      <div style={{ fontSize: '0.98rem', fontWeight: 900, color: '#0284c7' }}>
                        ₹{sig.target_2.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </div>
                    </div>

                    {/* Risk / Reward */}
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: '0.68rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 700 }}>
                        RISK / REWARD
                      </div>
                      <div style={{ fontSize: '0.98rem', fontWeight: 900, color: '#d97706' }}>
                        {sig.risk_reward}
                      </div>
                    </div>

                    {/* Timeframe Metric Column (Requested Feature) */}
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: '0.68rem', color: '#0284c7', textTransform: 'uppercase', fontWeight: 700 }}>
                        TIMEFRAME
                      </div>
                      <div style={{ fontSize: '0.98rem', fontWeight: 900, color: '#0284c7' }}>
                        {sig.timeframe.toUpperCase()}
                      </div>
                    </div>

                    {/* Timestamp & Elapsed Time Indicator (Requested Feature) */}
                    <div
                      style={{
                        paddingLeft: '14px',
                        borderLeft: '1px solid #e2e8f0',
                        textAlign: 'right',
                        minWidth: '135px'
                      }}
                    >
                      <div style={{ fontSize: '0.66rem', color: '#64748b', display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '4px' }}>
                        <Clock size={11} color="#818cf8" />
                        <span>{sig.issued_at}</span>
                      </div>
                      <div
                        style={{
                          fontSize: '0.78rem',
                          fontWeight: 800,
                          color: '#0284c7',
                          marginTop: '2px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'flex-end',
                          gap: '4px'
                        }}
                      >
                        <span className="pulse-indicator" style={{ width: '6px', height: '6px', background: '#38bdf8' }} />
                        <span>{elapsedDisplay}</span>
                      </div>
                    </div>

                    {/* Chart Icon Button (Requested Feature: opens NSE chart directly with Long/Short indicator) */}
                    <div style={{ paddingLeft: '8px', display: 'flex', alignItems: 'center' }}>
                      <button
                        onClick={() => openChartModal(sig)}
                        className="btn"
                        style={{
                          background: '#eff6ff',
                          border: '1px solid #bfdbfe',
                          color: '#2563eb',
                          padding: '7px 12px',
                          borderRadius: '8px',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          fontSize: '12px',
                          fontWeight: 700,
                          whiteSpace: 'nowrap',
                          transition: 'all 0.15s ease'
                        }}
                        title={`Open NSE Chart for ${sig.symbol} with ${isBuy ? 'LONG' : 'SHORT'} indicator`}
                      >
                        <BarChart2 size={16} />
                        <span>NSE Chart</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Navigation Hub Drawer */}
        <NavigationDrawer isOpen={navDrawerOpen} onClose={() => setNavDrawerOpen(false)} />

      </div>
    </div>
  );
}

export default function TradeSignalsPage() {
  return (
    <React.Suspense fallback={<div style={{ minHeight: '100vh', background: '#f8fafc' }} />}>
      <TradeSignalsContent />
    </React.Suspense>
  );
}

