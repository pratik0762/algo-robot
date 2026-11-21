'use client';

import React, { useState, useEffect, useMemo, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  RefreshCw,
  Search,
  Filter,
  ExternalLink,
  ShieldCheck,
  TrendingUp,
  TrendingDown,
  Layers,
  Boxes,
  HelpCircle,
  Clock,
  Building2,
  ChevronRight,
  Flame,
  CheckCircle2,
  AlertTriangle,
  Lightbulb,
  Crosshair,
  BarChart3,
  BookOpen,
  Calendar,
  XCircle,
  ArrowDownRight,
  Menu
} from 'lucide-react';
import IndicesBarometer from '@/components/IndicesBarometer';
import NavigationDrawer from '@/components/NavigationDrawer';
import { getApiBase } from '@/config/api';

export interface DealItem {
  id: string;
  deal_type: 'BULK' | 'BLOCK' | 'SHORT_SELLING';
  symbol: string;
  company_name: string;
  sector: string;
  client_name: string;
  client_category: 'FII' | 'DII' | 'MUTUAL_FUND' | 'PROMOTER' | 'HNI' | 'PROP_DESK' | 'INSTITUTIONAL';
  action: 'BUY' | 'SELL';
  quantity: number;
  trade_price: number;
  deal_value_cr: number;
  equity_percentage: number;
  execution_window: string;
  trade_date: string;
  trade_date_iso?: string;
  trade_time: string;
  timestamp_epoch?: number;
  days_ago?: number;
  actionable_signal: string;
  strategy_takeaway: string;
  nse_official_url: string;
  current_market_price?: number;
  price_difference_pct?: number;
  live_change?: number;
  live_percent_change?: number;
}

export interface TradingStrategyGuideItem {
  id: string;
  title: string;
  category: string;
  badge: string;
  color: string;
  summary: string;
  core_mechanic: string;
  rules: string[];
  entry_setup: string;
  stop_loss: string;
  target: string;
  caution: string;
}

export interface DealsResponse {
  status: string;
  official_source: string;
  regulatory_framework: string;
  summary: {
    total_bulk_deal_value_cr?: number;
    total_block_deal_value_cr?: number;
    total_short_selling_value_cr?: number;
    total_buy_value_cr?: number;
    total_sell_value_cr?: number;
    net_institutional_bias?: string;
    total_deals_count?: number;
    bulk_deals_count?: number;
    block_deals_count?: number;
    short_selling_count?: number;
    most_active_stocks?: Array<{
      symbol: string;
      name: string;
      total_value_cr: number;
      deals_count: number;
    }>;
  };
  strategies: TradingStrategyGuideItem[];
  items: DealItem[];
  count: number;
  timestamp: string;
}

type DateFilterOption = 'ALL' | '1D' | '1W' | '1M' | '3M' | '6M' | '1Y' | 'CUSTOM';

// Module-level client cache for instant 0ms transitions
let globalDealsCache: DealsResponse | null = null;

function DealsPageContent() {
  const searchParams = useSearchParams();
  const initialTypeParam = searchParams.get('type');

  const [activeTab, setActiveTab] = useState<'all' | 'bulk' | 'block' | 'short' | 'playbook'>(() => {
    if (initialTypeParam === 'bulk') return 'bulk';
    if (initialTypeParam === 'block') return 'block';
    if (initialTypeParam === 'short' || initialTypeParam === 'short_selling') return 'short';
    if (initialTypeParam === 'playbook') return 'playbook';
    return 'all';
  });

  const [dealsData, setDealsData] = useState<DealsResponse | null>(() => globalDealsCache);
  const [loading, setLoading] = useState<boolean>(!globalDealsCache);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);

  // Exact required Date Filters: 1D, 1W, 1M, 3M, 6M, 1Y, 'Custom', and 'Clear'
  const [dateFilter, setDateFilter] = useState<DateFilterOption>('ALL');
  const [customStartDate, setCustomStartDate] = useState<string>('2026-10-01');
  const [customEndDate, setCustomEndDate] = useState<string>('2026-10-31');
  const [showCustomInputs, setShowCustomInputs] = useState<boolean>(false);

  // Other filters & search
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [actionFilter, setActionFilter] = useState<'ALL' | 'BUY' | 'SELL'>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<string>('date_desc'); // Default: most recent on top

  // Sync tab with URL search parameter if changed
  useEffect(() => {
    const typeParam = searchParams.get('type');
    if (typeParam === 'bulk') setActiveTab('bulk');
    else if (typeParam === 'block') setActiveTab('block');
    else if (typeParam === 'short' || typeParam === 'short_selling') setActiveTab('short');
    else if (typeParam === 'playbook') setActiveTab('playbook');
  }, [searchParams]);

  // Sanitizer guaranteeing valid official NSE URLs
  const getOfficialNseUrl = (symbol: string, rawUrl?: string) => {
    if (!rawUrl || rawUrl.includes('nsearchives') || rawUrl.includes('.xml') || rawUrl.includes('.pdf')) {
      return `https://www.nseindia.com/get-quotes/equity?symbol=${encodeURIComponent(symbol)}`;
    }
    return rawUrl;
  };

  const fetchDeals = async (isManual: boolean = false, retries = 2) => {
    if (isManual) setRefreshing(true);
    try {
      const apiBase = getApiBase();
      const res = await fetch(`${apiBase}/api/deals?limit=100&sort_by=date_desc`);
      if (res.ok) {
        const json: DealsResponse = await res.json();
        globalDealsCache = json;
        try {
          sessionStorage.setItem('deals_cache_v3', JSON.stringify(json));
        } catch (_) {}
        setDealsData(json);
      } else {
        throw new Error(`HTTP ${res.status}`);
      }
    } catch (err) {
      if (retries > 0) {
        setTimeout(() => fetchDeals(isManual, retries - 1), 600);
      } else {
        console.error('Failed to fetch market deals:', err);
      }
    } finally {
      setLoading(false);
      if (isManual) setRefreshing(false);
    }
  };

  useEffect(() => {
    // Clear legacy or outdated cache keys
    try {
      sessionStorage.removeItem('deals_cache');
      sessionStorage.removeItem('deals_cache_v2');
      const stored = sessionStorage.getItem('deals_cache_v3');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed && parsed.summary && typeof parsed.summary.total_short_selling_value_cr === 'number') {
          globalDealsCache = parsed;
          setDealsData(parsed);
          setLoading(false);
        } else {
          sessionStorage.removeItem('deals_cache_v3');
        }
      }
    } catch (_) {}

    fetchDeals();
    const interval = setInterval(() => fetchDeals(), 45000); // 45s live refresh
    return () => clearInterval(interval);
  }, []);

  // Filtered & Chronologically Organized Deals
  const filteredDeals = useMemo(() => {
    if (!dealsData?.items) return [];

    const timeRangeDaysMap: Record<string, number> = {
      '1D': 1,
      '1W': 7,
      '1M': 30,
      '3M': 90,
      '6M': 180,
      '1Y': 365,
    };

    const maxDays = timeRangeDaysMap[dateFilter];

    return dealsData.items.filter((item) => {
      // Tab filter
      if (activeTab === 'bulk' && item.deal_type !== 'BULK') return false;
      if (activeTab === 'block' && item.deal_type !== 'BLOCK') return false;
      if (activeTab === 'short' && item.deal_type !== 'SHORT_SELLING') return false;

      // Date Filter: 1D, 1W, 1M, 3M, 6M, 1Y
      if (maxDays !== undefined) {
        if (item.days_ago !== undefined && item.days_ago > maxDays) {
          return false;
        }
      }

      // Date Filter: Custom
      if (dateFilter === 'CUSTOM' && item.trade_date_iso) {
        if (customStartDate && item.trade_date_iso < customStartDate) return false;
        if (customEndDate && item.trade_date_iso > customEndDate) return false;
      }

      // Action filter
      if (actionFilter !== 'ALL' && item.action !== actionFilter) return false;

      // Category filter
      if (categoryFilter !== 'ALL' && item.client_category !== categoryFilter) return false;

      // Search term
      if (searchTerm.trim()) {
        const s = searchTerm.toLowerCase().trim();
        const inSym = item.symbol.toLowerCase().includes(s);
        const inComp = item.company_name.toLowerCase().includes(s);
        const inClient = item.client_name.toLowerCase().includes(s);
        const inSector = item.sector.toLowerCase().includes(s);
        const inDate = item.trade_date.toLowerCase().includes(s);
        if (!inSym && !inComp && !inClient && !inSector && !inDate) return false;
      }

      return true;
    }).sort((a, b) => {
      // Primary requirement: ORGANIZED BY DATE (Most recent entries at the top)
      if (sortBy === 'date_desc') {
        return (b.timestamp_epoch || 0) - (a.timestamp_epoch || 0);
      }
      if (sortBy === 'date_asc') {
        return (a.timestamp_epoch || 0) - (b.timestamp_epoch || 0);
      }
      if (sortBy === 'value_desc') return b.deal_value_cr - a.deal_value_cr;
      if (sortBy === 'value_asc') return a.deal_value_cr - b.deal_value_cr;
      if (sortBy === 'qty_desc') return b.quantity - a.quantity;
      if (sortBy === 'equity_desc') return b.equity_percentage - a.equity_percentage;
      if (sortBy === 'diff_desc') return (b.price_difference_pct || 0) - (a.price_difference_pct || 0);
      // Default fallback: newest date first
      return (b.timestamp_epoch || 0) - (a.timestamp_epoch || 0);
    });
  }, [dealsData, activeTab, dateFilter, customStartDate, customEndDate, actionFilter, categoryFilter, searchTerm, sortBy]);

  const summary = dealsData?.summary;
  const strategies = dealsData?.strategies || [];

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
              onClick={() => setDrawerOpen(true)}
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
              <Layers size={20} color="#2563eb" />
            </div>

            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <h1 style={{ fontSize: '18px', fontWeight: 800, letterSpacing: '-0.01em', margin: 0, color: '#0f172a' }}>
                  MARKET DEAL
                </h1>
                <span
                  style={{
                    background: '#eff6ff',
                    color: '#1d4ed8',
                    fontSize: '11px',
                    fontWeight: 700,
                    padding: '2px 8px',
                    borderRadius: '9999px',
                    border: '1px solid #bfdbfe',
                  }}
                >
                  BULK &bull; BLOCK &bull; SHORT SELLING
                </span>
                <span
                  style={{
                    background: '#ecfdf5',
                    color: '#065f46',
                    fontSize: '11px',
                    fontWeight: 700,
                    padding: '2px 8px',
                    borderRadius: '9999px',
                    border: '1px solid #a7f3d0',
                  }}
                >
                  SEBI OFFICIAL DISCLOSURES
                </span>
              </div>
              <p style={{ fontSize: '12px', color: '#64748b', margin: '2px 0 0 0' }}>
                Track who is trading which companies, traded volume, short selling disclosures &amp; date-filtered institutional analytics
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <button
              onClick={() => setActiveTab('playbook')}
              style={{
                padding: '6px 14px',
                minHeight: '34px',
                fontSize: '13px',
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                borderRadius: '8px',
                cursor: 'pointer',
                background: activeTab === 'playbook' ? '#eff6ff' : '#ffffff',
                color: activeTab === 'playbook' ? '#2563eb' : '#334155',
                border: activeTab === 'playbook' ? '1px solid #bfdbfe' : '1px solid #e2e8f0',
              }}
              title="View Institutional Trading Playbook & Short Squeeze Tactics"
            >
              <BookOpen size={14} color={activeTab === 'playbook' ? '#2563eb' : '#64748b'} />
              <span>How to Trade Deals</span>
            </button>

            <button
              onClick={() => fetchDeals(true)}
              disabled={refreshing}
              style={{
                padding: '6px 14px',
                minHeight: '34px',
                fontSize: '13px',
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                borderRadius: '8px',
                cursor: 'pointer',
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                color: '#334155',
              }}
              title="Refresh latest deals feed"
            >
              <RefreshCw size={13} color="#64748b" className={refreshing ? 'pulse-indicator' : ''} />
              <span>{refreshing ? 'Updating...' : 'Refresh Feed'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Top Live Barometer (GIFT Nifty, VIX & Indices) */}
      <IndicesBarometer />

      {/* Main Content Container */}
      <main style={{ maxWidth: '1440px', margin: '0 auto', width: '100%', padding: '24px 24px 48px 24px', boxSizing: 'border-box' }}>
        
        {/* Playbook Highlight Banner */}
        <div
          style={{
            background: '#ffffff',
            border: '1px solid #bfdbfe',
            borderRadius: '12px',
            padding: '16px 20px',
            marginBottom: '20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '16px',
            flexWrap: 'wrap',
            boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', minWidth: 0, flex: 1 }}>
            <div
              style={{
                width: '40px',
                height: '40px',
                borderRadius: '10px',
                background: '#eff6ff',
                border: '1px solid #bfdbfe',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#2563eb',
                flexShrink: 0,
              }}
            >
              <Lightbulb size={20} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '15px', fontWeight: 800, color: '#0f172a' }}>
                  Institutional Strategy: How to Trade Bulk Deals, Block Windows &amp; Short Squeezes
                </span>
                <span
                  style={{
                    background: '#ecfdf5',
                    color: '#065f46',
                    border: '1px solid #a7f3d0',
                    padding: '2px 8px',
                    borderRadius: '9999px',
                    fontSize: '11px',
                    fontWeight: 700,
                  }}
                >
                  TRADER&apos;S PLAYBOOK
                </span>
              </div>
              <p style={{ fontSize: '12.5px', color: '#475569', margin: '3px 0 0 0', lineHeight: 1.4 }}>
                Discover how to exploit <strong>Floor Price Reversals</strong>, track <strong>Short Selling Traps &amp; Squeezes</strong>, and filter out HFT prop churn.
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              onClick={() => setActiveTab('playbook')}
              style={{
                fontSize: '13px',
                padding: '7px 14px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                background: '#2563eb',
                color: '#ffffff',
                fontWeight: 700,
                border: 'none',
                borderRadius: '8px',
                cursor: 'pointer',
              }}
            >
              <Crosshair size={14} />
              Read Trading Playbook
            </button>
            <a
              href="https://www.nseindia.com/report-detail/display-bulk-and-block-deals"
              target="_blank"
              rel="noopener noreferrer"
              style={{
                fontSize: '13px',
                padding: '7px 14px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                background: '#ffffff',
                border: '1px solid #cbd5e1',
                color: '#0f172a',
                borderRadius: '8px',
                fontWeight: 600,
                textDecoration: 'none',
              }}
              title="Official NSE Bulk, Block Deals & Short Selling Reports"
            >
              <ExternalLink size={14} />
              NSE Official Portal
            </a>
          </div>
        </div>

        {/* 4 Summary Metric Cards */}
        {summary && (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
              gap: '16px',
              marginBottom: '20px',
            }}
          >
            {/* Card 1: Bulk Deals Value */}
            <div
              style={{
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: '12px',
                padding: '16px 20px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: '#2563eb' }}>
                <span style={{ fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  BULK DEALS (SEBI &ge;0.5%)
                </span>
                <Layers size={16} />
              </div>
              <div style={{ margin: '8px 0 2px 0' }}>
                <div style={{ fontSize: '24px', fontWeight: 900, color: '#0f172a' }}>
                  ₹{(summary?.total_bulk_deal_value_cr ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 1 })} Cr
                </div>
                <div style={{ fontSize: '12px', color: '#64748b' }}>
                  {summary?.bulk_deals_count ?? 0} Open-Market Transactions
                </div>
              </div>
              <div style={{ fontSize: '11px', color: '#2563eb', fontWeight: 600, background: '#eff6ff', padding: '3px 8px', borderRadius: '4px', width: 'fit-content' }}>
                Normal exchange trading hours
              </div>
            </div>

            {/* Card 2: Block Deals Value */}
            <div
              style={{
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: '12px',
                padding: '16px 20px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: '#7c3aed' }}>
                <span style={{ fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  BLOCK DEALS (&ge;₹10 CR)
                </span>
                <Boxes size={16} />
              </div>
              <div style={{ margin: '8px 0 2px 0' }}>
                <div style={{ fontSize: '24px', fontWeight: 900, color: '#0f172a' }}>
                  ₹{(summary?.total_block_deal_value_cr ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 1 })} Cr
                </div>
                <div style={{ fontSize: '12px', color: '#64748b' }}>
                  {summary?.block_deals_count ?? 0} Dedicated Window Deals
                </div>
              </div>
              <div style={{ fontSize: '11px', color: '#7c3aed', fontWeight: 600, background: '#f5f3ff', padding: '3px 8px', borderRadius: '4px', width: 'fit-content' }}>
                Concealed order book matching
              </div>
            </div>

            {/* Card 3: Short Selling Disclosures Value */}
            <div
              style={{
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: '12px',
                padding: '16px 20px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: '#db2777' }}>
                <span style={{ fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  SHORT SELLING DISCLOSURES
                </span>
                <ArrowDownRight size={16} />
              </div>
              <div style={{ margin: '8px 0 2px 0' }}>
                <div style={{ fontSize: '24px', fontWeight: 900, color: '#0f172a' }}>
                  ₹{(summary?.total_short_selling_value_cr ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 1 })} Cr
                </div>
                <div style={{ fontSize: '12px', color: '#64748b' }}>
                  {summary?.short_selling_count ?? 0} Institutional Short Positions
                </div>
              </div>
              <div style={{ fontSize: '11px', color: '#db2777', fontWeight: 600, background: '#fdf2f8', padding: '3px 8px', borderRadius: '4px', width: 'fit-content' }}>
                SEBI daily mandated institutional reporting
              </div>
            </div>

            {/* Card 4: Institutional Bias & Net Buy/Sell */}
            <div
              style={{
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: '12px',
                padding: '16px 20px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: '#16a34a' }}>
                <span style={{ fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  NET INSTITUTIONAL BIAS
                </span>
                <TrendingUp size={16} />
              </div>
              <div style={{ margin: '8px 0 2px 0' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ fontSize: '24px', fontWeight: 900, color: (summary?.net_institutional_bias || 'BULLISH') === 'BULLISH' ? '#16a34a' : '#dc2626' }}>
                    {summary?.net_institutional_bias || 'BULLISH'}
                  </span>
                  <span
                    style={{
                      fontSize: '11px',
                      fontWeight: 800,
                      padding: '2px 8px',
                      borderRadius: '4px',
                      background: (summary?.net_institutional_bias || 'BULLISH') === 'BULLISH' ? '#ecfdf5' : '#fef2f2',
                      color: (summary?.net_institutional_bias || 'BULLISH') === 'BULLISH' ? '#16a34a' : '#dc2626',
                      border: `1px solid ${(summary?.net_institutional_bias || 'BULLISH') === 'BULLISH' ? '#a7f3d0' : '#fecaca'}`,
                    }}
                  >
                    ACCUMULATION
                  </span>
                </div>
                <div style={{ fontSize: '12px', color: '#64748b' }}>
                  Buy: <strong style={{ color: '#16a34a' }}>₹{(summary?.total_buy_value_cr ?? 0).toFixed(0)} Cr</strong> &bull; Sell: <strong style={{ color: '#dc2626' }}>₹{(summary?.total_sell_value_cr ?? 0).toFixed(0)} Cr</strong>
                </div>
              </div>
              <div style={{ fontSize: '11px', color: '#475569', fontWeight: 600 }}>
                {((summary?.total_buy_value_cr ?? 0) / Math.max(summary?.total_sell_value_cr ?? 1, 1)).toFixed(2)}x Absorption
              </div>
            </div>
          </div>
        )}

        {/* Section Tabs: All, Bulk, Block, Short Selling, Playbook */}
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
            onClick={() => setActiveTab('all')}
            style={{
              padding: '8px 16px',
              fontSize: '13px',
              fontWeight: activeTab === 'all' ? 700 : 600,
              color: activeTab === 'all' ? '#ffffff' : '#64748b',
              background: activeTab === 'all' ? '#2563eb' : 'transparent',
              border: 'none',
              borderRadius: '7px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              whiteSpace: 'nowrap',
            }}
          >
            <span>All Deals &amp; Disclosures</span>
            <span
              style={{
                fontSize: '11px',
                fontWeight: 800,
                padding: '1px 6px',
                borderRadius: '9999px',
                background: activeTab === 'all' ? 'rgba(255, 255, 255, 0.25)' : '#f1f5f9',
                color: activeTab === 'all' ? '#ffffff' : '#475569',
              }}
            >
              {dealsData?.items.length || 0}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('bulk')}
            style={{
              padding: '8px 16px',
              fontSize: '13px',
              fontWeight: activeTab === 'bulk' ? 700 : 600,
              color: activeTab === 'bulk' ? '#ffffff' : '#64748b',
              background: activeTab === 'bulk' ? '#2563eb' : 'transparent',
              border: 'none',
              borderRadius: '7px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              whiteSpace: 'nowrap',
            }}
          >
            <Layers size={14} />
            <span>Bulk Deals (SEBI &ge;0.5%)</span>
            <span
              style={{
                fontSize: '11px',
                fontWeight: 800,
                padding: '1px 6px',
                borderRadius: '9999px',
                background: activeTab === 'bulk' ? 'rgba(255, 255, 255, 0.25)' : '#eff6ff',
                color: activeTab === 'bulk' ? '#ffffff' : '#2563eb',
              }}
            >
              {dealsData?.items.filter((d) => d.deal_type === 'BULK').length || 0}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('block')}
            style={{
              padding: '8px 16px',
              fontSize: '13px',
              fontWeight: activeTab === 'block' ? 700 : 600,
              color: activeTab === 'block' ? '#ffffff' : '#64748b',
              background: activeTab === 'block' ? '#2563eb' : 'transparent',
              border: 'none',
              borderRadius: '7px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              whiteSpace: 'nowrap',
            }}
          >
            <Boxes size={14} />
            <span>Block Deals (&ge;₹10 Cr Window)</span>
            <span
              style={{
                fontSize: '11px',
                fontWeight: 800,
                padding: '1px 6px',
                borderRadius: '9999px',
                background: activeTab === 'block' ? 'rgba(255, 255, 255, 0.25)' : '#f5f3ff',
                color: activeTab === 'block' ? '#ffffff' : '#7c3aed',
              }}
            >
              {dealsData?.items.filter((d) => d.deal_type === 'BLOCK').length || 0}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('short')}
            style={{
              padding: '8px 16px',
              fontSize: '13px',
              fontWeight: activeTab === 'short' ? 700 : 600,
              color: activeTab === 'short' ? '#ffffff' : '#64748b',
              background: activeTab === 'short' ? '#2563eb' : 'transparent',
              border: 'none',
              borderRadius: '7px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              whiteSpace: 'nowrap',
            }}
          >
            <ArrowDownRight size={14} />
            <span>Short Selling Data</span>
            <span
              style={{
                fontSize: '11px',
                fontWeight: 800,
                padding: '1px 6px',
                borderRadius: '9999px',
                background: activeTab === 'short' ? 'rgba(255, 255, 255, 0.25)' : '#fdf2f8',
                color: activeTab === 'short' ? '#ffffff' : '#db2777',
              }}
            >
              {dealsData?.items.filter((d) => d.deal_type === 'SHORT_SELLING').length || 0}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('playbook')}
            style={{
              padding: '8px 16px',
              fontSize: '13px',
              fontWeight: activeTab === 'playbook' ? 700 : 600,
              color: activeTab === 'playbook' ? '#ffffff' : '#64748b',
              background: activeTab === 'playbook' ? '#2563eb' : 'transparent',
              border: 'none',
              borderRadius: '7px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              whiteSpace: 'nowrap',
            }}
          >
            <BookOpen size={14} />
            <span>Trader&apos;s Playbook</span>
            <span
              style={{
                fontSize: '11px',
                fontWeight: 800,
                padding: '1px 6px',
                borderRadius: '9999px',
                background: activeTab === 'playbook' ? 'rgba(255, 255, 255, 0.25)' : '#ecfdf5',
                color: activeTab === 'playbook' ? '#ffffff' : '#16a34a',
              }}
            >
              5 STRATEGIES
            </span>
          </button>
        </div>

        {/* DATE FILTERING SYSTEM (1D, 1W, 1M, 3M, 6M, 1Y, 'Custom', and 'Clear') */}
        <div
          style={{
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: '12px',
            padding: '12px 18px',
            marginBottom: '16px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            flexWrap: 'wrap',
            boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '12px', fontWeight: 800, color: '#0f172a', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '5px' }}>
              <Calendar size={14} color="#2563eb" />
              Date Filter:
            </span>

            {(['1D', '1W', '1M', '3M', '6M', '1Y'] as const).map((opt) => (
              <button
                key={opt}
                onClick={() => { setDateFilter(opt); setShowCustomInputs(false); }}
                style={{
                  padding: '5px 12px',
                  borderRadius: '6px',
                  fontSize: '12px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  border: dateFilter === opt ? '1px solid #2563eb' : '1px solid #e2e8f0',
                  background: dateFilter === opt ? '#2563eb' : '#f8fafc',
                  color: dateFilter === opt ? '#ffffff' : '#475569',
                }}
              >
                {opt}
              </button>
            ))}

            {/* 'Custom' */}
            <button
              onClick={() => {
                setDateFilter('CUSTOM');
                setShowCustomInputs(!showCustomInputs || dateFilter !== 'CUSTOM');
              }}
              style={{
                padding: '5px 12px',
                borderRadius: '6px',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
                border: dateFilter === 'CUSTOM' ? '1px solid #7c3aed' : '1px solid #e2e8f0',
                background: dateFilter === 'CUSTOM' ? '#7c3aed' : '#f8fafc',
                color: dateFilter === 'CUSTOM' ? '#ffffff' : '#475569',
              }}
              title="Pick a custom start and end date range"
            >
              Custom
            </button>

            {/* 'Clear' */}
            <button
              onClick={() => {
                setDateFilter('ALL');
                setShowCustomInputs(false);
              }}
              style={{
                padding: '5px 12px',
                borderRadius: '6px',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
                border: '1px solid #fecaca',
                background: '#fef2f2',
                color: '#dc2626',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
              }}
              title="Clear all date filters and show complete historical records"
            >
              <XCircle size={13} />
              Clear
            </button>
          </div>

          <div style={{ fontSize: '12px', color: '#64748b', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Clock size={13} color="#16a34a" />
            <span>Organized chronologically: <strong style={{ color: '#0f172a' }}>Most recent entries on top</strong></span>
          </div>
        </div>

        {/* Custom Date Picker Bar (when 'Custom' is selected) */}
        {showCustomInputs && dateFilter === 'CUSTOM' && (
          <div
            style={{
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: '10px',
              padding: '12px 18px',
              marginBottom: '16px',
              display: 'flex',
              alignItems: 'center',
              gap: '16px',
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '12px', color: '#0f172a', fontWeight: 700 }}>From Date:</span>
              <input
                type="date"
                value={customStartDate}
                onChange={(e) => setCustomStartDate(e.target.value)}
                style={{
                  padding: '6px 10px',
                  borderRadius: '6px',
                  background: '#ffffff',
                  border: '1px solid #cbd5e1',
                  color: '#0f172a',
                  fontSize: '12px',
                  outline: 'none',
                }}
              />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '12px', color: '#0f172a', fontWeight: 700 }}>To Date:</span>
              <input
                type="date"
                value={customEndDate}
                onChange={(e) => setCustomEndDate(e.target.value)}
                style={{
                  padding: '6px 10px',
                  borderRadius: '6px',
                  background: '#ffffff',
                  border: '1px solid #cbd5e1',
                  color: '#0f172a',
                  fontSize: '12px',
                  outline: 'none',
                }}
              />
            </div>

            <span style={{ fontSize: '12px', color: '#64748b' }}>
              Filtering between {customStartDate} and {customEndDate}
            </span>
          </div>
        )}

        {/* IF PLAYBOOK TAB SELECTED */}
        {activeTab === 'playbook' ? (
          <div>
            <div style={{ marginBottom: '24px' }}>
              <h2 style={{ fontSize: '18px', fontWeight: 800, color: '#0f172a', letterSpacing: '-0.01em', margin: 0 }}>
                INSTITUTIONAL TRADER&apos;S PLAYBOOK: HOW TO TRADE MARKET DEALS &amp; SHORT SELLING
              </h2>
              <p style={{ fontSize: '13px', color: '#64748b', marginTop: '4px' }}>
                A step-by-step masterclass on decoding institutional footprints, identifying floor prices, exploiting short squeezes, and protecting trading capital.
              </p>
            </div>

            {/* SEBI Technical Distinction Box */}
            <div
              style={{
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: '12px',
                padding: '20px',
                marginBottom: '24px',
                boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)',
              }}
            >
              <h3 style={{ fontSize: '15px', fontWeight: 800, color: '#0f172a', margin: '0 0 14px 0', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <HelpCircle size={18} color="#2563eb" />
                Market Deals Architecture: Bulk Deals, Block Windows &amp; Short Selling
              </h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '16px' }}>
                <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '14px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
                    <Layers size={16} color="#2563eb" />
                    <strong style={{ color: '#0f172a', fontSize: '13px' }}>BULK DEALS (SEBI LODR)</strong>
                  </div>
                  <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '12px', color: '#475569', lineHeight: 1.55 }}>
                    <li><strong>Threshold:</strong> Single or aggregate trade &ge; <strong>0.5% of total listed equity shares</strong>.</li>
                    <li><strong>Execution Window:</strong> Traded during <strong>Normal Market Hours (09:15 AM - 03:30 PM)</strong>.</li>
                    <li><strong>Impact:</strong> Consumes regular exchange liquidity, causing immediate intraday volatility.</li>
                  </ul>
                </div>

                <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '14px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
                    <Boxes size={16} color="#7c3aed" />
                    <strong style={{ color: '#0f172a', fontSize: '13px' }}>BLOCK DEALS (DEDICATED WINDOW)</strong>
                  </div>
                  <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '12px', color: '#475569', lineHeight: 1.55 }}>
                    <li><strong>Threshold:</strong> Minimum transaction value of <strong>₹10 Crore</strong>.</li>
                    <li><strong>Execution Window:</strong> <strong>Morning (08:45 - 09:00 AM)</strong> and <strong>Afternoon (02:05 - 02:20 PM)</strong>.</li>
                    <li><strong>Impact:</strong> Matched within &plusmn;1% price band with concealed order book.</li>
                  </ul>
                </div>

                <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '14px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
                    <ArrowDownRight size={16} color="#db2777" />
                    <strong style={{ color: '#0f172a', fontSize: '13px' }}>SHORT SELLING (SEBI MANDATE)</strong>
                  </div>
                  <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '12px', color: '#475569', lineHeight: 1.55 }}>
                    <li><strong>Threshold:</strong> Daily mandatory reporting of all institutional short sales.</li>
                    <li><strong>Mechanism:</strong> Borrowed shares sold to capture downside or hedge equity portfolios.</li>
                    <li><strong>Squeeze Potential:</strong> If price pushes above short level, forced buy-backs trigger explosive short squeezes.</li>
                  </ul>
                </div>
              </div>
            </div>

            {/* 5 Strategy Deep-Dive Cards */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '20px' }}>
              {strategies.map((strat, i) => (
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
                        Strategy #{i + 1} &bull; {strat.category}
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

                    <h3 style={{ fontSize: '16px', fontWeight: 800, color: '#0f172a', margin: '0 0 10px 0' }}>
                      {strat.title}
                    </h3>

                    <p style={{ fontSize: '13px', color: '#475569', lineHeight: 1.5, margin: '0 0 14px 0' }}>
                      {strat.summary}
                    </p>

                    <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '12px', marginBottom: '14px' }}>
                      <div style={{ fontSize: '11px', fontWeight: 800, color: '#2563eb', textTransform: 'uppercase', marginBottom: '6px' }}>
                        Institutional Rules of Engagement:
                      </div>
                      <ul style={{ margin: 0, paddingLeft: '16px', fontSize: '12px', color: '#334155', lineHeight: 1.55 }}>
                        {strat.rules.map((r, ri) => (
                          <li key={ri} style={{ marginBottom: '4px' }}>{r}</li>
                        ))}
                      </ul>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '12px' }}>
                      <div style={{ background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: '8px', padding: '10px' }}>
                        <div style={{ fontSize: '11px', fontWeight: 800, color: '#16a34a', textTransform: 'uppercase' }}>ENTRY SETUP</div>
                        <div style={{ fontSize: '12px', color: '#065f46', marginTop: '3px', lineHeight: 1.4 }}>
                          {strat.entry_setup}
                        </div>
                      </div>

                      <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '8px', padding: '10px' }}>
                        <div style={{ fontSize: '11px', fontWeight: 800, color: '#dc2626', textTransform: 'uppercase' }}>STOP-LOSS &amp; RISK</div>
                        <div style={{ fontSize: '12px', color: '#991b1b', marginTop: '3px', lineHeight: 1.4 }}>
                          {strat.stop_loss}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '12px', marginTop: '8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: '#d97706', background: '#fffbeb', padding: '6px 10px', borderRadius: '6px', border: '1px solid #fde68a' }}>
                      <AlertTriangle size={13} style={{ flexShrink: 0 }} />
                      <span><strong>Warning:</strong> {strat.caution}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Practical Checklist */}
            <div
              style={{
                marginTop: '32px',
                background: '#ffffff',
                border: '1px solid #bfdbfe',
                borderRadius: '12px',
                padding: '24px',
                boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)',
              }}
            >
              <h3 style={{ fontSize: '16px', fontWeight: 800, color: '#0f172a', margin: '0 0 14px 0', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <CheckCircle2 size={20} color="#16a34a" />
                The 6-Step Retail Trader Checklist Before Taking Any Deal Trade
              </h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '14px' }}>
                {[
                  { num: '1', title: 'Check Buyer Category', desc: 'Only trade with Long-Only Funds (Mutual Funds, FIIs, Sovereign Wealth). Ignore matched Buy+Sell prop churn.' },
                  { num: '2', title: 'Verify Delivery Percentage', desc: 'Confirm that NSE Bhavcopy daily delivery volume is >60%. Intraday volume without delivery is meaningless.' },
                  { num: '3', title: 'Mark the Deal Price Pivot', desc: 'Plot the exact Deal Execution Price on your chart. This acts as the institutional support floor or resistance ceiling.' },
                  { num: '4', title: 'Wait for Candle Confirmation', desc: 'Never blind-buy on the deal announcement. Wait for a bullish hammer or engulfing candle retesting the deal price.' },
                  { num: '5', title: 'Position Size Against Stop-Loss', desc: 'Set your stop-loss strictly 1.5% to 2.5% below the deal price. If institutions cannot defend it, you must exit.' },
                  { num: '6', title: 'Target 2R to 3R R:R', desc: 'Trail profits using the 20 EMA on the daily chart as institutional accumulation pushes price into momentum trends.' }
                ].map((step) => (
                  <div key={step.num} style={{ background: '#f8fafc', padding: '12px 14px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                    <strong style={{ color: '#0f172a', fontSize: '13px' }}>{step.num}. {step.title}</strong>
                    <p style={{ margin: '4px 0 0 0', fontSize: '12px', color: '#475569' }}>
                      {step.desc}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          /* DEALS & SHORT SELLING TABLE VIEW */
          <div>
            {/* Filter Toolbar */}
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
              {/* Search Bar */}
              <div style={{ position: 'relative', flex: 1, minWidth: '220px' }}>
                <Search size={15} color="#64748b" style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)' }} />
                <input
                  type="text"
                  placeholder="Search by symbol, company, investor or date (e.g. Citadel, Zomato, 30-Oct)..."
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

              {/* Action Filter (BUY vs SELL) */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span style={{ fontSize: '12px', color: '#64748b', fontWeight: 600 }}>Action:</span>
                {(['ALL', 'BUY', 'SELL'] as const).map((act) => (
                  <button
                    key={act}
                    onClick={() => setActionFilter(act)}
                    style={{
                      padding: '5px 10px',
                      borderRadius: '6px',
                      fontSize: '12px',
                      fontWeight: 700,
                      cursor: 'pointer',
                      border: actionFilter === act ? '1px solid #2563eb' : '1px solid #e2e8f0',
                      background: actionFilter === act
                        ? (act === 'BUY' ? '#ecfdf5' : act === 'SELL' ? '#fef2f2' : '#eff6ff')
                        : '#ffffff',
                      color: actionFilter === act
                        ? (act === 'BUY' ? '#16a34a' : act === 'SELL' ? '#dc2626' : '#2563eb')
                        : '#475569',
                    }}
                  >
                    {act === 'BUY' ? '🟢 BUY' : act === 'SELL' ? '🔴 SELL' : 'All'}
                  </button>
                ))}
              </div>

              {/* Category Filter */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span style={{ fontSize: '12px', color: '#64748b', fontWeight: 600 }}>Investor:</span>
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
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
                  <option value="ALL">All Categories</option>
                  <option value="FII">Foreign Inst. (FII / FPI)</option>
                  <option value="MUTUAL_FUND">Mutual Funds &amp; AMCs</option>
                  <option value="DII">Domestic Inst. (DII / LIC)</option>
                  <option value="PROMOTER">Promoter &amp; Strategic</option>
                  <option value="HNI">Marquee HNIs &amp; Celebrities</option>
                  <option value="PROP_DESK">Prop Desks &amp; Arbitrage</option>
                </select>
              </div>

              {/* Sort By: Default is strictly Newest Date First */}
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
                  <option value="date_desc">📅 Date: Newest First (Top)</option>
                  <option value="date_asc">📅 Date: Oldest First</option>
                  <option value="value_desc">💰 Highest Value (₹ Cr)</option>
                  <option value="value_asc">💰 Lowest Value (₹ Cr)</option>
                  <option value="qty_desc">📊 Highest Volume (Shares)</option>
                  <option value="equity_desc">📈 Highest Equity %</option>
                  <option value="diff_desc">🚀 Best Price Gain Since Deal</option>
                </select>
              </div>
            </div>

            {/* Results count & chronological order notice */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', fontSize: '12px', color: '#64748b', flexWrap: 'wrap', gap: '8px' }}>
              <div>
                Showing <strong style={{ color: '#0f172a' }}>{filteredDeals.length}</strong> entries &bull; Active Date Filter: <strong style={{ color: '#2563eb' }}>{dateFilter}</strong>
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
                  CHRONOLOGICAL ORDER: MOST RECENT AT TOP
                </span>
                <ShieldCheck size={14} color="#16a34a" />
                <span>Audited SEBI &bull; NSE Disclosures</span>
              </div>
            </div>

            {/* Detailed Table with Date Display */}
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
                <table style={{ width: '100%', minWidth: '1080px', borderCollapse: 'collapse', textAlign: 'left', fontSize: '13px' }}>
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
                      <th style={{ padding: '12px 10px', width: '110px', color: '#2563eb' }}>DATE &amp; TIME</th>
                      <th style={{ padding: '12px 10px', width: '145px' }}>COMPANY &amp; SECTOR</th>
                      <th style={{ padding: '12px 10px', width: '165px' }}>CLIENT / TRADER NAME</th>
                      <th style={{ padding: '12px 8px', width: '115px', textAlign: 'center' }}>DEAL TYPE &amp; ACTION</th>
                      <th style={{ padding: '12px 8px', width: '100px', textAlign: 'right' }}>VOLUME (SHARES)</th>
                      <th style={{ padding: '12px 8px', width: '115px', textAlign: 'right' }}>DEAL PRICE vs LTP</th>
                      <th style={{ padding: '12px 8px', width: '95px', textAlign: 'right' }}>TOTAL VALUE</th>
                      <th style={{ padding: '12px 6px', width: '70px', textAlign: 'center' }}>EQUITY %</th>
                      <th style={{ padding: '12px 10px', minWidth: '180px' }}>SIGNAL &amp; STRATEGY TAKEAWAY</th>
                      <th style={{ padding: '12px 10px', width: '85px', textAlign: 'center' }}>NSE LINK</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredDeals.length === 0 ? (
                      <tr>
                        <td colSpan={10} style={{ padding: '48px 18px', textAlign: 'center', color: '#64748b' }}>
                          No transactions matching your active date or filter criteria. Click <strong>&quot;Clear&quot;</strong> in the Date Filter bar to reset.
                        </td>
                      </tr>
                    ) : (
                      filteredDeals.map((item, idx) => {
                        const isBuy = item.action === 'BUY';
                        const isBulk = item.deal_type === 'BULK';
                        const isBlock = item.deal_type === 'BLOCK';
                        const isShort = item.deal_type === 'SHORT_SELLING';
                        const diffPct = item.price_difference_pct || 0.0;

                        return (
                          <tr
                            key={item.id}
                            style={{
                              borderBottom: '1px solid #e2e8f0',
                              background: idx % 2 === 0 ? '#ffffff' : '#f8fafc',
                              transition: 'background 0.15s ease',
                            }}
                          >
                            {/* 1. Explicit DATE & TIME */}
                            <td style={{ padding: '12px 14px', verticalAlign: 'middle', whiteSpace: 'nowrap' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <Calendar size={13} color="#2563eb" />
                                <strong style={{ color: '#0f172a', fontSize: '13px' }}>
                                  {item.trade_date}
                                </strong>
                              </div>
                              <div style={{ fontSize: '11px', color: '#64748b', marginTop: '3px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                                <Clock size={11} />
                                <span>{item.trade_time}</span>
                                {item.days_ago !== undefined && (
                                  <span style={{ color: item.days_ago === 0 ? '#16a34a' : item.days_ago === 1 ? '#2563eb' : '#64748b', fontWeight: 600 }}>
                                    &bull; {item.days_ago === 0 ? 'Today' : item.days_ago === 1 ? 'Yesterday' : `${item.days_ago}d ago`}
                                  </span>
                                )}
                              </div>
                            </td>

                            {/* 2. Company Name & Sector */}
                            <td style={{ padding: '12px 14px', verticalAlign: 'middle' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <div style={{ fontWeight: 800, color: '#0f172a', fontSize: '14px' }}>
                                  {item.symbol}
                                </div>
                                {item.live_change !== undefined && (
                                  <span style={{ fontSize: '11px', color: (item.live_change || 0) >= 0 ? '#16a34a' : '#dc2626', fontWeight: 700, padding: '1px 5px', borderRadius: '4px', background: (item.live_change || 0) >= 0 ? '#ecfdf5' : '#fef2f2' }}>
                                    {(item.live_change || 0) >= 0 ? '+' : ''}{(item.live_percent_change || 0).toFixed(2)}%
                                  </span>
                                )}
                              </div>
                              <div style={{ fontSize: '12px', color: '#475569', marginTop: '2px', maxWidth: '160px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={item.company_name}>
                                {item.company_name}
                              </div>
                              <div style={{ fontSize: '11px', color: '#64748b', marginTop: '1px' }}>
                                {item.sector}
                              </div>
                            </td>

                            {/* 3. Client Name & Category */}
                            <td style={{ padding: '12px 14px', verticalAlign: 'middle' }}>
                              <div style={{ fontWeight: 700, color: '#0f172a', fontSize: '13px', lineHeight: 1.3, maxWidth: '200px' }}>
                                {item.client_name}
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '4px' }}>
                                <span
                                  style={{
                                    fontSize: '11px',
                                    fontWeight: 800,
                                    padding: '2px 6px',
                                    borderRadius: '4px',
                                    background: item.client_category === 'FII' ? '#eff6ff' :
                                      item.client_category === 'MUTUAL_FUND' ? '#f5f3ff' :
                                      item.client_category === 'PROMOTER' ? '#fffbeb' :
                                      item.client_category === 'HNI' ? '#fdf2f8' :
                                      item.client_category === 'PROP_DESK' ? '#fff1f2' : '#ecfdf5',
                                    color: item.client_category === 'FII' ? '#2563eb' :
                                      item.client_category === 'MUTUAL_FUND' ? '#7c3aed' :
                                      item.client_category === 'PROMOTER' ? '#d97706' :
                                      item.client_category === 'HNI' ? '#db2777' :
                                      item.client_category === 'PROP_DESK' ? '#e11d48' : '#16a34a',
                                    border: '1px solid #e2e8f0',
                                    letterSpacing: '0.02em',
                                  }}
                                >
                                  {item.client_category?.replace('_', ' ')}
                                </span>
                              </div>
                            </td>

                            {/* 4. Combined DEAL TYPE & ACTION Column */}
                            <td style={{ padding: '12px 14px', verticalAlign: 'middle', textAlign: 'center', whiteSpace: 'nowrap' }}>
                              <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
                                {/* Deal Type Badge */}
                                <span
                                  style={{
                                    fontSize: '11px',
                                    fontWeight: 800,
                                    padding: '3px 8px',
                                    borderRadius: '6px',
                                    background: isBulk ? '#eff6ff' : isBlock ? '#f5f3ff' : '#fdf2f8',
                                    color: isBulk ? '#2563eb' : isBlock ? '#7c3aed' : '#db2777',
                                    border: isBulk ? '1px solid #bfdbfe' : isBlock ? '1px solid #ddd6fe' : '1px solid #fbcfe8',
                                    letterSpacing: '0.02em',
                                  }}
                                >
                                  {isBulk ? 'BULK' : isBlock ? 'BLOCK' : 'SHORT'}
                                </span>

                                {/* Action Badge */}
                                <span
                                  style={{
                                    fontSize: '11px',
                                    fontWeight: 900,
                                    padding: '3px 8px',
                                    borderRadius: '6px',
                                    background: isBuy ? '#ecfdf5' : '#fef2f2',
                                    color: isBuy ? '#16a34a' : '#dc2626',
                                    border: isBuy ? '1px solid #a7f3d0' : '1px solid #fecaca',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '3px',
                                  }}
                                >
                                  {isBuy ? <TrendingUp size={11} /> : <TrendingDown size={11} />}
                                  {isShort ? 'SHORT' : item.action}
                                </span>
                              </div>
                              <div style={{ fontSize: '11px', color: '#64748b', marginTop: '3px' }}>
                                {isBulk ? 'Normal Market' : isBlock ? 'Block Window' : 'Daily Mandate'}
                              </div>
                            </td>

                            {/* 5. Traded Volume (Shares) */}
                            <td style={{ padding: '12px 14px', verticalAlign: 'middle', textAlign: 'right' }}>
                              <div style={{ fontWeight: 800, color: '#0f172a', fontSize: '13px' }}>
                                {(item.quantity ?? 0).toLocaleString('en-IN')}
                              </div>
                              <div style={{ fontSize: '11px', color: '#64748b', marginTop: '2px' }}>
                                {((item.quantity ?? 0) / 100000).toFixed(2)} Lakh Shares
                              </div>
                            </td>

                            {/* 6. Deal Price vs Current LTP */}
                            <td style={{ padding: '12px 14px', verticalAlign: 'middle', textAlign: 'right' }}>
                              <div style={{ fontWeight: 800, color: '#2563eb', fontSize: '13px' }}>
                                ₹{(item.trade_price ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </div>
                              {item.current_market_price && (
                                <div style={{ fontSize: '11px', color: diffPct >= 0 ? '#16a34a' : '#dc2626', marginTop: '2px', fontWeight: 600 }}>
                                  LTP: ₹{item.current_market_price.toLocaleString('en-IN', { maximumFractionDigits: 1 })} ({diffPct >= 0 ? '+' : ''}{diffPct.toFixed(1)}%)
                                </div>
                              )}
                            </td>

                            {/* 7. Total Deal Value (Crores) */}
                            <td style={{ padding: '12px 14px', verticalAlign: 'middle', textAlign: 'right' }}>
                              <div style={{ fontWeight: 900, color: '#0f172a', fontSize: '14px', letterSpacing: '-0.01em' }}>
                                ₹{(item.deal_value_cr ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} Cr
                              </div>
                              <div style={{ fontSize: '11px', color: '#64748b', marginTop: '2px' }}>
                                Transaction Size
                              </div>
                            </td>

                            {/* 8. Equity % */}
                            <td style={{ padding: '12px 14px', verticalAlign: 'middle', textAlign: 'center' }}>
                              <span
                                style={{
                                  fontSize: '12px',
                                  fontWeight: 800,
                                  color: item.equity_percentage >= 1.0 ? '#d97706' : '#0f172a',
                                  background: item.equity_percentage >= 1.0 ? '#fffbeb' : '#f1f5f9',
                                  padding: '2px 7px',
                                  borderRadius: '5px',
                                  border: item.equity_percentage >= 1.0 ? '1px solid #fde68a' : '1px solid #e2e8f0',
                                }}
                              >
                                {item.equity_percentage.toFixed(2)}%
                              </span>
                              <div style={{ fontSize: '11px', color: '#64748b', marginTop: '3px' }}>
                                of Capital
                              </div>
                            </td>

                            {/* 9. Signal & Takeaway */}
                            <td style={{ padding: '12px 14px', verticalAlign: 'middle' }}>
                              <div
                                style={{
                                  background: '#f8fafc',
                                  border: '1px solid #e2e8f0',
                                  borderRadius: '6px',
                                  padding: '7px 10px',
                                }}
                              >
                                <div style={{ display: 'flex', alignItems: 'center', gap: '5px', marginBottom: '3px' }}>
                                  <span style={{ fontWeight: 800, fontSize: '12px', color: '#0f172a' }}>
                                    {item.actionable_signal}
                                  </span>
                                </div>
                                <div style={{ fontSize: '11.5px', color: '#475569', lineHeight: 1.35 }}>
                                  {item.strategy_takeaway}
                                </div>
                              </div>
                            </td>

                            {/* 10. NSE Link */}
                            <td style={{ padding: '12px 14px', verticalAlign: 'middle', textAlign: 'center', whiteSpace: 'nowrap' }}>
                              <a
                                href={getOfficialNseUrl(item.symbol, item.nse_official_url)}
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{
                                  fontSize: '11.5px',
                                  padding: '5px 9px',
                                  minHeight: '30px',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                  whiteSpace: 'nowrap',
                                  color: '#2563eb',
                                  background: '#eff6ff',
                                  border: '1px solid #bfdbfe',
                                  borderRadius: '6px',
                                  textDecoration: 'none',
                                  fontWeight: 700,
                                  transition: 'all 0.15s ease',
                                }}
                                title={`Open ${item.symbol} quote & official disclosures on NSE India`}
                              >
                                <span>NSE Portal</span>
                                <ExternalLink size={11} />
                              </a>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Navigation Hub Drawer */}
      <NavigationDrawer isOpen={drawerOpen} onClose={() => setDrawerOpen(false)} />
    </div>
  );
}

export default function DealsPage() {
  return (
    <Suspense
      fallback={
        <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f8fafc' }}>
          <RefreshCw size={32} className="pulse-indicator" color="#2563eb" />
        </div>
      }
    >
      <DealsPageContent />
    </Suspense>
  );
}
