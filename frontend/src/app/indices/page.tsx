'use client';

import React, { useEffect, useState, useMemo } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import {
  ArrowLeft,
  Search,
  TrendingUp,
  TrendingDown,
  Activity,
  Globe2,
  Layers,
  ArrowUpRight,
  ArrowDownRight,
  Sparkles,
  RefreshCw,
  Scale,
  ShieldCheck,
  Clock,
  ExternalLink,
  ChevronRight,
  Menu
} from 'lucide-react';
import IndicesBarometer from '@/components/IndicesBarometer';
import IndexConstituentsModal from '@/components/IndexConstituentsModal';
import { getApiBase } from '@/config/api';

const NavigationDrawer = dynamic(() => import('@/components/NavigationDrawer'), {
  ssr: false,
  loading: () => null
});

export interface IndexData {
  index: string;
  index_symbol: string;
  category: string;
  category_group?: string;
  last_price: number;
  variation: number;
  percent_change: number;
  open: number;
  high: number;
  low: number;
  previous_close: number;
  year_high: number;
  year_low: number;
  pe: string;
  pb: string;
  dy: string;
  advances: string;
  declines: string;
  unchanged: string;
  per_change_30d: number;
  per_change_365d: number;
  chart_today?: string;
}

export interface GiftNiftyData {
  name: string;
  symbol: string;
  exchange: string;
  contract: string;
  last_price: number;
  change: number;
  percent_change: number;
  open: number;
  high: number;
  low: number;
  previous_close: number;
  underlying_spot: number;
  basis_premium: number;
  volume_contracts: number;
  open_interest: number;
  trading_hours: string;
  currency: string;
  status: string;
}

export interface IndiaVixData {
  name: string;
  symbol: string;
  exchange: string;
  last_price: number;
  change: number;
  percent_change: number;
  open: number;
  high: number;
  low: number;
  previous_close: number;
  year_high: number;
  year_low: number;
  volatility_status: string;
  per_change_30d: number;
  per_change_365d: number;
  chart_today?: string;
  interpretation: string;
}

// In-memory instant client cache for 0ms transitions
let globalIndicesCache: any = null;

export default function AllIndicesPage() {
  const [indices, setIndices] = useState<IndexData[]>(() => globalIndicesCache?.indices || []);
  const [giftNifty, setGiftNifty] = useState<GiftNiftyData | null>(() => globalIndicesCache?.gift_nifty || null);
  const [indiaVix, setIndiaVix] = useState<IndiaVixData | null>(() => globalIndicesCache?.india_vix || null);
  const [loading, setLoading] = useState<boolean>(!globalIndicesCache);
  const [search, setSearch] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [sortBy, setSortBy] = useState<string>('change_desc');
  const [marketBreadth, setMarketBreadth] = useState<{ advances: number; declines: number; unchanged: number; ratio: number } | null>(() => globalIndicesCache?.market_breadth || null);
  const [timestamp, setTimestamp] = useState<string>(() => globalIndicesCache?.timestamp || '');
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [selectedConstituentIndex, setSelectedConstituentIndex] = useState<string | null>(null);
  const [navDrawerOpen, setNavDrawerOpen] = useState<boolean>(false);

  // Ensure body scroll is never blocked on this separate page
  useEffect(() => {
    document.body.style.overflow = 'auto';
    document.documentElement.style.overflow = 'auto';
  }, []);

  const fetchIndicesData = async (force: boolean = false, retries = 2) => {
    if (force) setRefreshing(true);
    else if (!globalIndicesCache) setLoading(true);

    try {
      const apiBase = getApiBase();
      const res = await fetch(`${apiBase}/api/indices?force_refresh=${force}`);
      if (res.ok) {
        const data = await res.json();
        globalIndicesCache = data;
        try {
          sessionStorage.setItem('all_indices_cache', JSON.stringify(data));
        } catch (_) {}
        setIndices(data.indices || []);
        setGiftNifty(data.gift_nifty || null);
        setIndiaVix(data.india_vix || null);
        setMarketBreadth(data.market_breadth || null);
        setTimestamp(data.timestamp || '');
      } else {
        throw new Error(`HTTP ${res.status}`);
      }
    } catch (err) {
      if (retries > 0) {
        setTimeout(() => fetchIndicesData(force, retries - 1), 600);
      } else {
        console.error('Failed to load indices data:', err);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (!globalIndicesCache) {
      try {
        const stored = sessionStorage.getItem('all_indices_cache');
        if (stored) {
          const parsed = JSON.parse(stored);
          globalIndicesCache = parsed;
          setIndices(parsed.indices || []);
          setGiftNifty(parsed.gift_nifty || null);
          setIndiaVix(parsed.india_vix || null);
          setMarketBreadth(parsed.market_breadth || null);
          setTimestamp(parsed.timestamp || '');
          setLoading(false);
        }
      } catch (_) {}
    }
    fetchIndicesData();
    const interval = setInterval(() => fetchIndicesData(false), 15000);
    return () => clearInterval(interval);
  }, []);

  const categories = useMemo(() => {
    return [
      'All',
      'Derivatives (F&O)',
      'Broad Market',
      'Sectoral',
      'Thematic',
      'Strategy',
      'Fixed Income',
    ];
  }, []);

  const filteredIndices = useMemo(() => {
    const s = search.toLowerCase().trim();
    return indices
      .filter((item) => {
        const matchesCategory =
          selectedCategory === 'All' ||
          item.category_group?.toLowerCase() === selectedCategory.toLowerCase() ||
          item.category.toLowerCase().includes(selectedCategory.toLowerCase());

        const matchesSearch =
          !s ||
          item.index.toLowerCase().includes(s) ||
          item.index_symbol.toLowerCase().includes(s) ||
          item.category.toLowerCase().includes(s);

        return matchesCategory && matchesSearch;
      })
      .sort((a, b) => {
        if (sortBy === 'change_desc') return b.percent_change - a.percent_change;
        if (sortBy === 'change_asc') return a.percent_change - b.percent_change;
        if (sortBy === 'price_desc') return b.last_price - a.last_price;
        if (sortBy === 'name_asc') return a.index.localeCompare(b.index);
        return 0;
      });
  }, [indices, search, selectedCategory, sortBy]);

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
          padding: '16px 24px',
          boxShadow: '0 1px 3px rgba(0, 0, 0, 0.04)',
        }}
      >
        <div
          style={{
            maxWidth: '1440px',
            margin: '0 auto',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '16px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
            <Link
              href="/"
              className="btn btn-secondary"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '0.8rem',
                padding: '8px 12px',
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                color: '#334155',
                borderRadius: '8px',
                fontWeight: 600,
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
                fontSize: '0.82rem',
                padding: '8px 14px',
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
                width: '42px',
                height: '42px',
                borderRadius: '12px',
                background: 'linear-gradient(135deg, #1d4ed8 0%, #7c3aed 100%)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 0 20px rgba(37, 99, 235, 0.25)',
              }}
            >
              <Layers size={22} color="white" />
            </div>

            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <h1 style={{ fontSize: '1.25rem', fontWeight: 800, letterSpacing: '-0.02em', color: '#0f172a' }}>
                  ALL INDIAN INDICES DIRECTORY & LIVE BAROMETER
                </h1>
                <span className="badge badge-primary">{indices.length} INDICES</span>
                <span className="badge badge-success">NSE & BSE OFFICIAL</span>
              </div>
              <p style={{ fontSize: '0.78rem', color: '#64748b' }}>
                Dedicated Full-Page Market Intelligence &bull; Live GIFT NIFTY, INDIA VIX & 140 Benchmark Indices
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            {marketBreadth && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  background: '#f8fafc',
                  padding: '6px 14px',
                  borderRadius: '10px',
                  border: '1px solid #e2e8f0',
                  fontSize: '0.78rem',
                }}
              >
                <span style={{ color: '#64748b' }}>Market Breadth:</span>
                <span style={{ color: '#059669', fontWeight: 700 }}>▲ {marketBreadth.advances} Adv</span>
                <span style={{ color: '#dc2626', fontWeight: 700 }}>▼ {marketBreadth.declines} Dec</span>
                <span style={{ color: '#64748b', fontSize: '0.7rem' }}>({marketBreadth.ratio}:1 A/D)</span>
              </div>
            )}

            <button
              onClick={() => fetchIndicesData(true)}
              disabled={refreshing}
              className="btn btn-secondary"
              style={{
                padding: '8px 14px',
                fontSize: '0.8rem',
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
              title="Refresh live indices from NSE"
            >
              <RefreshCw size={14} className={refreshing ? 'pulse-indicator' : ''} />
              <span>{refreshing ? 'Syncing...' : 'Sync Live'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Top Barometer Strip */}
      <IndicesBarometer onOpenAllIndices={() => {}} />

      {/* Main Page Scrollable Body */}
      <main style={{ flex: 1, maxWidth: '1680px', width: '100%', margin: '0 auto', padding: '24px 24px 80px 24px' }}>
        
        {/* Spotlight Hero Grid: GIFT NIFTY and INDIA VIX */}
        <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(460px, 1fr))', gap: '20px', marginBottom: '28px' }}>
          
          {/* 1. GIFT NIFTY HERO CARD */}
          {giftNifty && (
            <div
              style={{
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: '16px',
                padding: '24px',
                position: 'relative',
                overflow: 'hidden',
                boxShadow: '0 4px 20px -2px rgba(0, 0, 0, 0.05)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '16px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <div
                    style={{
                      width: '44px',
                      height: '44px',
                      borderRadius: '12px',
                      background: 'linear-gradient(135deg, #db2777 0%, #ec4899 100%)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      boxShadow: '0 4px 12px rgba(219, 39, 119, 0.25)',
                    }}
                  >
                    <Globe2 size={24} color="white" />
                  </div>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <h2 style={{ fontSize: '1.35rem', fontWeight: 800, color: '#be185d', letterSpacing: '-0.01em' }}>
                        GIFT NIFTY
                      </h2>
                      <span className="badge" style={{ background: '#fdf2f8', color: '#db2777', border: '1px solid #fbcfe8', fontSize: '0.68rem', fontWeight: 700 }}>
                        NSE IX GIFT CITY
                      </span>
                      <span className="badge badge-success" style={{ fontSize: '0.68rem' }}>
                        LIVE TRADING
                      </span>
                      <span className="badge" style={{ background: '#eff6ff', color: '#2563eb', border: '1px solid #bfdbfe', fontSize: '0.68rem', fontWeight: 700 }}>
                        TRADINGVIEW LIVE
                      </span>
                    </div>
                    <p style={{ fontSize: '0.78rem', color: '#64748b', marginTop: '2px' }}>
                      International Benchmark Futures &bull; {giftNifty.contract}
                    </p>
                  </div>
                </div>

                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: '1.85rem', fontWeight: 900, color: '#0f172a' }}>
                    ₹{giftNifty.last_price.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </div>
                  <div
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      fontWeight: 700,
                      fontSize: '0.85rem',
                      color: giftNifty.change >= 0 ? '#059669' : '#dc2626',
                      marginTop: '2px',
                    }}
                  >
                    {giftNifty.change >= 0 ? <TrendingUp size={14} /> : <TrendingDown size={14} />}
                    {giftNifty.change >= 0 ? '+' : ''}{giftNifty.change.toFixed(2)} ({giftNifty.percent_change.toFixed(2)}%)
                  </div>
                </div>
              </div>

              {/* Metadata Grid */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(4, 1fr)',
                  gap: '12px',
                  padding: '14px 16px',
                  borderRadius: '12px',
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  fontSize: '0.8rem',
                }}
              >
                <div>
                  <div style={{ color: '#64748b', fontSize: '0.7rem', fontWeight: 600 }}>UNDERLYING SPOT</div>
                  <div style={{ fontWeight: 700, color: '#0284c7', marginTop: '2px' }}>
                    ₹{giftNifty.underlying_spot.toLocaleString('en-IN')}
                  </div>
                </div>
                <div>
                  <div style={{ color: '#64748b', fontSize: '0.7rem', fontWeight: 600 }}>BASIS / PREMIUM</div>
                  <div style={{ fontWeight: 700, color: giftNifty.basis_premium >= 0 ? '#059669' : '#dc2626', marginTop: '2px' }}>
                    {giftNifty.basis_premium >= 0 ? '+' : ''}{giftNifty.basis_premium.toFixed(2)} pts
                  </div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted, #64748b)', fontSize: '0.7rem', fontWeight: 600 }}>DAY RANGE (H / L)</div>
                  <div style={{ fontWeight: 600, color: 'var(--text-primary, #0f172a)', marginTop: '2px' }}>
                    {giftNifty.high.toLocaleString('en-IN')} / {giftNifty.low.toLocaleString('en-IN')}
                  </div>
                </div>
                <div>
                  <div style={{ color: '#64748b', fontSize: '0.7rem', fontWeight: 600 }}>VOLUME (CONTRACTS)</div>
                  <div style={{ fontWeight: 700, color: '#d97706', marginTop: '2px' }}>
                    {giftNifty.volume_contracts.toLocaleString('en-IN')}
                  </div>
                </div>
              </div>

              <div style={{ marginTop: '12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.75rem', color: '#64748b' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Clock size={13} color="#db2777" />
                  {giftNifty.trading_hours}
                </span>
                <span>Currency: <strong style={{ color: '#0f172a' }}>{giftNifty.currency}</strong></span>
              </div>
            </div>
          )}

          {/* 2. INDIA VIX HERO CARD */}
          {indiaVix && (
            <div
              style={{
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: '16px',
                padding: '24px',
                position: 'relative',
                overflow: 'hidden',
                boxShadow: '0 4px 20px -2px rgba(0, 0, 0, 0.05)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '16px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <div
                    style={{
                      width: '44px',
                      height: '44px',
                      borderRadius: '12px',
                      background: 'linear-gradient(135deg, #d97706 0%, #f59e0b 100%)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      boxShadow: '0 4px 12px rgba(217, 119, 6, 0.25)',
                    }}
                  >
                    <Activity size={24} color="white" />
                  </div>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <h2 style={{ fontSize: '1.35rem', fontWeight: 800, color: '#d97706', letterSpacing: '-0.01em' }}>
                        INDIA VIX
                      </h2>
                      <span className="badge" style={{ background: '#fffbeb', color: '#b45309', border: '1px solid #fde68a', fontSize: '0.68rem', fontWeight: 700 }}>
                        VOLATILITY GAUGE
                      </span>
                    </div>
                    <p style={{ fontSize: '0.78rem', color: '#64748b', marginTop: '2px' }}>
                      NSE 30-Day Implied Volatility &bull; Market Risk Barometer
                    </p>
                  </div>
                </div>

                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: '1.85rem', fontWeight: 900, color: '#0f172a' }}>
                    {indiaVix.last_price.toFixed(2)}
                  </div>
                  <div
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      fontWeight: 700,
                      fontSize: '0.85rem',
                      color: indiaVix.change <= 0 ? '#059669' : '#dc2626',
                      marginTop: '2px',
                    }}
                  >
                    {indiaVix.change >= 0 ? <TrendingUp size={14} /> : <TrendingDown size={14} />}
                    {indiaVix.change >= 0 ? '+' : ''}{indiaVix.change.toFixed(2)} ({indiaVix.percent_change.toFixed(2)}%)
                  </div>
                </div>
              </div>

              {/* VIX Volatility Gauge Bar */}
              <div style={{ marginBottom: '14px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', color: '#64748b', marginBottom: '5px' }}>
                  <span>Sentiment Status: <strong style={{ color: '#d97706' }}>{indiaVix.volatility_status}</strong></span>
                  <span>Range: 8.0 &mdash; 30.0+</span>
                </div>
                <div style={{ height: '8px', borderRadius: '4px', background: '#e2e8f0', overflow: 'hidden', display: 'flex' }}>
                  <div style={{ width: '25%', background: '#10b981' }} title="Low Volatility (<13)" />
                  <div style={{ width: '25%', background: '#f59e0b' }} title="Normal Volatility (13-17.5)" />
                  <div style={{ width: '25%', background: '#f97316' }} title="Elevated Volatility (17.5-22)" />
                  <div style={{ width: '25%', background: '#ef4444' }} title="High Volatility (>22)" />
                </div>
              </div>

              {/* Metadata Grid */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(4, 1fr)',
                  gap: '12px',
                  padding: '14px 16px',
                  borderRadius: '12px',
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  fontSize: '0.8rem',
                }}
              >
                <div>
                  <div style={{ color: 'var(--text-muted, #64748b)', fontSize: '0.7rem', fontWeight: 600 }}>52W HIGH / LOW</div>
                  <div style={{ fontWeight: 700, color: 'var(--text-primary, #0f172a)', marginTop: '2px' }}>
                    {indiaVix.year_high.toFixed(2)} / {indiaVix.year_low.toFixed(2)}
                  </div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted, #64748b)', fontSize: '0.7rem', fontWeight: 600 }}>DAY RANGE</div>
                  <div style={{ fontWeight: 600, color: 'var(--text-primary, #0f172a)', marginTop: '2px' }}>
                    {indiaVix.high.toFixed(2)} / {indiaVix.low.toFixed(2)}
                  </div>
                </div>
                <div>
                  <div style={{ color: '#64748b', fontSize: '0.7rem', fontWeight: 600 }}>30D CHANGE</div>
                  <div style={{ fontWeight: 700, color: indiaVix.per_change_30d >= 0 ? '#dc2626' : '#059669', marginTop: '2px' }}>
                    {indiaVix.per_change_30d >= 0 ? '+' : ''}{indiaVix.per_change_30d.toFixed(2)}%
                  </div>
                </div>
                <div>
                  <div style={{ color: '#64748b', fontSize: '0.7rem', fontWeight: 600 }}>365D CHANGE</div>
                  <div style={{ fontWeight: 700, color: indiaVix.per_change_365d >= 0 ? '#dc2626' : '#059669', marginTop: '2px' }}>
                    {indiaVix.per_change_365d >= 0 ? '+' : ''}{indiaVix.per_change_365d.toFixed(2)}%
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Filter & Search Bar */}
        <section
          style={{
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: '14px',
            padding: '20px 24px',
            marginBottom: '24px',
            display: 'flex',
            flexDirection: 'column',
            gap: '16px',
            boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)',
          }}
        >
          {/* Category Tabs */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', overflowX: 'auto', scrollbarWidth: 'none' }}>
            <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#64748b', marginRight: '6px' }}>
              INDEX CATEGORY:
            </span>
            {categories.map((cat) => {
              const isSelected = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  onClick={() => setSelectedCategory(cat)}
                  style={{
                    padding: '8px 16px',
                    borderRadius: '8px',
                    fontSize: '0.8rem',
                    fontWeight: isSelected ? 700 : 500,
                    background: isSelected ? '#2563eb' : '#f8fafc',
                    border: isSelected ? '1px solid #1d4ed8' : '1px solid #cbd5e1',
                    color: isSelected ? '#ffffff' : '#475569',
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    transition: 'all 0.15s ease',
                  }}
                >
                  {cat}
                </button>
              );
            })}
          </div>

          {/* Search Input & Sorters */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px', flexWrap: 'wrap' }}>
            <div style={{ position: 'relative', flex: '1 1 340px' }}>
              <Search size={18} style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)', color: '#64748b' }} />
              <input
                type="text"
                placeholder="Search across all 140+ indices (e.g. NIFTY BANK, IT, FMCG, AUTO, SENSEX, SMALLCAP)..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={{
                  width: '100%',
                  padding: '12px 14px 12px 42px',
                  borderRadius: '10px',
                  background: '#f8fafc',
                  border: '1px solid #cbd5e1',
                  color: '#0f172a',
                  fontSize: '0.88rem',
                  outline: 'none',
                }}
              />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <span style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 600 }}>Sort By:</span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                style={{
                  padding: '10px 14px',
                  borderRadius: '8px',
                  background: '#f8fafc',
                  border: '1px solid #cbd5e1',
                  color: '#0f172a',
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                  outline: 'none',
                }}
              >
                <option value="change_desc">Top Gainers (% High to Low)</option>
                <option value="change_asc">Top Losers (% Low to High)</option>
                <option value="price_desc">Index Value (Highest First)</option>
                <option value="name_asc">Index Name (A to Z)</option>
              </select>
              <span style={{ fontSize: '0.8rem', color: '#64748b' }}>
                Showing <strong>{filteredIndices.length}</strong> of {indices.length}
              </span>
            </div>
          </div>
        </section>

        {/* FULL 140 INDICES DATA TABLE - COMPLETELY SCROLLABLE */}
        <section
          style={{
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: '16px',
            overflow: 'hidden',
            boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)',
          }}
        >
          <div style={{ overflowX: 'auto', width: '100%', WebkitOverflowScrolling: 'touch' }}>
            <table style={{ width: '100%', minWidth: '1150px', borderCollapse: 'collapse', fontSize: '0.82rem', textAlign: 'right' }}>
              <thead>
                <tr style={{ background: '#f1f5f9', color: '#475569', borderBottom: '1px solid #e2e8f0' }}>
                  <th style={{ textAlign: 'left', padding: '14px 14px', fontWeight: 700, whiteSpace: 'nowrap', width: '220px', minWidth: '180px' }}>INDEX NAME</th>
                  <th style={{ textAlign: 'left', padding: '14px 8px', fontWeight: 700, whiteSpace: 'nowrap', minWidth: '85px' }}>CATEGORY</th>
                  <th style={{ padding: '14px 8px', fontWeight: 700, whiteSpace: 'nowrap', minWidth: '85px' }}>LAST PRICE</th>
                  <th style={{ padding: '14px 8px', fontWeight: 700, whiteSpace: 'nowrap', minWidth: '80px' }}>CHANGE (PTS)</th>
                  <th style={{ padding: '14px 8px', fontWeight: 700, whiteSpace: 'nowrap', minWidth: '80px' }}>% CHANGE</th>
                  <th style={{ padding: '14px 8px', fontWeight: 700, whiteSpace: 'nowrap', minWidth: '105px' }}>DAY RANGE (H / L)</th>
                  <th style={{ padding: '14px 8px', fontWeight: 700, whiteSpace: 'nowrap', minWidth: '105px' }}>52W HIGH / LOW</th>
                  <th style={{ padding: '14px 6px', fontWeight: 700, whiteSpace: 'nowrap', minWidth: '55px' }}>P/E</th>
                  <th style={{ padding: '14px 6px', fontWeight: 700, whiteSpace: 'nowrap', minWidth: '55px' }}>P/B</th>
                  <th style={{ padding: '14px 6px', fontWeight: 700, whiteSpace: 'nowrap', minWidth: '70px' }}>DIV YIELD</th>
                  <th style={{ padding: '14px 6px', fontWeight: 700, whiteSpace: 'nowrap', minWidth: '60px' }}>A / D</th>
                  <th style={{ padding: '14px 6px', fontWeight: 700, whiteSpace: 'nowrap', minWidth: '65px' }}>30D %</th>
                  <th style={{ padding: '14px 18px 14px 6px', fontWeight: 700, whiteSpace: 'nowrap', minWidth: '75px', textAlign: 'right' }}>365D %</th>
                </tr>
              </thead>
              <tbody>
                {filteredIndices.map((idx, index) => {
                  const isPositive = idx.variation >= 0;
                  return (
                    <tr
                      key={idx.index}
                      onClick={() => setSelectedConstituentIndex(idx.index)}
                      style={{
                        borderBottom: '1px solid #e2e8f0',
                        background: index % 2 === 0 ? '#ffffff' : '#f8fafc',
                        transition: 'background 0.15s ease',
                        cursor: 'pointer',
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.backgroundColor = '#eff6ff';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.backgroundColor = index % 2 === 0 ? '#ffffff' : '#f8fafc';
                      }}
                      title={`Click on ${idx.index} to view all constituent stocks`}
                    >
                      <td style={{ textAlign: 'left', padding: '12px 14px', whiteSpace: 'nowrap', maxWidth: '240px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                          <div style={{ minWidth: 0, overflow: 'hidden' }}>
                            <div style={{ fontWeight: 700, color: '#0f172a', fontSize: '0.86rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {idx.index}
                            </div>
                            <div style={{ fontSize: '0.7rem', color: '#64748b', marginTop: '2px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {idx.index_symbol}
                            </div>
                          </div>
                          <span
                            style={{
                              flexShrink: 0,
                              fontSize: '0.62rem',
                              fontWeight: 700,
                              padding: '2px 6px',
                              borderRadius: '4px',
                              background: '#eff6ff',
                              color: '#2563eb',
                              border: '1px solid #bfdbfe',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '2px',
                            }}
                          >
                            <span>Stocks</span>
                            <ChevronRight size={10} />
                          </span>
                        </div>
                      </td>

                      <td style={{ textAlign: 'left', padding: '12px 8px', whiteSpace: 'nowrap' }}>
                        <span
                          style={{
                            fontSize: '0.66rem',
                            fontWeight: 700,
                            padding: '2px 7px',
                            borderRadius: '5px',
                            background: '#eff6ff',
                            color: '#2563eb',
                            border: '1px solid #bfdbfe',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {idx.category_group || idx.category}
                        </span>
                      </td>

                      <td style={{ padding: '12px 8px', fontWeight: 800, color: '#0f172a', fontSize: '0.9rem', whiteSpace: 'nowrap' }}>
                        ₹{idx.last_price.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>

                      <td style={{ padding: '12px 8px', fontWeight: 700, color: isPositive ? '#059669' : '#dc2626', whiteSpace: 'nowrap' }}>
                        {isPositive ? '+' : ''}{idx.variation.toFixed(2)}
                      </td>

                      <td style={{ padding: '12px 8px', whiteSpace: 'nowrap' }}>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '2px',
                            fontWeight: 800,
                            padding: '3px 7px',
                            borderRadius: '5px',
                            background: isPositive ? '#ecfdf5' : '#fef2f2',
                            color: isPositive ? '#059669' : '#dc2626',
                            border: isPositive ? '1px solid #a7f3d0' : '1px solid #fecaca',
                            fontSize: '0.8rem',
                          }}
                        >
                          {isPositive ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}
                          {isPositive ? '+' : ''}{idx.percent_change.toFixed(2)}%
                        </span>
                      </td>

                      <td style={{ padding: '12px 8px', color: '#475569', fontSize: '0.78rem', whiteSpace: 'nowrap' }}>
                        {idx.high.toLocaleString('en-IN', { maximumFractionDigits: 1 })} / {idx.low.toLocaleString('en-IN', { maximumFractionDigits: 1 })}
                      </td>

                      <td style={{ padding: '12px 8px', color: '#475569', fontSize: '0.78rem', whiteSpace: 'nowrap' }}>
                        {idx.year_high.toLocaleString('en-IN', { maximumFractionDigits: 1 })} / {idx.year_low.toLocaleString('en-IN', { maximumFractionDigits: 1 })}
                      </td>

                      <td style={{ padding: '12px 6px', fontWeight: 600, color: '#0284c7', whiteSpace: 'nowrap' }}>
                        {idx.pe}
                      </td>

                      <td style={{ padding: '12px 6px', color: '#475569', whiteSpace: 'nowrap' }}>
                        {idx.pb}
                      </td>

                      <td style={{ padding: '12px 6px', color: '#475569', whiteSpace: 'nowrap' }}>
                        {idx.dy !== '-' ? `${idx.dy}%` : '-'}
                      </td>

                      <td style={{ padding: '12px 6px', fontSize: '0.76rem', whiteSpace: 'nowrap' }}>
                        {idx.advances !== '0' || idx.declines !== '0' ? (
                          <span>
                            <span style={{ color: '#059669', fontWeight: 700 }}>{idx.advances}</span>
                            <span style={{ color: '#94a3b8' }}>/</span>
                            <span style={{ color: '#dc2626', fontWeight: 700 }}>{idx.declines}</span>
                          </span>
                        ) : (
                          <span style={{ color: '#94a3b8' }}>-</span>
                        )}
                      </td>

                      <td style={{ padding: '12px 6px', fontWeight: 600, color: idx.per_change_30d >= 0 ? '#059669' : '#dc2626', whiteSpace: 'nowrap' }}>
                        {idx.per_change_30d !== 0 ? `${idx.per_change_30d >= 0 ? '+' : ''}${idx.per_change_30d.toFixed(1)}%` : '-'}
                      </td>

                      <td style={{ padding: '12px 18px 12px 6px', fontWeight: 600, color: idx.per_change_365d >= 0 ? '#059669' : '#dc2626', whiteSpace: 'nowrap', textAlign: 'right' }}>
                        {idx.per_change_365d !== 0 ? `${idx.per_change_365d >= 0 ? '+' : ''}${idx.per_change_365d.toFixed(1)}%` : '-'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      {/* Index Constituents Modal */}
      <IndexConstituentsModal
        indexName={selectedConstituentIndex}
        isOpen={!!selectedConstituentIndex}
        onClose={() => setSelectedConstituentIndex(null)}
      />

      {/* Navigation Hub Drawer */}
      <NavigationDrawer isOpen={navDrawerOpen} onClose={() => setNavDrawerOpen(false)} />

      {/* Page Footer */}
      <footer
        style={{
          borderTop: '1px solid #e2e8f0',
          background: '#ffffff',
          padding: '20px 24px',
          fontSize: '0.78rem',
          color: '#64748b',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <ShieldCheck size={16} color="#16a34a" />
          <span>Official Real-Time Market Feed sourced directly from NSE India & NSE IX GIFT City</span>
        </div>
        <div>
          Last Updated: <strong style={{ color: '#0f172a' }}>{timestamp || 'Live'}</strong>
        </div>
      </footer>
    </div>
  );
}
