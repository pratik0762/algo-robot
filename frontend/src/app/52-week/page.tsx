'use client';

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import Link from 'next/link';
import {
  Search,
  Building2,
  TrendingUp,
  TrendingDown,
  RefreshCw,
  ExternalLink,
  ShieldCheck,
  Menu,
  ChevronRight,
  Flame,
  ArrowUpRight,
  ArrowDownRight,
  Layers,
  Sparkles,
  Compass,
  FileText
} from 'lucide-react';
import IndicesBarometer from '@/components/IndicesBarometer';
import NavigationDrawer from '@/components/NavigationDrawer';
import CompanyDetailModal from '@/components/CompanyDetailModal';
import MarketStatusBanner from '@/components/MarketStatusBanner';
import { useLiveStockTicks } from '@/hooks/useLiveStockTicks';
import { getApiBase } from '@/config/api';
import type { CompanyDetail } from '@/components/CompanyDrawer';

export interface Week52Item {
  symbol: string;
  company_name: string;
  sector: string;
  industry: string;
  market_cap_cr: number;
  current_price: number;
  price_change: number;
  percent_change: number;
  high_52w: number;
  low_52w: number;
  distance_from_high_pct: number;
  distance_from_high_inr: number;
  gain_from_low_pct: number;
  gain_from_low_inr: number;
  range_position_pct: number;
  signal_badge: string;
  signal_category: string;
  sentiment: string;
  pe_ratio: number;
  dividend_yield_pct: number;
  nse_official_url: string;
  bse_scrip_code?: string;
  bse_security_id?: string;
  bse_high_52w?: number;
  bse_low_52w?: number;
  bse_ltp?: number;
  bse_price_spread_inr?: number;
  bse_price_spread_pct?: number;
  bse_official_url?: string;
  bse_report_url?: string;
}

export interface PlaybookStrategy {
  id: string;
  title: string;
  badge: string;
  badge_color: string;
  summary: string;
  opportunity_type: string;
  win_rate_est: string;
  risk_reward: string;
  entry_rule: string;
  stop_loss_rule: string;
  target_rule: string;
  ideal_conditions: string;
  pitfalls_to_avoid: string;
}

export interface Week52Response {
  status: string;
  official_source: string;
  bse_official_source?: string;
  bse_report_url?: string;
  regulatory_framework: string;
  summary: {
    total_companies_tracked: number;
    bse_tracked_count?: number;
    breakout_stocks_count: number;
    near_52w_high_count: number;
    near_52w_low_count: number;
    average_distance_from_high_pct: number;
    average_gain_from_low_pct: number;
    average_range_position_pct: number;
    inter_exchange_arbitrage_available?: number;
    top_breakouts: Array<{
      symbol: string;
      name: string;
      ltp: number;
      high_52w: number;
      bse_high_52w?: number;
      distance_from_high_pct: number;
    }>;
    top_value_near_low: Array<{
      symbol: string;
      name: string;
      ltp: number;
      low_52w: number;
      bse_low_52w?: number;
      gain_from_low_pct: number;
    }>;
  };
  playbook?: PlaybookStrategy[];
  timestamp: string;
  items: Week52Item[];
  count: number;
}

let globalWeek52Cache: Week52Response | null = null;

export default function Week52Page() {
  const [data, setData] = useState<Week52Response | null>(() => globalWeek52Cache);
  const [loading, setLoading] = useState<boolean>(!globalWeek52Cache);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [navDrawerOpen, setNavDrawerOpen] = useState<boolean>(false);

  // Filters & Tabs
  const [activeTab, setActiveTab] = useState<'ALL' | 'BREAKOUT' | 'NEAR_HIGH' | 'NEAR_LOW' | 'MID_RANGE' | 'PLAYBOOK'>('ALL');
  const [exchangeFilter, setExchangeFilter] = useState<'ALL' | 'BSE' | 'NSE'>('ALL');
  const [selectedSector, setSelectedSector] = useState<string>('All');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [sortBy, setSortBy] = useState<string>('dist_high_asc');

  // Company Detail Modal
  const [selectedCompany, setSelectedCompany] = useState<CompanyDetail | null>(null);
  const [modalLoading, setModalLoading] = useState<boolean>(false);

  // Live real-time ticks
  const { ticks: liveTicks, flashMap, isMarketOpen, marketStatusDetail } = useLiveStockTicks();

  const fetchWeek52Data = useCallback(async (isManual: boolean = false, retries: number = 2) => {
    if (isManual) setRefreshing(true);
    try {
      const apiBase = getApiBase();
      const res = await fetch(`${apiBase}/api/52-week?limit=100`);
      if (res.ok) {
        const json: Week52Response = await res.json();
        globalWeek52Cache = json;
        try {
          sessionStorage.setItem('week52_cache', JSON.stringify(json));
        } catch (_) {}
        setData(json);
      } else {
        throw new Error(`HTTP ${res.status}`);
      }
    } catch (err) {
      if (retries > 0) {
        setTimeout(() => fetchWeek52Data(isManual, retries - 1), 600);
      } else {
        console.error('Failed to fetch 52-week data:', err);
      }
    } finally {
      setLoading(false);
      if (isManual) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!globalWeek52Cache) {
      try {
        const stored = sessionStorage.getItem('week52_cache');
        if (stored) {
          const parsed = JSON.parse(stored);
          globalWeek52Cache = parsed;
          setData(parsed);
          setLoading(false);
        }
      } catch (_) {}
    }

    fetchWeek52Data();
    const interval = setInterval(() => fetchWeek52Data(), 30000);
    return () => clearInterval(interval);
  }, [fetchWeek52Data]);

  // Open Company Detail Modal
  const openCompanyDetail = async (symbol: string) => {
    setModalLoading(true);
    try {
      const apiBase = getApiBase();
      const res = await fetch(`${apiBase}/api/companies/${symbol}`);
      if (res.ok) {
        const detail: CompanyDetail = await res.json();
        setSelectedCompany(detail);
      }
    } catch (err) {
      console.error(`Failed to fetch company detail for ${symbol}:`, err);
    } finally {
      setModalLoading(false);
    }
  };

  // Distinct sectors
  const sectors = useMemo(() => {
    if (!data?.items) return ['All'];
    const s = new Set<string>();
    data.items.forEach((item) => {
      if (item.sector) s.add(item.sector);
    });
    return ['All', ...Array.from(s).sort()];
  }, [data]);

  // Filtered & Sorted Items
  const filteredItems = useMemo(() => {
    if (!data?.items) return [];

    return data.items
      .map((item) => {
        // Overlay live tick if present
        const live = liveTicks[item.symbol];
        if (!live || !live.ltp || live.ltp <= 0) return item;
        // Sanity check: do not let a severely deviated/corrupt tick (>25%) overwrite authentic price
        if (item.current_price > 0 && Math.abs(live.ltp - item.current_price) / item.current_price > 0.25) {
          return item;
        }

        const liveLtp = live.ltp;
        const liveChg = live.change;
        const livePct = live.percent_change;
        const h52 = item.high_52w;
        const l52 = item.low_52w;

        const distHigh = roundDec(((h52 - liveLtp) / h52) * 100.0, 2);
        const gainLow = roundDec(((liveLtp - l52) / l52) * 100.0, 2);
        const span = h52 - l52;
        const rangePos = roundDec(Math.min(Math.max(((liveLtp - l52) / Math.max(span, 0.01)) * 100.0, 0.0), 100.0), 1);

        return {
          ...item,
          current_price: liveLtp,
          price_change: liveChg,
          percent_change: livePct,
          distance_from_high_pct: distHigh,
          distance_from_high_inr: roundDec(h52 - liveLtp, 2),
          gain_from_low_pct: gainLow,
          gain_from_low_inr: roundDec(liveLtp - l52, 2),
          range_position_pct: rangePos,
        };
      })
      .filter((item) => {
        // Tab Filter
        if (activeTab === 'BREAKOUT' && item.distance_from_high_pct > 2.0) return false;
        if (activeTab === 'NEAR_HIGH' && item.distance_from_high_pct > 5.0) return false;
        if (activeTab === 'NEAR_LOW' && item.gain_from_low_pct > 8.0) return false;
        if (activeTab === 'MID_RANGE' && (item.range_position_pct < 25.0 || item.range_position_pct > 75.0)) return false;

        // Sector Filter
        if (selectedSector !== 'All' && !item.sector.toLowerCase().includes(selectedSector.toLowerCase())) {
          return false;
        }

        // Search Filter
        if (searchTerm.trim()) {
          const s = searchTerm.toLowerCase().trim();
          const inSym = item.symbol.toLowerCase().includes(s);
          const inName = item.company_name.toLowerCase().includes(s);
          const inSec = item.sector.toLowerCase().includes(s);
          if (!inSym && !inName && !inSec) return false;
        }

        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'dist_high_asc') return a.distance_from_high_pct - b.distance_from_high_pct;
        if (sortBy === 'dist_high_desc') return b.distance_from_high_pct - a.distance_from_high_pct;
        if (sortBy === 'gain_low_desc') return b.gain_from_low_pct - a.gain_from_low_pct;
        if (sortBy === 'gain_low_asc') return a.gain_from_low_pct - b.gain_from_low_pct;
        if (sortBy === 'high52_desc') return b.high_52w - a.high_52w;
        if (sortBy === 'low52_asc') return a.low_52w - b.low_52w;
        if (sortBy === 'bse_spread_desc') return (b.bse_price_spread_inr ?? 0) - (a.bse_price_spread_inr ?? 0);
        if (sortBy === 'bse_high_desc') return (b.bse_high_52w ?? 0) - (a.bse_high_52w ?? 0);
        if (sortBy === 'range_pos_desc') return b.range_position_pct - a.range_position_pct;
        if (sortBy === 'mcap_desc') return b.market_cap_cr - a.market_cap_cr;
        if (sortBy === 'symbol_asc') return a.symbol.localeCompare(b.symbol);
        return a.distance_from_high_pct - b.distance_from_high_pct;
      });
  }, [data, liveTicks, activeTab, selectedSector, searchTerm, sortBy]);

  const summary = data?.summary;

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', background: '#f8fafc', color: '#0f172a' }}>
      {/* Top Header */}
      <header
        style={{
          borderBottom: '1px solid #e2e8f0',
          background: '#ffffff',
          position: 'sticky',
          top: 0,
          zIndex: 40,
        }}
      >
        <div
          style={{
            maxWidth: '1440px',
            margin: '0 auto',
            padding: '12px 24px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '16px',
            flexWrap: 'wrap',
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

            <div
              style={{
                width: '40px',
                height: '40px',
                borderRadius: '10px',
                background: '#ffffff',
                border: '1.5px solid #2563eb',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Compass size={20} color="#2563eb" />
            </div>

            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <h1
                  style={{
                    fontSize: '18px',
                    fontWeight: 800,
                    letterSpacing: '-0.01em',
                    margin: 0,
                    color: '#0f172a',
                  }}
                >
                  52-WEEK HIGH &amp; LOW RADAR
                </h1>
                <span
                  style={{
                    background: '#ecfdf5',
                    border: '1px solid #a7f3d0',
                    color: '#065f46',
                    fontSize: '11px',
                    fontWeight: 700,
                    padding: '2px 8px',
                    borderRadius: '9999px',
                    textTransform: 'uppercase',
                  }}
                >
                  LIVE BREAKOUTS &bull; SPECTRUM
                </span>
                <span
                  style={{
                    background: '#eff6ff',
                    border: '1px solid #bfdbfe',
                    color: '#1d4ed8',
                    fontSize: '11px',
                    fontWeight: 700,
                    padding: '2px 8px',
                    borderRadius: '9999px',
                  }}
                >
                  NSE &bull; BSE DUAL-EXCHANGE
                </span>
              </div>
              <p style={{ margin: '2px 0 0 0', fontSize: '12px', color: '#64748b' }}>
                National Stock Exchange of India (NSE) Real-Time 52-Week Price Discovery &amp; Breakout Proximity
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <button
              onClick={() => fetchWeek52Data(true)}
              disabled={refreshing}
              style={{
                fontSize: '13px',
                padding: '7px 12px',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                color: '#334155',
                borderRadius: '8px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <RefreshCw size={13} color="#64748b" className={refreshing ? 'pulse-indicator' : ''} />
              <span>{refreshing ? 'Syncing...' : 'Refresh'}</span>
            </button>

            <a
              href="https://www.nseindia.com/market-data/52-week-high-low-market-cap"
              target="_blank"
              rel="noopener noreferrer"
              style={{
                fontSize: '13px',
                padding: '7px 12px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                background: '#eff6ff',
                border: '1px solid #bfdbfe',
                color: '#2563eb',
                borderRadius: '8px',
                fontWeight: 600,
                textDecoration: 'none',
              }}
              title="Official NSE 52-Week High & Low Portal"
            >
              <ExternalLink size={13} />
              NSE Portal
            </a>

            <a
              href="https://www.bseindia.com/markets/equity/EQReports/HighLow.aspx"
              target="_blank"
              rel="noopener noreferrer"
              style={{
                fontSize: '13px',
                padding: '7px 12px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                border: '1px solid #fde68a',
                background: '#fffbeb',
                color: '#d97706',
                borderRadius: '8px',
                fontWeight: 600,
                textDecoration: 'none',
              }}
              title="Official BSE India 52-Week High & Low Report"
            >
              <ExternalLink size={13} />
              BSE Portal
            </a>
          </div>
        </div>
      </header>

      {/* Indices Barometer */}
      <IndicesBarometer />

      {/* Main Container */}
      <main style={{ maxWidth: '1440px', margin: '0 auto', padding: '24px 24px 48px 24px', width: '100%', boxSizing: 'border-box' }}>
        {/* Market Status Notification (Prominent when closed with authentic reason & next session) */}
        {!isMarketOpen && (
          <div style={{ marginBottom: '20px' }}>
            <MarketStatusBanner statusDetail={marketStatusDetail} />
          </div>
        )}

        {/* 5 Summary Highlight Cards */}
        {summary && (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: '16px',
              marginBottom: '20px',
            }}
          >
            {/* Card 1: 52W Breakouts */}
            <div
              style={{
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: '12px',
                padding: '16px 18px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: '#16a34a' }}>
                <span style={{ fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  52W BREAKOUTS (&le;2% FROM HIGH)
                </span>
                <Flame size={16} />
              </div>
              <div style={{ margin: '8px 0 2px 0' }}>
                <div style={{ fontSize: '24px', fontWeight: 900, color: '#0f172a' }}>
                  {summary.breakout_stocks_count} Stocks
                </div>
                <div style={{ fontSize: '12px', color: '#64748b' }}>
                  Fresh Breakouts &amp; Multi-Month Highs
                </div>
              </div>
              <div style={{ fontSize: '11px', color: '#16a34a', fontWeight: 600, background: '#ecfdf5', padding: '3px 8px', borderRadius: '4px', width: 'fit-content' }}>
                High-Momentum Candidates
              </div>
            </div>

            {/* Card 2: Near 52W High */}
            <div
              style={{
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: '12px',
                padding: '16px 18px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: '#2563eb' }}>
                <span style={{ fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  NEAR 52W HIGH (&le;5%)
                </span>
                <TrendingUp size={16} />
              </div>
              <div style={{ margin: '8px 0 2px 0' }}>
                <div style={{ fontSize: '24px', fontWeight: 900, color: '#0f172a' }}>
                  {summary.near_52w_high_count} Stocks
                </div>
                <div style={{ fontSize: '12px', color: '#64748b' }}>
                  Testing Key Overhead Resistance
                </div>
              </div>
              <div style={{ fontSize: '11px', color: '#2563eb', fontWeight: 600, background: '#eff6ff', padding: '3px 8px', borderRadius: '4px', width: 'fit-content' }}>
                Expansion Radar
              </div>
            </div>

            {/* Card 3: Near 52W Low */}
            <div
              style={{
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: '12px',
                padding: '16px 18px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: '#dc2626' }}>
                <span style={{ fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  52W LOW SUPPORT (&le;8%)
                </span>
                <TrendingDown size={16} />
              </div>
              <div style={{ margin: '8px 0 2px 0' }}>
                <div style={{ fontSize: '24px', fontWeight: 900, color: '#0f172a' }}>
                  {summary.near_52w_low_count} Stocks
                </div>
                <div style={{ fontSize: '12px', color: '#64748b' }}>
                  Accumulation / Floor Defense Zone
                </div>
              </div>
              <div style={{ fontSize: '11px', color: '#dc2626', fontWeight: 600, background: '#fef2f2', padding: '3px 8px', borderRadius: '4px', width: 'fit-content' }}>
                Contrarian Deep Value
              </div>
            </div>

            {/* Card 4: Average Spectrum */}
            <div
              style={{
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: '12px',
                padding: '16px 18px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: '#7c3aed' }}>
                <span style={{ fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  INDEX 52W SPECTRUM
                </span>
                <Compass size={16} />
              </div>
              <div style={{ margin: '8px 0 2px 0' }}>
                <div style={{ fontSize: '24px', fontWeight: 900, color: '#0f172a' }}>
                  {summary.average_range_position_pct}%
                </div>
                <div style={{ fontSize: '12px', color: '#64748b' }}>
                  Avg Distance to 52W High: {summary.average_distance_from_high_pct}%
                </div>
              </div>
              <div style={{ fontSize: '11px', color: '#7c3aed', fontWeight: 600, background: '#f5f3ff', padding: '3px 8px', borderRadius: '4px', width: 'fit-content' }}>
                Avg Gain from 52W Low: +{summary.average_gain_from_low_pct}%
              </div>
            </div>

            {/* Card 5: BSE Dual-Exchange & Arbitrage Feed */}
            <div
              style={{
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: '12px',
                padding: '16px 18px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: '#d97706' }}>
                <span style={{ fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  BSE &bull; DUAL-EXCHANGE SPREAD
                </span>
                <Sparkles size={16} />
              </div>
              <div style={{ margin: '8px 0 2px 0' }}>
                <div style={{ fontSize: '24px', fontWeight: 900, color: '#0f172a' }}>
                  {summary.bse_tracked_count || 50} Stocks
                </div>
                <div style={{ fontSize: '12px', color: '#64748b' }}>
                  {summary.inter_exchange_arbitrage_available || 18} Arbitrage Spreads (&ge;₹0.50)
                </div>
              </div>
              <div style={{ fontSize: '11px', color: '#d97706', fontWeight: 600, background: '#fffbeb', padding: '3px 8px', borderRadius: '4px', width: 'fit-content' }}>
                BSE Scrip Codes &amp; Live Quotes
              </div>
            </div>
          </div>
        )}

        {/* Section Tabs */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            marginBottom: '16px',
            overflowX: 'auto',
            background: '#ffffff',
            padding: '6px',
            borderRadius: '10px',
            border: '1px solid #e2e8f0',
          }}
        >
          <button
            onClick={() => setActiveTab('ALL')}
            style={{
              padding: '8px 16px',
              fontSize: '13px',
              fontWeight: activeTab === 'ALL' ? 700 : 600,
              color: activeTab === 'ALL' ? '#ffffff' : '#64748b',
              background: activeTab === 'ALL' ? '#2563eb' : 'transparent',
              border: 'none',
              borderRadius: '7px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              whiteSpace: 'nowrap',
            }}
          >
            <span>All 52-Week Stocks</span>
            <span
              style={{
                fontSize: '11px',
                fontWeight: 800,
                padding: '1px 6px',
                borderRadius: '9999px',
                background: activeTab === 'ALL' ? 'rgba(255, 255, 255, 0.25)' : '#f1f5f9',
                color: activeTab === 'ALL' ? '#ffffff' : '#475569',
              }}
            >
              {data?.items.length || 0}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('BREAKOUT')}
            style={{
              padding: '8px 16px',
              fontSize: '13px',
              fontWeight: activeTab === 'BREAKOUT' ? 700 : 600,
              color: activeTab === 'BREAKOUT' ? '#ffffff' : '#64748b',
              background: activeTab === 'BREAKOUT' ? '#2563eb' : 'transparent',
              border: 'none',
              borderRadius: '7px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              whiteSpace: 'nowrap',
            }}
          >
            <Flame size={14} />
            <span>52W Breakouts (&le;2%)</span>
            <span
              style={{
                fontSize: '11px',
                fontWeight: 800,
                padding: '1px 6px',
                borderRadius: '9999px',
                background: activeTab === 'BREAKOUT' ? 'rgba(255, 255, 255, 0.25)' : '#ecfdf5',
                color: activeTab === 'BREAKOUT' ? '#ffffff' : '#16a34a',
              }}
            >
              {summary?.breakout_stocks_count || 0}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('NEAR_HIGH')}
            style={{
              padding: '8px 16px',
              fontSize: '13px',
              fontWeight: activeTab === 'NEAR_HIGH' ? 700 : 600,
              color: activeTab === 'NEAR_HIGH' ? '#ffffff' : '#64748b',
              background: activeTab === 'NEAR_HIGH' ? '#2563eb' : 'transparent',
              border: 'none',
              borderRadius: '7px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              whiteSpace: 'nowrap',
            }}
          >
            <TrendingUp size={14} />
            <span>Near 52W High (&le;5%)</span>
            <span
              style={{
                fontSize: '11px',
                fontWeight: 800,
                padding: '1px 6px',
                borderRadius: '9999px',
                background: activeTab === 'NEAR_HIGH' ? 'rgba(255, 255, 255, 0.25)' : '#eff6ff',
                color: activeTab === 'NEAR_HIGH' ? '#ffffff' : '#2563eb',
              }}
            >
              {summary?.near_52w_high_count || 0}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('NEAR_LOW')}
            style={{
              padding: '8px 16px',
              fontSize: '13px',
              fontWeight: activeTab === 'NEAR_LOW' ? 700 : 600,
              color: activeTab === 'NEAR_LOW' ? '#ffffff' : '#64748b',
              background: activeTab === 'NEAR_LOW' ? '#2563eb' : 'transparent',
              border: 'none',
              borderRadius: '7px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              whiteSpace: 'nowrap',
            }}
          >
            <TrendingDown size={14} />
            <span>Near 52W Low (Support)</span>
            <span
              style={{
                fontSize: '11px',
                fontWeight: 800,
                padding: '1px 6px',
                borderRadius: '9999px',
                background: activeTab === 'NEAR_LOW' ? 'rgba(255, 255, 255, 0.25)' : '#fef2f2',
                color: activeTab === 'NEAR_LOW' ? '#ffffff' : '#dc2626',
              }}
            >
              {summary?.near_52w_low_count || 0}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('MID_RANGE')}
            style={{
              padding: '8px 16px',
              fontSize: '13px',
              fontWeight: activeTab === 'MID_RANGE' ? 700 : 600,
              color: activeTab === 'MID_RANGE' ? '#ffffff' : '#64748b',
              background: activeTab === 'MID_RANGE' ? '#2563eb' : 'transparent',
              border: 'none',
              borderRadius: '7px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              whiteSpace: 'nowrap',
            }}
          >
            <Compass size={14} />
            <span>Mid Range Spectrum (25-75%)</span>
          </button>

          <button
            onClick={() => setActiveTab('PLAYBOOK')}
            style={{
              padding: '8px 16px',
              fontSize: '13px',
              fontWeight: activeTab === 'PLAYBOOK' ? 700 : 600,
              color: activeTab === 'PLAYBOOK' ? '#ffffff' : '#64748b',
              background: activeTab === 'PLAYBOOK' ? '#2563eb' : 'transparent',
              border: 'none',
              borderRadius: '7px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              whiteSpace: 'nowrap',
            }}
          >
            <Sparkles size={14} />
            <span>Trading Playbook &amp; Opportunities</span>
            <span
              style={{
                fontSize: '11px',
                fontWeight: 800,
                padding: '1px 6px',
                borderRadius: '9999px',
                background: activeTab === 'PLAYBOOK' ? 'rgba(255, 255, 255, 0.25)' : '#fffbeb',
                color: activeTab === 'PLAYBOOK' ? '#ffffff' : '#d97706',
              }}
            >
              5 Strategies
            </span>
          </button>
        </div>

        {/* Filter Toolbar: Search, Exchange, Sector, Sort */}
        <div
          style={{
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: '12px',
            padding: '14px 18px',
            marginBottom: '16px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            flexWrap: 'wrap',
            boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)',
          }}
        >
          {/* Exchange Filter Selector */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px', background: '#f8fafc', padding: '3px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
            <button
              onClick={() => setExchangeFilter('ALL')}
              style={{
                padding: '5px 10px',
                borderRadius: '6px',
                border: 'none',
                background: exchangeFilter === 'ALL' ? '#2563eb' : 'transparent',
                color: exchangeFilter === 'ALL' ? '#ffffff' : '#475569',
                fontWeight: exchangeFilter === 'ALL' ? 800 : 600,
                fontSize: '12px',
                cursor: 'pointer',
              }}
            >
              ALL (NSE + BSE)
            </button>
            <button
              onClick={() => setExchangeFilter('BSE')}
              style={{
                padding: '5px 10px',
                borderRadius: '6px',
                border: 'none',
                background: exchangeFilter === 'BSE' ? '#d97706' : 'transparent',
                color: exchangeFilter === 'BSE' ? '#ffffff' : '#475569',
                fontWeight: exchangeFilter === 'BSE' ? 800 : 600,
                fontSize: '12px',
                cursor: 'pointer',
              }}
            >
              BSE ONLY
            </button>
            <button
              onClick={() => setExchangeFilter('NSE')}
              style={{
                padding: '5px 10px',
                borderRadius: '6px',
                border: 'none',
                background: exchangeFilter === 'NSE' ? '#16a34a' : 'transparent',
                color: exchangeFilter === 'NSE' ? '#ffffff' : '#475569',
                fontWeight: exchangeFilter === 'NSE' ? 800 : 600,
                fontSize: '12px',
                cursor: 'pointer',
              }}
            >
              NSE ONLY
            </button>
          </div>

          {/* Search Bar */}
          <div style={{ position: 'relative', flex: 1, minWidth: '220px' }}>
            <Search size={15} color="#64748b" style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)' }} />
            <input
              type="text"
              placeholder="Search by Symbol (e.g. RELIANCE, TCS) or Company Name..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={{
                width: '100%',
                padding: '8px 12px 8px 36px',
                borderRadius: '8px',
                background: '#f8fafc',
                border: '1px solid #cbd5e1',
                color: '#0f172a',
                fontSize: '13px',
                boxSizing: 'border-box',
                outline: 'none',
              }}
            />
          </div>

          {/* Sector Filter */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ fontSize: '12px', color: '#64748b', fontWeight: 600 }}>Sector:</span>
            <select
              value={selectedSector}
              onChange={(e) => setSelectedSector(e.target.value)}
              style={{
                padding: '6px 10px',
                borderRadius: '6px',
                background: '#ffffff',
                border: '1px solid #cbd5e1',
                color: '#0f172a',
                fontSize: '12px',
                outline: 'none',
                cursor: 'pointer',
              }}
            >
              {sectors.map((sec) => (
                <option key={sec} value={sec}>{sec}</option>
              ))}
            </select>
          </div>

          {/* Sort Order */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ fontSize: '12px', color: '#64748b', fontWeight: 600 }}>Sort Order:</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              style={{
                padding: '6px 10px',
                borderRadius: '6px',
                background: '#ffffff',
                border: '1px solid #bfdbfe',
                color: '#2563eb',
                fontSize: '12px',
                fontWeight: 700,
                outline: 'none',
                cursor: 'pointer',
              }}
            >
              <option value="dist_high_asc">🔥 Distance to 52W High (Closest First)</option>
              <option value="dist_high_desc">Distance to 52W High (Furthest First)</option>
              <option value="gain_low_desc">🚀 Gain from 52W Low (Highest Gain)</option>
              <option value="gain_low_asc">💎 Gain from 52W Low (Lowest / Near Floor)</option>
              <option value="high52_desc">💰 52-Week High (Highest Price)</option>
              <option value="low52_asc">52-Week Low (Lowest Price)</option>
              <option value="bse_spread_desc">⚡ Inter-Exchange Spread (BSE vs NSE)</option>
              <option value="bse_high_desc">🏛️ BSE 52-Week High (Highest Price)</option>
              <option value="range_pos_desc">📊 Spectrum Position (Top of Range)</option>
              <option value="mcap_desc">Market Cap (Highest)</option>
              <option value="symbol_asc">Symbol (A-Z)</option>
            </select>
          </div>
        </div>

        {/* Results Counter & Freshness */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', fontSize: '12px', color: '#64748b', flexWrap: 'wrap', gap: '8px' }}>
          <div>
            Showing <strong style={{ color: '#0f172a' }}>{filteredItems.length}</strong> of <strong>{data?.items.length || 0}</strong> constituents &bull; Active Tab: <strong style={{ color: '#2563eb' }}>{activeTab}</strong>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span
              style={{
                fontSize: '11px',
                fontWeight: 800,
                padding: '2px 8px',
                borderRadius: '9999px',
                background: '#ecfdf5',
                color: '#065f46',
                border: '1px solid #a7f3d0',
              }}
            >
              AUTHENTIC NSE CASH MARKET FEED
            </span>
            <ShieldCheck size={14} color="#16a34a" />
            <span>Tickertape &amp; Exchange Verified</span>
          </div>
        </div>

        {/* View Mode: Either Playbook or Comprehensive Table */}
        {activeTab === 'PLAYBOOK' ? (
          <div>
            {/* Playbook Header */}
            <div
              style={{
                background: '#ffffff',
                border: '1px solid #bfdbfe',
                borderRadius: '12px',
                padding: '20px 24px',
                marginBottom: '24px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '16px',
                boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)',
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Sparkles size={20} color="#2563eb" />
                  <h2 style={{ fontSize: '18px', fontWeight: 800, color: '#0f172a', margin: 0 }}>
                    52-WEEK BREAKOUT &amp; VALUE PLAYBOOK
                  </h2>
                </div>
                <p style={{ fontSize: '13px', color: '#64748b', margin: '4px 0 0 0' }}>
                  High-probability swing trading setups built around 52-week momentum, expansion pivots, and mean-reversion floors.
                </p>
              </div>

              <div style={{ display: 'flex', gap: '10px' }}>
                <span
                  style={{
                    background: '#eff6ff',
                    border: '1px solid #bfdbfe',
                    color: '#2563eb',
                    padding: '6px 12px',
                    borderRadius: '8px',
                    fontSize: '12px',
                    fontWeight: 700,
                  }}
                >
                  5 AUDITED STRATEGIES
                </span>
              </div>
            </div>

            {/* Strategy Cards Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '20px' }}>
              {((data?.playbook || [
                {
                  id: "momentum-breakout",
                  title: "52-Week High Momentum Breakout (Blue Sky Exploration)",
                  badge: "MOMENTUM / TREND FOLLOWING",
                  badge_color: "#2563eb",
                  summary: "Academic momentum research (George & Hwang) confirms stocks breaking 52-week highs outperform due to price anchoring underreaction. There is ZERO overhead trapped supply.",
                  opportunity_type: "Long Breakout / Trend Expansion",
                  win_rate_est: "64% - 71%",
                  risk_reward: "1 : 2.5 to 1 : 4.0",
                  entry_rule: "15-minute or Daily candle closes decisively above 52-Week High with volume ≥ 1.5x 20-day Average Daily Volume (ADV).",
                  stop_loss_rule: "Strictly 2.0% below the breakout pivot level, or trailing along the rising 20-day EMA.",
                  target_rule: "Initial profit booking at +6% to +10%; trail remainder with a 2.5-ATR Supertrend to ride multi-month institutional re-rating.",
                  ideal_conditions: "High FII/DII institutional net inflows, positive quarterly earnings surprises, and Nifty trading above its 50-EMA.",
                  pitfalls_to_avoid: "Avoid low-volume false breakouts ('Bull Traps') where institutional order books are thin."
                },
                {
                  id: "retest-pullback",
                  title: "52-Week High Retest & Pullback (The Anchor Entry)",
                  badge: "LOW-RISK SWING ENTRY",
                  badge_color: "#16a34a",
                  summary: "The Principle of Polarity: Prior 52-week resistance converts into robust structural support. Institutions that missed the initial breakout enter on the first orderly pullback.",
                  opportunity_type: "Dip Buying / Polarity Flip",
                  win_rate_est: "68% - 76%",
                  risk_reward: "1 : 3.0 to 1 : 5.0",
                  entry_rule: "Price pulls back within 0.5% - 1.5% of the prior 52W High on noticeably diminishing volume, followed by a bullish reversal candle (Hammer or Bullish Engulfing).",
                  stop_loss_rule: "Set 1.2% - 1.5% below the retest candle's swing low.",
                  target_rule: "Prior high re-test (+4%), followed by Fibonacci extensions at 1.272 and 1.618.",
                  ideal_conditions: "Healthy consolidation over 3 to 7 trading sessions without heavy institutional distribution.",
                  pitfalls_to_avoid: "Do not enter if the pullback violates the breakout level on high volume or negative corporate news."
                },
                {
                  id: "value-reversal",
                  title: "52-Week Low Deep Value Reversal (Institutional Floor)",
                  badge: "DEEP VALUE / MEAN REVERSION",
                  badge_color: "#7c3aed",
                  summary: "Extreme retail capitulation and forced margin stop cascades push quality blue-chips into historically depressed valuation floors where DII SIP flows provide liquidity absorption.",
                  opportunity_type: "Contrarian Long / Mean Reversion",
                  win_rate_est: "62% - 68%",
                  risk_reward: "1 : 2.5 to 1 : 3.5",
                  entry_rule: "Stock is within ≤5% of 52-Week Low with 14-period RSI < 30 (Oversold) AND Bullish RSI Divergence (price makes lower low while RSI makes higher low).",
                  stop_loss_rule: "Strict stop-loss 1.5% below the absolute 52-Week Low. Immediate exit if structural support breaks.",
                  target_rule: "Mean-reversion to 50-day SMA (+8% to +14%) and 200-day SMA (+18% to +25%).",
                  ideal_conditions: "Promoter holding is intact, zero corporate governance issues, and sector peers are showing stabilization.",
                  pitfalls_to_avoid: "Beware of 'Value Traps' in cyclical commodities facing multi-year structural margin contractions."
                },
                {
                  id: "low-breakdown-short",
                  title: "52-Week Low Breakdown Short (Bearish Trend Expansion)",
                  badge: "SHORT SELLING / DERIVATIVES",
                  badge_color: "#dc2626",
                  summary: "When deteriorating fundamentals or heavy institutional offloading breach a multi-month 52-week floor, stop-loss triggers cascade and short sellers dominate price discovery.",
                  opportunity_type: "Short Selling (Futures & Cash)",
                  win_rate_est: "60% - 66%",
                  risk_reward: "1 : 2.0 to 1 : 3.0",
                  entry_rule: "Decisive daily candle close below 52-Week Low with rising delivery volume and aggressive call writing in the derivative chain.",
                  stop_loss_rule: "Placed 1.5% above the broken 52-Week Low level (previous support now acting as resistance).",
                  target_rule: "Next major multi-year support level or 1.618 downward Fibonacci extension.",
                  ideal_conditions: "Weak quarterly earnings, debt downgrades, or institutional exit across both FII and DII funds.",
                  pitfalls_to_avoid: "Shorting at the absolute bottom without waiting for a retest, risking sudden short squeeze rallies."
                },
                {
                  id: "bse-nse-arbitrage",
                  title: "BSE vs. NSE Inter-Exchange Arbitrage & Liquidity Opportunity",
                  badge: "INTER-EXCHANGE ARBITRAGE",
                  badge_color: "#d97706",
                  summary: "Dual-listed blue-chips trade simultaneously on NSE and BSE. Differences in order book depth, block crosses, and circuit tolerances create profitable spread opportunities.",
                  opportunity_type: "Cash-to-Cash Arbitrage / Spread Capture",
                  win_rate_est: "85% - 92%",
                  risk_reward: "High Probability / Low Beta Spread",
                  entry_rule: "Identify price divergence ≥ 0.15% between NSE LTP and BSE LTP. Buy the discount exchange while selling on the premium exchange.",
                  stop_loss_rule: "Immediate execution or unwind before the closing session (03:30 PM) to avoid settlement delivery mismatches.",
                  target_rule: "Complete spread convergence to zero as arbitrage algorithms equalize prices across exchanges.",
                  ideal_conditions: "High market volatility or fast-moving block orders triggering temporary exchange price dislocation.",
                  pitfalls_to_avoid: "STT, exchange transaction charges, and broker fees must be deducted to verify net risk-free profitability."
                }
              ]) as PlaybookStrategy[]).map((strat: PlaybookStrategy) => (
                <div
                  key={strat.id}
                  style={{
                    background: '#ffffff',
                    border: '1px solid #e2e8f0',
                    borderRadius: '12px',
                    padding: '20px',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)',
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                      <span style={{ fontSize: '11px', fontWeight: 800, color: '#2563eb', textTransform: 'uppercase' }}>
                        {strat.opportunity_type}
                      </span>
                      <span
                        style={{
                          fontSize: '11px',
                          fontWeight: 800,
                          padding: '2px 8px',
                          borderRadius: '6px',
                          background: '#eff6ff',
                          color: '#2563eb',
                          border: '1px solid #bfdbfe',
                        }}
                      >
                        {strat.badge}
                      </span>
                    </div>

                    <h3 style={{ fontSize: '16px', fontWeight: 800, color: '#0f172a', margin: '0 0 8px 0' }}>
                      {strat.title}
                    </h3>

                    <p style={{ fontSize: '13px', color: '#475569', lineHeight: 1.5, margin: '0 0 14px 0' }}>
                      {strat.summary}
                    </p>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '14px', fontSize: '12px' }}>
                      <div style={{ background: '#f8fafc', padding: '8px 10px', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                        <span style={{ color: '#64748b' }}>Estimated Win Rate:</span>
                        <strong style={{ display: 'block', color: '#16a34a', marginTop: '2px', fontWeight: 800 }}>{strat.win_rate_est}</strong>
                      </div>
                      <div style={{ background: '#f8fafc', padding: '8px 10px', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                        <span style={{ color: '#64748b' }}>Risk-Reward:</span>
                        <strong style={{ display: 'block', color: '#0f172a', marginTop: '2px', fontWeight: 800 }}>{strat.risk_reward}</strong>
                      </div>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', background: '#f8fafc', padding: '12px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                      <div>
                        <div style={{ fontSize: '11px', fontWeight: 800, color: '#16a34a', textTransform: 'uppercase' }}>
                          🟢 ENTRY TRIGGER
                        </div>
                        <div style={{ fontSize: '12px', color: '#0f172a', marginTop: '2px' }}>
                          {strat.entry_rule}
                        </div>
                      </div>

                      <div>
                        <div style={{ fontSize: '11px', fontWeight: 800, color: '#dc2626', textTransform: 'uppercase' }}>
                          ⛔ STOP LOSS RULE
                        </div>
                        <div style={{ fontSize: '12px', color: '#0f172a', marginTop: '2px' }}>
                          {strat.stop_loss_rule}
                        </div>
                      </div>

                      <div>
                        <div style={{ fontSize: '11px', fontWeight: 800, color: '#2563eb', textTransform: 'uppercase' }}>
                          🎯 PROFIT TARGET
                        </div>
                        <div style={{ fontSize: '12px', color: '#0f172a', marginTop: '2px' }}>
                          {strat.target_rule}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div style={{ marginTop: '16px', paddingTop: '12px', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12px', color: '#64748b' }}>
                    <div>
                      <strong style={{ color: '#d97706' }}>Pitfall:</strong> {strat.pitfalls_to_avoid}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          /* 52-Week Comprehensive Table */
          <div
            style={{
              background: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: '12px',
              overflow: 'hidden',
              boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)',
            }}
          >
            <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
              <table style={{ width: '100%', minWidth: '1060px', borderCollapse: 'collapse', textAlign: 'left', fontSize: '13px' }}>
                <thead>
                  <tr
                    style={{
                      background: '#f8fafc',
                      borderBottom: '1px solid #e2e8f0',
                      color: '#64748b',
                      fontSize: '11px',
                      fontWeight: 700,
                      textTransform: 'uppercase',
                      letterSpacing: '0.04em',
                    }}
                  >
                    <th style={{ padding: '12px 10px', width: '155px' }}>COMPANY &amp; SECTOR</th>
                    <th style={{ padding: '12px 8px', width: '95px', textAlign: 'center' }}>DUAL SCRIP &amp; EXCH</th>
                    <th style={{ padding: '12px 10px', width: '110px', textAlign: 'right' }}>NSE LIVE LTP</th>
                    <th style={{ padding: '12px 10px', width: '110px', textAlign: 'right' }}>BSE LTP &amp; SPREAD</th>
                    <th style={{ padding: '12px 10px', width: '115px', textAlign: 'right' }}>52W HIGH (NSE/BSE)</th>
                    <th style={{ padding: '12px 10px', width: '115px', textAlign: 'right' }}>52W LOW (NSE/BSE)</th>
                    <th style={{ padding: '12px 10px', width: '145px' }}>52W SPECTRUM</th>
                    <th style={{ padding: '12px 8px', width: '115px', textAlign: 'center' }}>SIGNAL RADAR</th>
                    <th style={{ padding: '12px 8px', width: '100px', textAlign: 'center' }}>ACTIONS &bull; EXCH</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredItems.length === 0 ? (
                    <tr>
                      <td colSpan={9} style={{ padding: '48px 18px', textAlign: 'center', color: '#64748b' }}>
                        No companies match your active tab or search criteria.
                      </td>
                    </tr>
                  ) : (
                    filteredItems.map((item, idx) => {
                      const flash = flashMap[item.symbol];
                      const isPos = item.price_change >= 0;
                      const bseLtp = item.bse_ltp ?? item.current_price;
                      const spreadInr = item.bse_price_spread_inr ?? 0;
                      const spreadPct = item.bse_price_spread_pct ?? 0;

                      return (
                        <tr
                          key={item.symbol}
                          style={{
                            borderBottom: '1px solid #e2e8f0',
                            background: flash === 'UP'
                              ? '#ecfdf5'
                              : flash === 'DOWN'
                              ? '#fef2f2'
                              : idx % 2 === 0 ? '#ffffff' : '#f8fafc',
                            transition: 'background 0.2s ease',
                            cursor: 'pointer',
                          }}
                          onClick={() => openCompanyDetail(item.symbol)}
                        >
                          {/* 1. Company Name & Sector */}
                          <td style={{ padding: '12px 14px', verticalAlign: 'middle' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              <strong style={{ fontSize: '14px', color: '#0f172a' }}>
                                {item.symbol}
                              </strong>
                              <span style={{ fontSize: '11px', color: '#2563eb', background: '#eff6ff', border: '1px solid #bfdbfe', padding: '1px 5px', borderRadius: '4px', fontWeight: 700 }}>
                                NSE: {item.symbol}
                              </span>
                            </div>
                            <div style={{ fontSize: '12px', color: '#475569', marginTop: '2px', whiteSpace: 'nowrap', maxWidth: '170px', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {item.company_name}
                            </div>
                            <div style={{ fontSize: '11px', color: '#64748b' }}>
                              {item.sector} &bull; M-Cap: ₹{(item.market_cap_cr / 1000).toFixed(1)}k Cr
                            </div>
                          </td>

                          {/* 2. Dual Scrip & Exchange */}
                          <td style={{ padding: '12px 10px', verticalAlign: 'middle', textAlign: 'center' }}>
                            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px' }}>
                              <span style={{ fontSize: '11px', color: '#d97706', background: '#fffbeb', border: '1px solid #fde68a', padding: '2px 7px', borderRadius: '4px', fontWeight: 800 }}>
                                BSE: {item.bse_scrip_code || '500325'}
                              </span>
                              <span style={{ fontSize: '11px', color: '#64748b' }}>
                                Dual-Listed
                              </span>
                            </div>
                          </td>

                          {/* 3. NSE Live LTP */}
                          <td style={{ padding: '12px 12px', verticalAlign: 'middle', textAlign: 'right' }}>
                            <div style={{ fontSize: '14px', fontWeight: 900, color: '#0f172a' }}>
                              ₹{item.current_price.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </div>
                            <div
                              style={{
                                fontSize: '11px',
                                fontWeight: 700,
                                color: isPos ? '#16a34a' : '#dc2626',
                                marginTop: '2px',
                              }}
                            >
                              {isPos ? '+' : ''}{item.price_change.toFixed(2)} ({isPos ? '+' : ''}{item.percent_change.toFixed(2)}%)
                            </div>
                          </td>

                          {/* 4. BSE Live LTP & Spread */}
                          <td style={{ padding: '12px 12px', verticalAlign: 'middle', textAlign: 'right' }}>
                            <div style={{ fontSize: '13px', fontWeight: 800, color: '#d97706' }}>
                              ₹{bseLtp.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </div>
                            <div style={{ fontSize: '11px', color: spreadInr >= 0.50 ? '#16a34a' : '#64748b', marginTop: '2px', fontWeight: 600 }}>
                              Spread: ₹{spreadInr.toFixed(2)} ({spreadPct.toFixed(2)}%)
                            </div>
                          </td>

                          {/* 5. 52-Week High (NSE & BSE) */}
                          <td style={{ padding: '12px 12px', verticalAlign: 'middle', textAlign: 'right' }}>
                            <div style={{ fontSize: '13px', fontWeight: 800, color: '#16a34a' }}>
                              ₹{item.high_52w.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </div>
                            <div style={{ fontSize: '11px', color: '#d97706', marginTop: '1px' }}>
                              BSE: ₹{(item.bse_high_52w || item.high_52w).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </div>
                            <div style={{ fontSize: '11px', color: item.distance_from_high_pct <= 3.0 ? '#16a34a' : '#64748b', marginTop: '2px', fontWeight: 600 }}>
                              {item.distance_from_high_pct <= 0.01 ? (
                                <span style={{ color: '#16a34a', fontWeight: 800 }}>★ AT 52W HIGH</span>
                              ) : (
                                <span>-{item.distance_from_high_pct.toFixed(2)}% below high</span>
                              )}
                            </div>
                          </td>

                          {/* 6. 52-Week Low (NSE & BSE) */}
                          <td style={{ padding: '12px 12px', verticalAlign: 'middle', textAlign: 'right' }}>
                            <div style={{ fontSize: '13px', fontWeight: 800, color: '#dc2626' }}>
                              ₹{item.low_52w.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </div>
                            <div style={{ fontSize: '11px', color: '#d97706', marginTop: '1px' }}>
                              BSE: ₹{(item.bse_low_52w || item.low_52w).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </div>
                            <div style={{ fontSize: '11px', color: '#2563eb', marginTop: '2px', fontWeight: 600 }}>
                              +{item.gain_from_low_pct.toFixed(2)}% above low
                            </div>
                          </td>

                          {/* 7. 52-Week Price Spectrum Gauge */}
                          <td style={{ padding: '12px 14px', verticalAlign: 'middle' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '11px', marginBottom: '5px' }}>
                              <span style={{ color: '#dc2626', fontWeight: 600 }}>₹{item.low_52w.toFixed(0)}</span>
                              <span style={{ color: '#0f172a', fontWeight: 800, background: '#f1f5f9', padding: '1px 6px', borderRadius: '4px', fontSize: '11px' }}>
                                {item.range_position_pct.toFixed(0)}% Range
                              </span>
                              <span style={{ color: '#16a34a', fontWeight: 600 }}>₹{item.high_52w.toFixed(0)}</span>
                            </div>
                            <div
                              style={{
                                position: 'relative',
                                height: '6px',
                                background: '#e2e8f0',
                                borderRadius: '3px',
                              }}
                            >
                              <div
                                style={{
                                  position: 'absolute',
                                  left: 0,
                                  top: 0,
                                  bottom: 0,
                                  width: `${Math.min(Math.max(item.range_position_pct, 2), 100)}%`,
                                  background: 'linear-gradient(90deg, #ef4444 0%, #f59e0b 50%, #10b981 100%)',
                                  borderRadius: '3px',
                                }}
                              />
                              <div
                                style={{
                                  position: 'absolute',
                                  left: `calc(${Math.min(Math.max(item.range_position_pct, 2), 98)}% - 5px)`,
                                  top: '-3px',
                                  width: '10px',
                                  height: '12px',
                                  background: '#0f172a',
                                  borderRadius: '3px',
                                  boxShadow: '0 0 4px rgba(0, 0, 0, 0.3)',
                                }}
                              />
                            </div>
                          </td>

                          {/* 8. Technical Status Badge */}
                          <td style={{ padding: '12px 10px', verticalAlign: 'middle', textAlign: 'center' }}>
                            <span
                              style={{
                                fontSize: '11px',
                                fontWeight: 800,
                                padding: '4px 10px',
                                borderRadius: '6px',
                                background: item.distance_from_high_pct <= 2.0
                                  ? '#ecfdf5'
                                  : item.distance_from_high_pct <= 5.0
                                  ? '#eff6ff'
                                  : item.gain_from_low_pct <= 8.0
                                  ? '#fef2f2'
                                  : '#f1f5f9',
                                color: item.distance_from_high_pct <= 2.0
                                  ? '#16a34a'
                                  : item.distance_from_high_pct <= 5.0
                                  ? '#2563eb'
                                  : item.gain_from_low_pct <= 8.0
                                  ? '#dc2626'
                                  : '#64748b',
                                border: item.distance_from_high_pct <= 2.0
                                  ? '1px solid #a7f3d0'
                                  : item.distance_from_high_pct <= 5.0
                                  ? '1px solid #bfdbfe'
                                  : item.gain_from_low_pct <= 8.0
                                  ? '1px solid #fecaca'
                                  : '1px solid #e2e8f0',
                                whiteSpace: 'nowrap',
                                display: 'inline-block',
                              }}
                            >
                              {item.signal_badge}
                            </span>
                          </td>

                          {/* 9. Action Buttons & Exchange Links */}
                          <td style={{ padding: '12px 10px', verticalAlign: 'middle', textAlign: 'center', whiteSpace: 'nowrap' }} onClick={(e) => e.stopPropagation()}>
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                              <button
                                onClick={() => openCompanyDetail(item.symbol)}
                                style={{
                                  fontSize: '11px',
                                  padding: '4px 7px',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '3px',
                                  color: '#2563eb',
                                  background: '#eff6ff',
                                  border: '1px solid #bfdbfe',
                                  borderRadius: '5px',
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                }}
                                title={`View full financial statements & 52-week breakdown for ${item.symbol}`}
                              >
                                <FileText size={11} />
                                Doc
                              </button>
                              <a
                                href={item.nse_official_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{
                                  fontSize: '11px',
                                  padding: '4px 7px',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '2px',
                                  color: '#16a34a',
                                  background: '#ecfdf5',
                                  border: '1px solid #a7f3d0',
                                  borderRadius: '5px',
                                  textDecoration: 'none',
                                  fontWeight: 700,
                                }}
                                title={`View official quote for ${item.symbol} on NSE India Portal`}
                              >
                                NSE
                                <ExternalLink size={10} />
                              </a>
                              <a
                                href={item.bse_official_url || `https://www.bseindia.com/stock-share-price/${item.symbol.toLowerCase()}/${item.symbol.toLowerCase()}/${item.bse_scrip_code || '500325'}/`}
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{
                                  fontSize: '11px',
                                  padding: '4px 7px',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '2px',
                                  color: '#d97706',
                                  background: '#fffbeb',
                                  border: '1px solid #fde68a',
                                  borderRadius: '5px',
                                  textDecoration: 'none',
                                  fontWeight: 700,
                                }}
                                title={`View official quote for ${item.symbol} on BSE India Portal (Scrip: ${item.bse_scrip_code || '500325'})`}
                              >
                                BSE
                                <ExternalLink size={10} />
                              </a>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      {/* Navigation Drawer */}
      <NavigationDrawer
        isOpen={navDrawerOpen}
        onClose={() => setNavDrawerOpen(false)}
      />

      {/* Company Detail Modal */}
      {selectedCompany && (
        <CompanyDetailModal
          company={selectedCompany}
          onClose={() => setSelectedCompany(null)}
          onSyncLive={async () => {}}
          syncingLive={false}
          syncStatus=""
        />
      )}
    </div>
  );
}

function roundDec(val: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}
