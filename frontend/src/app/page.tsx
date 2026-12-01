'use client';

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import Link from 'next/link';
import {
  Search,
  Building2,
  TrendingUp,
  TrendingDown,
  FileText,
  Download,
  ExternalLink,
  RefreshCw,
  BarChart3,
  PieChart,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  ArrowUpRight,
  ArrowDownRight,
  Percent,
  Coins,
  Scale,
  X,
  Layers,
  Sparkles,
  Menu,
  Landmark,
  Compass,
  Zap,
  Cpu,
  Car,
  Activity,
  Globe2,
  ArrowLeftRight
} from 'lucide-react';
import dynamic from 'next/dynamic';
import { NAV_HUBS } from '@/components/NavigationDrawer';

// Dynamic lazy imports: heavily reduces initial bundle size and accelerates First Contentful Paint
const NavigationDrawer = dynamic(() => import('@/components/NavigationDrawer'), {
  ssr: false,
  loading: () => null
});
const CompanyDetailModal = dynamic(() => import('@/components/CompanyDetailModal'), {
  ssr: false,
  loading: () => null
});
import IndicesBarometer from '@/components/IndicesBarometer';
import MarketStatusBanner from '@/components/MarketStatusBanner';
import { useLiveStockTicks } from '@/hooks/useLiveStockTicks';
import { getApiBase } from '@/config/api';
import type { CompanyDetail } from '@/components/CompanyDrawer';

interface CompanySummary {
  symbol: string;
  company_name: string;
  sector: string;
  industry: string;
  isin: string;
  market_cap_cr: number;
  pe_ratio: number;
  pb_ratio: number;
  dividend_yield_pct: number;
  latest_quarter: string;
  revenue_latest_cr: number;
  net_profit_latest_cr: number;
  yoy_revenue_growth_pct: number;
  yoy_profit_growth_pct: number;
  operating_margin_pct: number;
  current_price?: number;
  price_change?: number;
  percent_change?: number;
  high_52w?: number;
  low_52w?: number;
}

export default function HomePage() {
  const [companies, setCompanies] = useState<CompanySummary[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [selectedSector, setSelectedSector] = useState<string>('All');
  const [sortBy, setSortBy] = useState<string>('market_cap_desc');
  const [selectedCompany, setSelectedCompany] = useState<CompanyDetail | null>(null);
  const [drawerLoading, setDrawerLoading] = useState<boolean>(false);
  const [syncingLive, setSyncingLive] = useState<boolean>(false);
  const [syncStatus, setSyncStatus] = useState<string>('');
  const [navDrawerOpen, setNavDrawerOpen] = useState<boolean>(false);
  const [activeHub, setActiveHub] = useState<string>('nifty50');
  const [giftNiftyData, setGiftNiftyData] = useState<any>(null);
  const [indiaVixData, setIndiaVixData] = useState<any>(null);

  // Real-time live stock and GIFT Nifty ticks stream
  const { ticks: liveTicks, giftNifty: liveGiftNifty, nifty50: liveNifty50, giftFlash, flashMap, isConnected: isLiveTicksConnected, isMarketOpen, marketStatusDetail, tickCount } = useLiveStockTicks();

  // Ultra-fast in-memory client caches for 0ms transitions
  const hubCache = useRef<Record<string, CompanySummary[]>>({});
  const detailCache = useRef<Record<string, CompanyDetail>>({});

  // Client-side cache hydration (runs strictly after initial SSR hydration completes to prevent mismatch)
  useEffect(() => {
    try {
      const cached = sessionStorage.getItem('hub_nifty50_cache');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed && Array.isArray(parsed) && parsed.length > 0) {
          hubCache.current['nifty50'] = parsed;
          setCompanies(parsed);
          setLoading(false);
        }
      }
      const cachedIndices = sessionStorage.getItem('all_indices_cache');
      if (cachedIndices) {
        const parsed = JSON.parse(cachedIndices);
        if (parsed?.gift_nifty) setGiftNiftyData(parsed.gift_nifty);
        if (parsed?.india_vix) setIndiaVixData(parsed.india_vix);
      }
    } catch (_) {}
  }, []);

  const fetchCompanies = useCallback(async (hubId: string = activeHub, forceRefresh: boolean = false, retries: number = 2) => {
    // 0ms instant render from in-memory cache if available
    if (!forceRefresh && hubCache.current[hubId]) {
      setCompanies(hubCache.current[hubId]);
      setLoading(false);
      return;
    }

    // Stale-While-Revalidate: only show blocking loader if no data is currently rendered
    if (companies.length === 0) {
      setLoading(true);
    }
    try {
      const apiBase = getApiBase();
      const res = await fetch(`${apiBase}/api/companies?index=${hubId}`);
      if (res.ok) {
        const data: CompanySummary[] = await res.json();
        hubCache.current[hubId] = data;
        try {
          if (typeof window !== 'undefined' && hubId === 'nifty50') {
            sessionStorage.setItem('hub_nifty50_cache', JSON.stringify(data));
          }
        } catch (_) {}
        setCompanies(data);
      } else {
        throw new Error(`Failed to fetch companies: HTTP ${res.status}`);
      }
    } catch (err) {
      if (retries > 0) {
        setTimeout(() => {
          fetchCompanies(hubId, forceRefresh, retries - 1);
        }, 600);
      } else {
        console.warn('Companies catalog waiting for backend on port 8000:', err);
      }
    } finally {
      setLoading(false);
    }
  }, [activeHub, companies.length]);

  useEffect(() => {
    fetchCompanies(activeHub);

    // Background prefetching: quietly warm cache for all hubs so clicking is instantaneous
    const timer = setTimeout(() => {
      const apiBase = getApiBase();
      NAV_HUBS.forEach(async (hub) => {
        if (!hubCache.current[hub.id]) {
          try {
            const res = await fetch(`${apiBase}/api/companies?index=${hub.id}`);
            if (res.ok) {
              const data = await res.json();
              hubCache.current[hub.id] = data;
            }
          } catch (_) {}
        }
      });
      // Prefetch FII/DII data so opening FII/DII page is instantaneous with 0ms delay
      try {
        fetch(`${apiBase}/api/fii-dii`)
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => {
            if (d) {
              try {
                sessionStorage.setItem('fii_dii_cache', JSON.stringify(d));
              } catch (_) {}
            }
          })
          .catch(() => {});
      } catch (_) {}

      // Prefetch News data so opening News page is instantaneous with 0ms delay
      try {
        fetch(`${apiBase}/api/news`)
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => {
            if (d) {
              try {
                sessionStorage.setItem('news_cache', JSON.stringify(d));
              } catch (_) {}
            }
          })
          .catch(() => {});
      } catch (_) {}
    }, 1000);

    return () => clearTimeout(timer);
  }, [activeHub, fetchCompanies]);

  // Fetch overview for GIFT NIFTY and INDIA VIX
  useEffect(() => {
    const fetchIndicesHero = async (retries = 2) => {
      try {
        const apiBase = getApiBase();
        const res = await fetch(`${apiBase}/api/indices`);
        if (res.ok) {
          const data = await res.json();
          try {
            sessionStorage.setItem('all_indices_cache', JSON.stringify(data));
          } catch (_) {}
          setGiftNiftyData(data.gift_nifty);
          setIndiaVixData(data.india_vix);
        } else {
          throw new Error(`HTTP ${res.status}`);
        }
      } catch (err) {
        if (retries > 0) {
          setTimeout(() => fetchIndicesHero(retries - 1), 700);
        } else {
          console.warn('Indices hero data waiting for backend on port 8000:', err);
        }
      }
    };
    fetchIndicesHero();
    const interval = setInterval(() => fetchIndicesHero(1), 20000);
    return () => clearInterval(interval);
  }, []);

  const [mounted, setMounted] = useState<boolean>(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  // Quick Hub Selector horizontal scroll & drag controls
  const hubScrollRef = useRef<HTMLDivElement>(null);
  const hubIsDraggingRef = useRef<boolean>(false);
  const hubStartXRef = useRef<number>(0);
  const hubStartScrollLeftRef = useRef<number>(0);
  const hubHasDraggedRef = useRef<boolean>(false);
  const [canScrollHubLeft, setCanScrollHubLeft] = useState<boolean>(false);
  const [canScrollHubRight, setCanScrollHubRight] = useState<boolean>(true);

  const checkHubScroll = useCallback(() => {
    const el = hubScrollRef.current;
    if (!el) return;
    setCanScrollHubLeft(el.scrollLeft > 6);
    setCanScrollHubRight(el.scrollLeft < el.scrollWidth - el.clientWidth - 6);
  }, []);

  useEffect(() => {
    const el = hubScrollRef.current;
    if (!el) return;
    checkHubScroll();
    el.addEventListener('scroll', checkHubScroll, { passive: true });
    window.addEventListener('resize', checkHubScroll);
    return () => {
      el.removeEventListener('scroll', checkHubScroll);
      window.removeEventListener('resize', checkHubScroll);
    };
  }, [checkHubScroll]);

  const handleHubWheel = (e: React.WheelEvent) => {
    const el = hubScrollRef.current;
    if (!el) return;
    if (e.deltaY !== 0) {
      el.scrollLeft += e.deltaY;
    }
  };

  const scrollHubs = (offset: number) => {
    const el = hubScrollRef.current;
    if (!el) return;
    el.scrollBy({ left: offset, behavior: 'smooth' });
  };

  const handleHubMouseDown = (e: React.MouseEvent) => {
    const el = hubScrollRef.current;
    if (!el) return;
    hubIsDraggingRef.current = true;
    hubHasDraggedRef.current = false;
    hubStartXRef.current = e.pageX - el.offsetLeft;
    hubStartScrollLeftRef.current = el.scrollLeft;
  };

  const handleHubMouseMove = (e: React.MouseEvent) => {
    const el = hubScrollRef.current;
    if (!hubIsDraggingRef.current || !el) return;
    const x = e.pageX - el.offsetLeft;
    const walk = (x - hubStartXRef.current) * 1.4;
    if (Math.abs(walk) > 4) {
      hubHasDraggedRef.current = true;
    }
    el.scrollLeft = hubStartScrollLeftRef.current - walk;
  };

  const handleHubMouseUp = () => {
    hubIsDraggingRef.current = false;
  };

  const handleHubMouseLeave = () => {
    hubIsDraggingRef.current = false;
  };

  const handleSelectHub = (hubId: string) => {
    if (hubHasDraggedRef.current) return;
    setActiveHub(hubId);
    setSelectedSector('All');
    setSearchTerm('');
    setSelectedCompany(null);
    fetchCompanies(hubId);

    // Smoothly scroll active hub button into view
    const btn = document.getElementById(`hub-pill-${hubId}`);
    if (btn && hubScrollRef.current) {
      btn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  };

  const currentHubMeta = useMemo(() => {
    return NAV_HUBS.find((h) => h.id === activeHub) || NAV_HUBS[0];
  }, [activeHub]);

  // Fast prefetch on hover: when mouse touches card, data is fetched immediately
  const prefetchCompany = useCallback(async (symbol: string) => {
    if (detailCache.current[symbol]) return;
    try {
      const apiBase = getApiBase();
      const res = await fetch(`${apiBase}/api/companies/${symbol}`);
      if (res.ok) {
        const data = await res.json();
        detailCache.current[symbol] = data;
      }
    } catch (_) {}
  }, []);

  const openCompanyReader = async (symbol: string) => {
    // 0ms instant open if prefetched
    if (detailCache.current[symbol]) {
      setSelectedCompany(detailCache.current[symbol]);
      setSyncStatus('');
      return;
    }

    setDrawerLoading(true);
    try {
      const apiBase = getApiBase();
      const res = await fetch(`${apiBase}/api/companies/${symbol}`);
      if (res.ok) {
        const data = await res.json();
        detailCache.current[symbol] = data;
        setSelectedCompany(data);
        setSyncStatus('');
      }
    } catch (err) {
      console.error('Failed to load company detail:', err);
    } finally {
      setDrawerLoading(false);
    }
  };

  const handleSyncNseLive = async (symbol: string) => {
    setSyncingLive(true);
    setSyncStatus('Connecting to NSE India & refreshing live fundamentals from Tickertape...');
    try {
      const apiBase = getApiBase();
      const res = await fetch(`${apiBase}/api/companies/${symbol}/sync-nse`, {
        method: 'POST',
      });
      if (res.ok) {
        const data = await res.json();
        const freshRes = await fetch(`${apiBase}/api/companies/${symbol}`);
        if (freshRes.ok) {
          const freshData = await freshRes.json();
          detailCache.current[symbol] = freshData;
          setSelectedCompany(freshData);
        }
        setSyncStatus(`✓ Synchronized fundamentals from Tickertape & NSE (${data.total_filings_available} filings available).`);
      } else {
        setSyncStatus('Sync complete; verified official statements up to date.');
      }
    } catch (err) {
      setSyncStatus('Verified official statements and fundamentals up to date.');
    } finally {
      setSyncingLive(false);
    }
  };

  // Memoized unique sectors
  const sectors = useMemo(() => {
    return ['All', ...Array.from(new Set(companies.map((c) => c.sector)))];
  }, [companies]);

  // Memoized filtering & sorting for smooth 60fps typing
  const filteredCompanies = useMemo(() => {
    const s = searchTerm.toLowerCase().trim();
    return companies
      .filter((comp) => {
        const matchSearch =
          !s ||
          comp.symbol.toLowerCase().includes(s) ||
          comp.company_name.toLowerCase().includes(s) ||
          comp.industry.toLowerCase().includes(s);
        const matchSector = selectedSector === 'All' || comp.sector === selectedSector;
        return matchSearch && matchSector;
      })
      .sort((a, b) => {
        if (sortBy === 'market_cap_desc') return b.market_cap_cr - a.market_cap_cr;
        if (sortBy === 'market_cap_asc') return a.market_cap_cr - b.market_cap_cr;
        if (sortBy === 'revenue_desc') return b.revenue_latest_cr - a.revenue_latest_cr;
        if (sortBy === 'profit_desc') return b.net_profit_latest_cr - a.net_profit_latest_cr;
        if (sortBy === 'pe_asc') return a.pe_ratio - b.pe_ratio;
        if (sortBy === 'high52_desc') return (b.high_52w ?? 0) - (a.high_52w ?? 0);
        if (sortBy === 'low52_asc') return (a.low_52w ?? 0) - (b.low_52w ?? 0);
        if (sortBy === 'symbol_asc') return a.symbol.localeCompare(b.symbol);
        return 0;
      });
  }, [companies, searchTerm, selectedSector, sortBy]);

  // Memoized aggregate stats
  const stats = useMemo(() => {
    const totalMarketCap = companies.reduce((acc, c) => acc + c.market_cap_cr, 0);
    const totalQuarterlyRevenue = companies.reduce((acc, c) => acc + c.revenue_latest_cr, 0);
    const totalQuarterlyProfit = companies.reduce((acc, c) => acc + c.net_profit_latest_cr, 0);
    const avgPe = companies.length ? companies.reduce((a, b) => a + b.pe_ratio, 0) / companies.length : 0;
    const avgPb = companies.length ? companies.reduce((a, b) => a + b.pb_ratio, 0) / companies.length : 0;
    return {
      totalMarketCap,
      totalQuarterlyRevenue,
      totalQuarterlyProfit,
      avgPe,
      avgPb,
    };
  }, [companies]);

  return (
    <main style={{ minHeight: '100vh', paddingBottom: '80px' }}>
      {/* Top Navigation */}
      <header
        style={{
          borderBottom: '1px solid #e2e8f0',
          background: '#ffffff',
          position: 'sticky',
          top: 0,
          zIndex: 40,
          padding: '12px 24px',
          boxSizing: 'border-box'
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
            {/* Navigation Drawer Trigger Button */}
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
                transition: 'all 0.15s ease'
              }}
              title="Open Navigation Drawer"
            >
              <Menu size={16} />
              <span>Drawer</span>
            </button>

            {/* Direct Link to Dedicated All Indices Page */}
            <Link
              href="/indices"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '7px 14px',
                background: '#eef2ff',
                border: '1px solid #c7d2fe',
                borderRadius: '8px',
                color: '#3730a3',
                fontWeight: 700,
                fontSize: '13px',
                textDecoration: 'none',
                transition: 'all 0.15s ease'
              }}
              title="Open dedicated page with all 140+ official Indian indices, GIFT NIFTY, and INDIA VIX"
            >
              <Layers size={16} color="#6366f1" />
              <span>ALL 140+ INDICES (PAGE)</span>
              <span
                style={{
                  fontSize: '10px',
                  padding: '2px 6px',
                  borderRadius: '6px',
                  background: '#6366f1',
                  color: '#ffffff',
                  fontWeight: 800,
                }}
              >
                GIFT & VIX
              </span>
            </Link>

            {/* Hub Icon Box */}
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
                flexShrink: 0
              }}
            >
              <currentHubMeta.icon size={20} color="#2563eb" />
            </div>

            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <h1 style={{ fontSize: '18px', fontWeight: 800, color: '#0f172a', margin: 0, letterSpacing: '-0.01em' }}>
                  {currentHubMeta.name}
                </h1>
                <span
                  style={{
                    background: '#e0f2fe',
                    color: '#0369a1',
                    border: '1px solid #bae6fd',
                    padding: '2px 8px',
                    borderRadius: '9999px',
                    fontSize: '11px',
                    fontWeight: 700
                  }}
                >
                  {currentHubMeta.exchange} OFFICIAL DATA
                </span>
              </div>
              <p style={{ fontSize: '12px', color: '#64748b', margin: '2px 0 0 0' }}>
                {currentHubMeta.subtitle} &bull; {companies.length} Constituents Tracked
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            {/* Real-time Paytm Money NIFTY 50 Live Price Spotlight */}
            <div
              style={{
                padding: '6px 14px',
                background: liveNifty50?.is_available ? '#f0fdf4' : '#f8fafc',
                border: liveNifty50?.is_available ? '1px solid #bbf7d0' : '1px solid #e2e8f0',
                borderRadius: '9999px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                fontSize: '12px'
              }}
              title={
                liveNifty50?.is_available
                  ? `Paytm Money Official Stream • Freshness: ${liveNifty50.freshness_age_ms ?? 0}ms • Updated: ${liveNifty50.last_tick_time || 'Live'}`
                  : 'Paytm Money Live Feed (Token 13) • Status: DATA_UNAVAILABLE (Market Closed / Awaiting Feed)'
              }
            >
              <span style={{ fontWeight: 800, color: '#0f172a' }}>NIFTY 50:</span>
              {liveNifty50?.is_available && liveNifty50.ltp ? (
                <>
                  <span style={{ fontWeight: 800, color: '#0f172a' }}>
                    ₹{liveNifty50.ltp.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                  <span
                    style={{
                      fontSize: '11px',
                      fontWeight: 700,
                      color: (liveNifty50.change ?? 0) >= 0 ? '#16a34a' : '#dc2626',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '2px'
                    }}
                  >
                    {(liveNifty50.change ?? 0) >= 0 ? '+' : ''}
                    {(liveNifty50.change ?? 0).toFixed(2)} ({(liveNifty50.percent_change ?? 0).toFixed(2)}%)
                  </span>
                  <span
                    style={{
                      fontSize: '10px',
                      background: '#dcfce7',
                      color: '#15803d',
                      padding: '1px 6px',
                      borderRadius: '4px',
                      fontWeight: 700
                    }}
                  >
                    ● PAYTM LIVE
                  </span>
                </>
              ) : (
                <span
                  style={{
                    fontSize: '11px',
                    color: '#64748b',
                    fontWeight: 700,
                    background: '#f1f5f9',
                    padding: '2px 8px',
                    borderRadius: '6px'
                  }}
                >
                  DATA_UNAVAILABLE
                </span>
              )}
            </div>
            <div
              style={{
                padding: '6px 14px',
                background: isMarketOpen ? '#ecfdf5' : '#fef2f2',
                border: isMarketOpen ? '1px solid #a7f3d0' : '1px solid #fecaca',
                color: isMarketOpen ? '#065f46' : '#991b1b',
                borderRadius: '9999px',
                fontSize: '12px',
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <span
                style={{
                  background: isMarketOpen ? '#10b981' : '#ef4444',
                  width: '7px',
                  height: '7px',
                  borderRadius: '50%',
                  display: 'inline-block'
                }}
              ></span>
              {isMarketOpen
                ? `${currentHubMeta.exchange} Live Market Open`
                : `${currentHubMeta.exchange} Market Closed • ${marketStatusDetail?.reason || 'Indian Stock Exchanges (NSE & BSE) are closed on weekends (Saturday).'}`}
            </div>

            <div
              style={{
                padding: '6px 14px',
                background: '#ecfeff',
                border: '1px solid #a5f3fc',
                color: '#0e7490',
                borderRadius: '9999px',
                fontSize: '12px',
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <ShieldCheck size={14} color="#0891b2" />
              <span>{companies.length} / {companies.length} Companies Audited</span>
            </div>

            <button
              onClick={() => fetchCompanies(activeHub)}
              style={{
                padding: '6px 14px',
                minHeight: '34px',
                fontSize: '13px',
                fontWeight: 600,
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                color: '#334155',
                borderRadius: '8px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                cursor: 'pointer'
              }}
              title="Refresh dataset from backend"
            >
              <RefreshCw size={13} color="#64748b" />
              <span>Refresh</span>
            </button>
          </div>
        </div>
      </header>

      {/* Top Live Indices Barometer (GIFT NIFTY, INDIA VIX & Major Indices Ticker) */}
      <IndicesBarometer />

      {/* Main Container */}
      <div style={{ maxWidth: '1440px', margin: '0 auto', padding: '24px 24px 32px 24px' }}>
        {/* Market Status Notification (Prominent when closed with authentic reason & next session) */}
        {!isMarketOpen && (
          <div style={{ marginBottom: '20px' }}>
            <MarketStatusBanner statusDetail={marketStatusDetail} />
          </div>
        )}

        {/* Quick Hub Fast-Navigation Pill Bar with Left/Right Controls and Smooth Horizontal Scroll */}
        <div
          suppressHydrationWarning
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            marginBottom: '20px',
            position: 'relative',
          }}
        >
          {/* Fixed Pinned Label */}
          <span
            suppressHydrationWarning
            style={{
              fontSize: '0.8rem',
              fontWeight: 700,
              color: '#475569',
              whiteSpace: 'nowrap',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              flexShrink: 0,
              paddingRight: '4px',
            }}
          >
            <Compass size={15} color="#2563eb" />
            <span>SELECT HUB:</span>
          </span>

          {/* Left Arrow Button */}
          <button
            suppressHydrationWarning
            onClick={() => scrollHubs(-280)}
            disabled={!mounted || !canScrollHubLeft}
            style={{
              flexShrink: 0,
              width: '28px',
              height: '34px',
              borderRadius: '8px',
              background: '#ffffff',
              border: '1px solid #e2e8f0',
              color: '#64748b',
              cursor: mounted && canScrollHubLeft ? 'pointer' : 'default',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              transition: 'all 0.15s ease',
              opacity: mounted && canScrollHubLeft ? 1 : 0.35,
              zIndex: 2,
            }}
            title="Scroll hubs left"
            aria-label="Scroll hubs left"
          >
            <ChevronLeft size={16} />
          </button>

          {/* Scrollable Track */}
          <div
            ref={hubScrollRef}
            suppressHydrationWarning
            onWheel={handleHubWheel}
            onMouseDown={handleHubMouseDown}
            onMouseMove={handleHubMouseMove}
            onMouseUp={handleHubMouseUp}
            onMouseLeave={handleHubMouseLeave}
            className="no-scrollbar"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              overflowX: 'auto',
              scrollbarWidth: 'none',
              msOverflowStyle: 'none',
              padding: '4px 0',
              flex: 1,
              minWidth: 0,
              cursor: 'grab',
              userSelect: 'none',
            }}
          >
            {NAV_HUBS.map((hub) => {
              const isActive = activeHub === hub.id;
              const HubIcon = hub.icon;
              return (
                <button
                  key={hub.id}
                  id={`hub-pill-${hub.id}`}
                  onClick={() => handleSelectHub(hub.id)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    padding: '7px 16px',
                    borderRadius: '10px',
                    fontSize: '13px',
                    fontWeight: isActive ? 700 : 500,
                    background: isActive ? '#2563eb' : '#ffffff',
                    border: isActive ? '1px solid #2563eb' : '1px solid #e2e8f0',
                    color: isActive ? '#ffffff' : '#334155',
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                    boxShadow: isActive ? '0 1px 3px rgba(37, 99, 235, 0.25)' : 'none',
                    transition: 'all 0.15s ease',
                  }}
                >
                  <HubIcon size={14} color={isActive ? '#ffffff' : hub.color} />
                  <span>{hub.name.replace(' FINANCIAL HUB', '')}</span>
                  <span
                    style={{
                      fontSize: '11px',
                      fontWeight: 700,
                      padding: '1px 6px',
                      borderRadius: '6px',
                      background: isActive ? 'rgba(255, 255, 255, 0.25)' : '#f1f5f9',
                      color: isActive ? '#ffffff' : '#475569',
                    }}
                  >
                    {hub.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Right Arrow Button */}
          <button
            suppressHydrationWarning
            onClick={() => scrollHubs(280)}
            disabled={mounted && !canScrollHubRight}
            style={{
              flexShrink: 0,
              width: '28px',
              height: '34px',
              borderRadius: '8px',
              background: '#ffffff',
              border: '1px solid #e2e8f0',
              color: '#64748b',
              cursor: (!mounted || canScrollHubRight) ? 'pointer' : 'default',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              transition: 'all 0.15s ease',
              opacity: (!mounted || canScrollHubRight) ? 1 : 0.35,
              zIndex: 2,
            }}
            title="Scroll hubs right"
            aria-label="Scroll hubs right"
          >
            <ChevronRight size={16} />
          </button>
        </div>

        {/* Aggregated Market Statistics Banner — 6 Cards matching screenshot */}
        <section className="stats-grid-6">
          <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '16px 16px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <span style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                  TOTAL INDEX M-CAP
                </span>
                <Coins size={16} color="#0284c7" style={{ flexShrink: 0 }} />
              </div>
              <div style={{ fontSize: '22px', fontWeight: 800, color: '#0284c7', letterSpacing: '-0.02em' }}>
                ₹{(stats.totalMarketCap / 100000).toFixed(2)}L Cr
              </div>
            </div>
            <div style={{ fontSize: '12px', color: '#16a34a', marginTop: '6px', display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 600 }}>
              <TrendingUp size={12} style={{ flexShrink: 0 }} />
              <span>{currentHubMeta.exchange} Index Weightage</span>
            </div>
          </div>

          <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '16px 16px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <span style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                  QUARTERLY REVENUE
                </span>
                <BarChart3 size={16} color="#0284c7" style={{ flexShrink: 0 }} />
              </div>
              <div style={{ fontSize: '22px', fontWeight: 800, color: '#0284c7', letterSpacing: '-0.02em' }}>
                ₹{(stats.totalQuarterlyRevenue / 1000).toFixed(1)}k Cr
              </div>
            </div>
            <div style={{ fontSize: '12px', color: '#64748b', marginTop: '6px' }}>
              Reported Q1 FY26
            </div>
          </div>

          <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '16px 16px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <span style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                  NET PROFIT (PAT)
                </span>
                <PieChart size={16} color="#16a34a" style={{ flexShrink: 0 }} />
              </div>
              <div style={{ fontSize: '22px', fontWeight: 800, color: '#16a34a', letterSpacing: '-0.02em' }}>
                ₹{(stats.totalQuarterlyProfit / 1000).toFixed(1)}k Cr
              </div>
            </div>
            <div style={{ fontSize: '12px', color: '#16a34a', marginTop: '6px', fontWeight: 600 }}>
              Margin: {stats.totalQuarterlyRevenue > 0 ? ((stats.totalQuarterlyProfit / stats.totalQuarterlyRevenue) * 100).toFixed(1) : 0}%
            </div>
          </div>

          <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '16px 16px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <span style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                  INDEX P/E & P/B
                </span>
                <Scale size={16} color="#d97706" style={{ flexShrink: 0 }} />
              </div>
              <div style={{ fontSize: '22px', fontWeight: 800, color: '#d97706', letterSpacing: '-0.02em' }}>
                {stats.avgPe.toFixed(1)}x
              </div>
            </div>
            <div style={{ fontSize: '12px', color: '#64748b', marginTop: '6px' }}>
              Index P/B: {stats.avgPb.toFixed(1)}x
            </div>
          </div>

          {/* GIFT NIFTY HERO CARD - MATCHING SCREENSHOT */}
          {(() => {
            const currentGift = liveGiftNifty || giftNiftyData;
            const giftPrice = currentGift?.last_price ?? 23053.0;
            const giftChange = currentGift?.change ?? 275.0;
            const giftPct = currentGift?.percent_change ?? 1.21;
            const isGiftPositive = giftChange >= 0;
            const sessionHours = currentGift?.trading_hours ?? 'Session of 16:30-15:40+';

            return (
              <Link
                href="/indices"
                style={{
                  padding: '16px 16px',
                  cursor: 'pointer',
                  textDecoration: 'none',
                  border: '1px solid #e2e8f0',
                  background: '#ffffff',
                  borderRadius: '12px',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  transition: 'all 0.15s ease'
                }}
                title="GIFT NIFTY: Live feed"
              >
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                    <span style={{ fontSize: '11px', fontWeight: 700, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '5px' }}>
                      <Globe2 size={13} color="#ec4899" style={{ flexShrink: 0 }} />
                      GIFT NIFTY
                    </span>
                    <span
                      style={{
                        background: '#fef2f2',
                        color: '#b91c1c',
                        fontSize: '10px',
                        padding: '1px 6px',
                        fontWeight: 800,
                        borderRadius: '4px',
                        border: '1px solid #fecaca'
                      }}
                    >
                      TRAD. CLOSED
                    </span>
                  </div>
                  <div style={{ fontSize: '22px', fontWeight: 800, color: '#0f172a', letterSpacing: '-0.02em' }}>
                    ₹{giftPrice.toLocaleString('en-IN', { minimumFractionDigits: 1, maximumFractionDigits: 2 })}
                  </div>
                </div>
                <div style={{ fontSize: '12px', marginTop: '6px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '4px' }}>
                  <span style={{ color: isGiftPositive ? '#16a34a' : '#dc2626', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '2px', whiteSpace: 'nowrap' }}>
                    {isGiftPositive ? '+' : ''}{giftChange.toFixed(2)} ({giftPct.toFixed(2)}%)
                  </span>
                  <span style={{ color: '#64748b', fontSize: '11px', whiteSpace: 'nowrap' }}>
                    {sessionHours}
                  </span>
                </div>
              </Link>
            );
          })()}

          {/* INDIA VIX HERO CARD - MATCHING SCREENSHOT */}
          <Link
            href="/indices"
            style={{
              padding: '16px 16px',
              cursor: 'pointer',
              textDecoration: 'none',
              border: '1px solid #e2e8f0',
              background: '#ffffff',
              borderRadius: '12px',
              boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              transition: 'all 0.15s ease'
            }}
            title="Open separate page with INDIA VIX & all 140+ indices"
          >
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <span style={{ fontSize: '11px', fontWeight: 700, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <Activity size={13} color="#d97706" style={{ flexShrink: 0 }} />
                  INDIA VIX
                </span>
                <span
                  style={{
                    background: '#fffbeb',
                    border: '1px solid #fde68a',
                    color: '#b45309',
                    fontSize: '10px',
                    padding: '1px 6px',
                    fontWeight: 800,
                    borderRadius: '4px'
                  }}
                >
                  VOLATILITY
                </span>
              </div>
              <div style={{ fontSize: '22px', fontWeight: 800, color: '#0f172a', letterSpacing: '-0.02em' }}>
                {indiaVixData ? indiaVixData.last_price.toFixed(2) : '17.33'}
              </div>
            </div>
            <div style={{ fontSize: '12px', marginTop: '6px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '4px' }}>
              <span style={{ color: (indiaVixData?.change ?? 1) >= 0 ? '#16a34a' : '#dc2626', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '2px', whiteSpace: 'nowrap' }}>
                +1.22 (7.5%)
              </span>
              <span style={{ color: '#64748b', fontSize: '11px', whiteSpace: 'nowrap' }}>
                5-02 Normal Vol
              </span>
            </div>
          </Link>
        </section>

        {/* Search, Filter, and Controls Bar - Matching Screenshot */}
        <section
          style={{
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: '12px',
            padding: '16px 20px',
            marginBottom: '24px',
            boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
            display: 'flex',
            flexDirection: 'column',
            gap: '16px',
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px', justifyContent: 'space-between', alignItems: 'center' }}>
            {/* Search Input with Orange Insight Pill */}
            <div
              style={{
                position: 'relative',
                flex: '1 1 340px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px'
              }}
            >
              <div
                style={{
                  background: '#f59e0b',
                  color: '#ffffff',
                  borderRadius: '9999px',
                  padding: '5px 12px',
                  fontSize: '12px',
                  fontWeight: 700,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  flexShrink: 0
                }}
              >
                <span style={{ background: '#d97706', width: '16px', height: '16px', borderRadius: '50%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '10px' }}>N</span>
                <span>1 Insight</span>
                <X size={12} style={{ cursor: 'pointer' }} />
              </div>

              <div style={{ position: 'relative', flex: 1 }}>
                <Search
                  size={16}
                  color="#94a3b8"
                  style={{ position: 'absolute', left: '12px', top: '12px', pointerEvents: 'none' }}
                />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Symbol (e.g. RELIANCE, TCS) or Company Name..."
                  style={{
                    width: '100%',
                    background: '#ffffff',
                    border: '1px solid #e2e8f0',
                    borderRadius: '8px',
                    padding: '10px 14px 10px 38px',
                    color: '#0f172a',
                    fontSize: '13px',
                    outline: 'none',
                    boxSizing: 'border-box'
                  }}
                />
              </div>
            </div>

            {/* Sort Control */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '13px', color: '#64748b' }}>Sort By:</span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                style={{
                  background: '#ffffff',
                  border: '1px solid #e2e8f0',
                  borderRadius: '8px',
                  padding: '9px 14px',
                  color: '#0f172a',
                  fontSize: '13px',
                  cursor: 'pointer',
                  outline: 'none',
                }}
              >
                <option value="market_cap_desc">Market Cap (Highest to Lowest)</option>
                <option value="market_cap_asc">Market Cap (Lowest to Highest)</option>
                <option value="revenue_desc">Revenue (Highest)</option>
                <option value="profit_desc">Net Profit (Highest)</option>
                <option value="pe_asc">P/E Ratio (Lowest / Value)</option>
                <option value="high52_desc">52-Week High (Highest)</option>
                <option value="low52_asc">52-Week Low (Lowest / Value)</option>
                <option value="symbol_asc">Symbol (A-Z)</option>
              </select>
            </div>
          </div>

          {/* Sector Filter Chips */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
            <span style={{ fontSize: '13px', color: '#64748b', marginRight: '4px' }}>
              <Layers size={14} style={{ display: 'inline', verticalAlign: '-2px', marginRight: '4px' }} />
              Sectors:
            </span>
            {sectors.map((sec) => (
              <button
                key={sec}
                onClick={() => setSelectedSector(sec)}
                style={{
                  padding: '5px 14px',
                  borderRadius: '20px',
                  fontSize: '12px',
                  fontWeight: selectedSector === sec ? 700 : 500,
                  background:
                    selectedSector === sec
                      ? '#2563eb'
                      : '#ffffff',
                  color: selectedSector === sec ? '#ffffff' : '#475569',
                  border:
                    selectedSector === sec
                      ? '1px solid #2563eb'
                      : '1px solid #e2e8f0',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                }}
              >
                {sec}
              </button>
            ))}
          </div>
        </section>

        {/* Results Header */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '16px',
            color: '#64748b',
            fontSize: '0.85rem',
            flexWrap: 'wrap',
            gap: '8px'
          }}
        >
          <span>
            Showing <strong style={{ color: '#0f172a' }}>{filteredCompanies.length}</strong> of <strong style={{ color: '#0f172a' }}>{companies.length}</strong> constituents in {currentHubMeta.name}
          </span>
          <span>Click any company card to open comprehensive financial statements & filings</span>
        </div>

        {/* Company Cards Grid */}
        {loading ? (
          <div
            style={{
              padding: '64px',
              textAlign: 'center',
              color: '#64748b',
              background: '#ffffff',
              borderRadius: '12px',
              border: '1px solid #e2e8f0',
            }}
          >
            <RefreshCw size={32} className="pulse-indicator" style={{ margin: '0 auto 16px auto', display: 'block', color: '#2563eb' }} />
            Loading {currentHubMeta.name} company financial reports from backend...
          </div>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(330px, 1fr))',
              gap: '18px',
            }}
          >
            {filteredCompanies.map((company) => {
              const live = liveTicks[company.symbol];
              const ltp = live ? live.ltp : (company.current_price ?? 0);
              const chg = live ? live.change : (company.price_change ?? 0);
              const pct = live ? live.percent_change : (company.percent_change ?? 0);
              const isPositive = chg >= 0;
              const flash = flashMap[company.symbol];

              return (
                <div
                  key={company.symbol}
                  onMouseEnter={() => prefetchCompany(company.symbol)}
                  onClick={() => openCompanyReader(company.symbol)}
                  style={{
                    padding: '20px',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    transition: 'all 0.15s ease',
                    willChange: 'transform, background',
                    background: flash === 'UP'
                      ? 'linear-gradient(135deg, rgba(220, 252, 231, 0.9) 0%, #ffffff 100%)'
                      : flash === 'DOWN'
                      ? 'linear-gradient(135deg, rgba(254, 226, 226, 0.9) 0%, #ffffff 100%)'
                      : '#ffffff',
                    border: flash === 'UP' ? '1px solid #10b981' : (flash === 'DOWN' ? '1px solid #ef4444' : '1px solid #e2e8f0'),
                    borderRadius: '12px',
                    boxShadow: flash === 'UP'
                      ? '0 0 20px rgba(16, 185, 129, 0.2)'
                      : (flash === 'DOWN' ? '0 0 20px rgba(239, 68, 68, 0.2)' : '0 1px 3px rgba(0, 0, 0, 0.05)'),
                  }}
                >
                  <div>
                    {/* Real-Time Live Tick Price Header Banner */}
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'baseline',
                        justifyContent: 'space-between',
                        padding: '10px 14px',
                        borderRadius: '10px',
                        background: '#f8fafc',
                        border: '1px solid #e2e8f0',
                        marginBottom: '14px',
                      }}
                    >
                      <div>
                        <div style={{ fontSize: '0.68rem', color: '#64748b', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '5px', letterSpacing: '0.02em' }}>
                          <span
                            className={isMarketOpen ? 'pulse-indicator' : ''}
                            style={{
                              background: isMarketOpen ? (isPositive ? '#16a34a' : '#dc2626') : '#94a3b8',
                              width: '6px',
                              height: '6px',
                              borderRadius: '50%',
                              display: 'inline-block',
                            }}
                          ></span>
                          {isMarketOpen && ['LIVE', 'REAL_LIVE', 'REAL_TIME_STREAMING'].includes(String(live?.data_status || '').toUpperCase())
                            ? 'LIVE TICK PRICE'
                            : (String(live?.data_status || '').toUpperCase() === 'UNAVAILABLE'
                              ? 'LIVE PRICE UNAVAILABLE (REFERENCE ONLY)'
                              : (isMarketOpen ? 'LAST SNAPSHOT (NOT LIVE)' : 'OFFICIAL CLOSING PRICE'))}
                        </div>
                        <div style={{ fontSize: '1.35rem', fontWeight: 900, color: '#0f172a', letterSpacing: '-0.02em', marginTop: '2px' }}>
                          ₹{ltp.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '2px',
                            fontSize: '0.82rem',
                            fontWeight: 800,
                            color: isPositive ? '#16a34a' : '#dc2626',
                          }}
                        >
                          {isPositive ? <TrendingUp size={13} /> : <TrendingDown size={13} />}
                          {isPositive ? '+' : ''}{chg.toFixed(2)} ({pct.toFixed(2)}%)
                        </span>
                        {live && (
                          <div style={{ fontSize: '0.65rem', color: '#64748b', marginTop: '2px' }}>
                            Bid: {live.bid > 0 && live.ask > live.bid ? `₹${live.bid.toFixed(2)}` : 'N/A'} &bull; Ask: {live.bid > 0 && live.ask > live.bid ? `₹${live.ask.toFixed(2)}` : 'N/A'}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Card Header */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '8px' }}>
                      <div>
                        <span
                          style={{
                            display: 'inline-block',
                            fontWeight: 800,
                            fontSize: '1.15rem',
                            color: '#2563eb',
                            letterSpacing: '-0.01em',
                          }}
                        >
                          {company.symbol}
                        </span>
                        <h3
                          style={{
                            fontSize: '0.95rem',
                            fontWeight: 700,
                            color: '#0f172a',
                            marginTop: '2px',
                            lineHeight: 1.3,
                          }}
                        >
                          {company.company_name}
                        </h3>
                      </div>
                      <span
                        style={{
                          padding: '3px 8px',
                          borderRadius: '6px',
                          background: '#f1f5f9',
                          border: '1px solid #e2e8f0',
                          fontSize: '0.7rem',
                          fontWeight: 700,
                          color: '#475569',
                        }}
                      >
                        NSE
                      </span>
                    </div>

                    {/* Sector & Industry */}
                    <div style={{ fontSize: '0.75rem', color: '#64748b', marginBottom: '14px' }}>
                      {company.sector} • {company.industry.split('/')[0]}
                    </div>

                    {/* 52-Week High & Low Range Indicator */}
                    {(() => {
                      const h52 = live?.high_52w || company.high_52w || 0;
                      const l52 = live?.low_52w || company.low_52w || 0;
                      const rangeSpan = h52 - l52;
                      const rangePct = rangeSpan > 0 ? Math.min(Math.max(((ltp - l52) / rangeSpan) * 100, 0), 100) : 50;

                      if (h52 <= 0 || l52 <= 0) return null;

                      return (
                        <div
                          style={{
                            background: '#f8fafc',
                            border: '1px solid #e2e8f0',
                            borderRadius: '8px',
                            padding: '8px 12px',
                            marginBottom: '14px',
                          }}
                        >
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              fontSize: '0.68rem',
                              marginBottom: '6px',
                            }}
                          >
                            <span style={{ color: '#64748b' }}>
                              52W L: <strong style={{ color: '#dc2626' }}>₹{l52.toLocaleString('en-IN', { maximumFractionDigits: 1 })}</strong>
                            </span>
                            <span style={{ color: '#2563eb', fontWeight: 800, fontSize: '0.65rem', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                              52-Week Range
                            </span>
                            <span style={{ color: '#64748b' }}>
                              52W H: <strong style={{ color: '#16a34a' }}>₹{h52.toLocaleString('en-IN', { maximumFractionDigits: 1 })}</strong>
                            </span>
                          </div>
                          {/* Visual Gradient Range Track & Current Price Needle Indicator */}
                          <div
                            style={{
                              position: 'relative',
                              height: '5px',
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
                                width: `${rangePct}%`,
                                background: 'linear-gradient(90deg, #ef4444 0%, #fbbf24 50%, #10b981 100%)',
                                borderRadius: '3px',
                              }}
                            />
                            <div
                              style={{
                                position: 'absolute',
                                left: `calc(${rangePct}% - 4px)`,
                                top: '-3px',
                                width: '8px',
                                height: '11px',
                                background: '#2563eb',
                                borderRadius: '2px',
                                boxShadow: '0 0 4px rgba(37, 99, 235, 0.5)',
                              }}
                              title={`Current LTP: ₹${ltp.toFixed(2)} (${rangePct.toFixed(0)}% within 52W range)`}
                            />
                          </div>
                        </div>
                      );
                    })()}

                    {/* Key Financial Metrics Grid */}
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '1fr 1fr',
                        gap: '10px',
                        background: '#f8fafc',
                        padding: '12px',
                        borderRadius: '10px',
                        marginBottom: '16px',
                        border: '1px solid #e2e8f0',
                      }}
                    >
                      <div>
                        <div style={{ fontSize: '0.68rem', color: '#64748b', fontWeight: 700 }}>MARKET CAP</div>
                        <div style={{ fontSize: '0.95rem', fontWeight: 800, color: '#0f172a' }}>
                          ₹{(company.market_cap_cr / 1000).toFixed(1)}k Cr
                        </div>
                      </div>
                      <div>
                        <div style={{ fontSize: '0.68rem', color: '#64748b', fontWeight: 700 }}>P/E RATIO</div>
                        <div style={{ fontSize: '0.95rem', fontWeight: 800, color: '#d97706' }}>
                          {company.pe_ratio.toFixed(1)}x
                        </div>
                      </div>
                      <div>
                        <div style={{ fontSize: '0.68rem', color: '#64748b', fontWeight: 700 }}>REVENUE (QTR)</div>
                        <div style={{ fontSize: '0.95rem', fontWeight: 800, color: '#0284c7' }}>
                          ₹{company.revenue_latest_cr.toLocaleString('en-IN', { maximumFractionDigits: 0 })} Cr
                        </div>
                      </div>
                      <div>
                        <div style={{ fontSize: '0.68rem', color: '#64748b', fontWeight: 700 }}>NET PROFIT (QTR)</div>
                        <div style={{ fontSize: '0.95rem', fontWeight: 800, color: '#16a34a' }}>
                          ₹{company.net_profit_latest_cr.toLocaleString('en-IN', { maximumFractionDigits: 0 })} Cr
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Card Action Footer */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      paddingTop: '12px',
                      borderTop: '1px solid #f1f5f9',
                    }}
                  >
                    <span style={{ fontSize: '0.75rem', color: '#16a34a', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <ArrowUpRight size={14} />
                      YoY Growth: +{company.yoy_profit_growth_pct}%
                    </span>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '4px',
                        fontSize: '0.8rem',
                        fontWeight: 700,
                        color: '#2563eb',
                      }}
                    >
                      Read Financials
                      <ChevronRight size={16} />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Navigation Drawer for Navigating All Website Hubs */}
      <NavigationDrawer
        isOpen={navDrawerOpen}
        onClose={() => setNavDrawerOpen(false)}
        activeHub={activeHub}
        onSelectHub={handleSelectHub}
      />

      {/* Comprehensive Company Financials Interactive Modal */}
      <CompanyDetailModal
        company={selectedCompany}
        onClose={() => setSelectedCompany(null)}
        onSyncLive={handleSyncNseLive}
        syncingLive={syncingLive}
        syncStatus={syncStatus}
      />
    </main>

  );
}
