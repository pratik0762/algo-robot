'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import {
  TrendingUp,
  TrendingDown,
  Activity,
  Layers,
  Search,
  ExternalLink,
  ShieldCheck,
  ChevronRight,
  Filter,
  BarChart2,
  RefreshCw,
  Zap,
  Grid,
  Menu,
  Clock,
  CheckCircle2,
  SlidersHorizontal,
  Flame,
  ArrowUpRight,
  ArrowDownRight,
  Sliders
} from 'lucide-react';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import { getApiBase } from '@/config/api';
import IndicesBarometer from '@/components/IndicesBarometer';
import MarketStatusBanner from '@/components/MarketStatusBanner';
import { useLiveStockTicks } from '@/hooks/useLiveStockTicks';

const NavigationDrawer = dynamic(() => import('@/components/NavigationDrawer'), {
  ssr: false,
  loading: () => null
});

export interface HeatmapStock {
  symbol: string;
  company_name: string;
  sector: string;
  industry: string;
  ltp: number;
  change: number;
  percent_change: number;
  market_cap_cr: number;
  index_weight_pct: number;
  signal: string;
  heat_grade: string;
  color: string;
  pe_ratio: number;
  high_52w: number;
  low_52w: number;
  nse_official_url: string;
}

export interface HeatmapSector {
  sector: string;
  average_percent_change: number;
  total_market_cap_cr: number;
  total_index_weight_pct: number;
  stocks_count: number;
  color: string;
  stocks: HeatmapStock[];
}

export interface HeatmapResponse {
  status: string;
  source: string;
  official_url: string;
  timestamp: string;
  breadth: {
    advances: number;
    declines: number;
    unchanged: number;
    advance_decline_ratio: number;
  };
  sectors: HeatmapSector[];
}

// (No client-side fallback prices: when the API has no data the page shows an empty state.)

function HeatmapContent() {
  const [heatmapData, setHeatmapData] = useState<HeatmapResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [selectedSector, setSelectedSector] = useState<string>('ALL');
  const [selectedGrade, setSelectedGrade] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<'pct_desc' | 'pct_asc' | 'weight' | 'alpha'>('pct_desc');
  const [viewMode, setViewMode] = useState<'sectors' | 'unified'>('sectors');
  const [selectedStock, setSelectedStock] = useState<HeatmapStock | null>(null);
  const [navDrawerOpen, setNavDrawerOpen] = useState<boolean>(false);
  const [syncCountdown, setSyncCountdown] = useState<number>(20);

  // Live market status hook
  const { isMarketOpen, marketStatusDetail } = useLiveStockTicks();

  // Fetch official NSE heatmap data
  const fetchHeatmap = useCallback(async () => {
    try {
      const apiBase = getApiBase();
      const res = await fetch(`${apiBase}/api/heatmap`);
      if (res.ok) {
        const json: HeatmapResponse = await res.json();
        setHeatmapData(json);
        // If no stock is selected, pick the top active stock
        if (!selectedStock && json.sectors?.[0]?.stocks?.[0]) {
          setSelectedStock(json.sectors[0].stocks[0]);
        }
      }
    } catch (e) {
      console.error('Failed to load NSE heatmap data:', e);
    } finally {
      setLoading(false);
      setSyncCountdown(20);
    }
  }, [selectedStock]);

  useEffect(() => {
    fetchHeatmap();
    const interval = setInterval(() => {
      fetchHeatmap();
    }, 20000);
    return () => clearInterval(interval);
  }, [fetchHeatmap]);

  // Countdown timer for next live exchange sync
  useEffect(() => {
    const timer = setInterval(() => {
      setSyncCountdown((prev) => (prev <= 1 ? 20 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Effective sectors source
  const currentSectors: HeatmapSector[] = useMemo(() => {
    if (heatmapData?.sectors && heatmapData.sectors.length > 0) {
      return heatmapData.sectors;
    }
    return [];
  }, [heatmapData]);

  // Flat list of all available stocks
  const allStocks: HeatmapStock[] = useMemo(() => {
    return currentSectors.flatMap((s) => s.stocks);
  }, [currentSectors]);

  // Support ?symbol= query parameter
  const searchParams = useSearchParams();
  const querySymbol = searchParams?.get('symbol');

  useEffect(() => {
    if (querySymbol) {
      const q = querySymbol.toUpperCase().trim();
      const found = allStocks.find((s) => s.symbol.toUpperCase() === q);
      if (found) {
        setSelectedStock(found);
      } else {
        const apiBase = getApiBase();
        fetch(`${apiBase}/api/companies/${q}`)
          .then((res) => (res.ok ? res.json() : null))
          .then((data) => {
            if (data) {
              const ltp = data.current_price || data.face_value_inr || 100.0;
              const chg = data.price_change || 0.0;
              const pct = data.percent_change || 0.0;
              setSelectedStock({
                symbol: data.symbol,
                company_name: data.company_name,
                sector: data.sector || 'NSE Equity',
                industry: data.industry || 'Listed Equity',
                ltp: ltp,
                change: chg,
                percent_change: pct,
                market_cap_cr: data.market_cap_cr || 1000.0,
                index_weight_pct: 1.0,
                signal: pct >= 0 ? 'BUY' : 'SELL',
                heat_grade: pct >= 0 ? 'MILD_BUY' : 'MILD_SELL',
                color: pct >= 0 ? '#059669' : '#dc2626',
                pe_ratio: data.pe_ratio || 20.0,
                high_52w: data.high_52w || (ltp * 1.2),
                low_52w: data.low_52w || (ltp * 0.8),
                nse_official_url: `https://www.nseindia.com/get-quotes/equity?symbol=${encodeURIComponent(data.symbol)}`
              });
            }
          })
          .catch(() => {});
      }
    }
  }, [querySymbol, allStocks]);

  // Market Breadth computation
  const breadthStats = useMemo(() => {
    if (heatmapData?.breadth) return heatmapData.breadth;
    const adv = allStocks.filter((s) => s.percent_change > 0).length;
    const dec = allStocks.filter((s) => s.percent_change < 0).length;
    const unc = allStocks.filter((s) => s.percent_change === 0).length;
    return {
      advances: adv,
      declines: dec,
      unchanged: unc,
      advance_decline_ratio: dec > 0 ? Math.round((adv / dec) * 100) / 100 : adv
    };
  }, [heatmapData, allStocks]);

  // List of unique sector names for filter pills
  const availableSectorNames = useMemo(() => {
    return ['ALL', ...Array.from(new Set(currentSectors.map((s) => s.sector)))];
  }, [currentSectors]);

  // Filter and sort stocks
  const filterStocks = useCallback(
    (stocks: HeatmapStock[]): HeatmapStock[] => {
      let filtered = stocks.filter((stock) => {
        // Sector Filter
        if (selectedSector !== 'ALL' && stock.sector.toLowerCase() !== selectedSector.toLowerCase()) {
          return false;
        }

        // Grade Filter
        if (selectedGrade === 'GAINERS' && stock.percent_change <= 0) return false;
        if (selectedGrade === 'LOSERS' && stock.percent_change >= 0) return false;
        if (selectedGrade === 'STRONG_GAIN' && stock.percent_change < 1.5) return false;
        if (selectedGrade === 'STRONG_LOSS' && stock.percent_change > -1.5) return false;

        // Search Filter
        if (searchTerm.trim()) {
          const term = searchTerm.toLowerCase();
          const match =
            stock.symbol.toLowerCase().includes(term) ||
            stock.company_name.toLowerCase().includes(term) ||
            stock.sector.toLowerCase().includes(term) ||
            stock.industry.toLowerCase().includes(term);
          if (!match) return false;
        }

        return true;
      });

      // Sort
      filtered.sort((a, b) => {
        if (sortBy === 'pct_desc') return b.percent_change - a.percent_change;
        if (sortBy === 'pct_asc') return a.percent_change - b.percent_change;
        if (sortBy === 'weight') return b.index_weight_pct - a.index_weight_pct;
        if (sortBy === 'alpha') return a.symbol.localeCompare(b.symbol);
        return 0;
      });

      return filtered;
    },
    [selectedSector, selectedGrade, searchTerm, sortBy]
  );

  // Sector-grouped filtered list
  const filteredSectors = useMemo(() => {
    return currentSectors
      .map((sec) => {
        const matchingStocks = filterStocks(sec.stocks);
        return {
          ...sec,
          stocks: matchingStocks
        };
      })
      .filter((sec) => sec.stocks.length > 0);
  }, [currentSectors, filterStocks]);

  // Unified flat filtered list
  const unifiedFilteredStocks = useMemo(() => {
    return filterStocks(allStocks);
  }, [allStocks, filterStocks]);

  // Dynamic Tile Color Resolver based on % change
  const getTileBg = (pct: number): string => {
    if (pct >= 2.5) return 'linear-gradient(135deg, #047857 0%, #059669 100%)';
    if (pct >= 1.0) return 'linear-gradient(135deg, #059669 0%, #10b981 100%)';
    if (pct > 0.0) return 'linear-gradient(135deg, rgba(16, 185, 129, 0.28) 0%, rgba(5, 150, 105, 0.2) 100%)';
    if (pct === 0.0) return 'linear-gradient(135deg, rgba(71, 85, 105, 0.25) 0%, rgba(51, 65, 85, 0.2) 100%)';
    if (pct > -1.0) return 'linear-gradient(135deg, rgba(239, 68, 68, 0.28) 0%, rgba(185, 28, 28, 0.2) 100%)';
    if (pct > -2.5) return 'linear-gradient(135deg, #dc2626 0%, #ef4444 100%)';
    return 'linear-gradient(135deg, #991b1b 0%, #b91c1c 100%)';
  };

  const getTileBorder = (pct: number, isSelected: boolean): string => {
    if (isSelected) return '2px solid #2563eb';
    if (pct > 0) return '1px solid rgba(16, 185, 129, 0.45)';
    if (pct < 0) return '1px solid rgba(239, 68, 68, 0.45)';
    return '1px solid #e2e8f0';
  };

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

        {/* Header Strip with Drawer, Hub Buttons and Direct Trade Signals Portal Shortcut */}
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
          {/* Left Title & Navigation Buttons */}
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
                <Grid size={20} />
              </div>
              <div>
                <h1 style={{ fontSize: '18px', fontWeight: 800, margin: 0, letterSpacing: '-0.01em', color: '#0f172a' }}>
                  NSE MARKET HEAT MAP
                </h1>
                <div style={{ fontSize: '12px', color: '#64748b', marginTop: '2px' }}>
                  Live Market Breadth &bull; Sector Relative Performance &bull; Instant Stock Inspection
                </div>
              </div>
            </div>
          </div>
          {/* Right Action Shortcuts */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            {/* Live Exchange Sync Indicator */}
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                padding: '6px 14px',
                borderRadius: '8px',
                background: 'rgba(16, 185, 129, 0.12)',
                border: '1px solid rgba(16, 185, 129, 0.35)',
                fontSize: '0.74rem',
                fontWeight: 700,
                color: '#34d399'
              }}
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
              <span>LIVE NSE SYNC ({syncCountdown}s)</span>
            </div>

            {/* Direct Link to Trade Signals Portal */}
            <Link
              href="/signals"
              className="btn"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                fontSize: '0.82rem',
                padding: '8px 16px',
                background: 'linear-gradient(135deg, #ef4444 0%, #f59e0b 100%)',
                color: '#ffffff',
                fontWeight: 800,
                borderRadius: '8px',
                border: 'none',
                boxShadow: '0 0 16px rgba(239, 68, 68, 0.4)',
                cursor: 'pointer'
              }}
              title="Open Algorithmic Trade Signals with Entry, SL & Targets"
            >
              <Zap size={16} />
              <span>Algorithmic Trade Signals &rarr;</span>
            </Link>

            <button
              onClick={() => fetchHeatmap()}
              className="btn btn-secondary"
              style={{
                fontSize: '0.8rem',
                padding: '8px 12px',
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}
              title="Refresh Heat Map Data"
            >
              <RefreshCw size={14} className={loading ? 'pulse-indicator' : ''} />
              <span>Sync</span>
            </button>
          </div>
        </div>

        {/* Market Breadth & Sector Pulse Barometer Strip */}
        <div
          style={{
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: '12px',
            padding: '16px 20px',
            boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)',
            marginBottom: '20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '16px'
          }}
        >
          {/* Advances vs Declines Visual Ratio Bar */}
          <div style={{ flex: '1 1 360px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
              <div style={{ fontSize: '0.74rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>
                MARKET BREADTH (ADVANCES / DECLINES)
              </div>
              <div style={{ fontSize: '0.74rem', fontWeight: 800 }}>
                <span style={{ color: '#34d399' }}>▲ {breadthStats.advances} Adv</span>
                <span style={{ color: '#64748b', margin: '0 6px' }}>&bull;</span>
                <span style={{ color: '#f87171' }}>▼ {breadthStats.declines} Dec</span>
                <span style={{ color: '#64748b', margin: '0 6px' }}>&bull;</span>
                <span style={{ color: '#94a3b8' }}>▬ {breadthStats.unchanged} Unch</span>
              </div>
            </div>

            {/* Graphical Progress Bar */}
            <div
              style={{
                width: '100%',
                height: '8px',
                borderRadius: '4px',
                background: '#f1f5f9',
                overflow: 'hidden',
                display: 'flex'
              }}
            >
              <div
                style={{
                  width: `${(breadthStats.advances / (breadthStats.advances + breadthStats.declines || 1)) * 100}%`,
                  background: '#10b981',
                  transition: 'width 0.4s ease'
                }}
              />
              <div
                style={{
                  width: `${(breadthStats.declines / (breadthStats.advances + breadthStats.declines || 1)) * 100}%`,
                  background: '#ef4444',
                  transition: 'width 0.4s ease'
                }}
              />
            </div>
          </div>

          {/* Color Heat Legend */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 700 }}>HEAT GRADIENT:</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
              <span style={{ background: '#047857', color: 'white', padding: '2px 6px', borderRadius: '4px', fontSize: '0.65rem', fontWeight: 800 }}>
                &gt;+2%
              </span>
              <span style={{ background: '#10b981', color: 'white', padding: '2px 6px', borderRadius: '4px', fontSize: '0.65rem', fontWeight: 800 }}>
                +1%
              </span>
              <span style={{ background: 'rgba(16, 185, 129, 0.3)', color: '#34d399', padding: '2px 6px', borderRadius: '4px', fontSize: '0.65rem', fontWeight: 800 }}>
                +0.5%
              </span>
              <span style={{ background: 'rgba(148, 163, 184, 0.2)', color: '#cbd5e1', padding: '2px 6px', borderRadius: '4px', fontSize: '0.65rem', fontWeight: 800 }}>
                0%
              </span>
              <span style={{ background: 'rgba(239, 68, 68, 0.3)', color: '#f87171', padding: '2px 6px', borderRadius: '4px', fontSize: '0.65rem', fontWeight: 800 }}>
                -0.5%
              </span>
              <span style={{ background: '#ef4444', color: 'white', padding: '2px 6px', borderRadius: '4px', fontSize: '0.65rem', fontWeight: 800 }}>
                -1%
              </span>
              <span style={{ background: '#991b1b', color: 'white', padding: '2px 6px', borderRadius: '4px', fontSize: '0.65rem', fontWeight: 800 }}>
                &lt;-2%
              </span>
            </div>
          </div>
        </div>

        {/* Selected Stock Quick Inspector (Makes it effortless to interpret & take action on stocks) */}
        {selectedStock && (
          <div
            style={{
              background: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: '12px',
              padding: '20px 24px',
              marginBottom: '20px',
              boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '20px'
            }}
          >
            {/* Stock Title & Tags */}
            <div style={{ flex: '1 1 320px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '20px', fontWeight: 900, color: '#0f172a', letterSpacing: '-0.02em' }}>
                  {selectedStock.symbol}
                </span>
                <span style={{ fontSize: '13px', color: '#64748b' }}>
                  {selectedStock.company_name}
                </span>
                <span
                  style={{
                    background: 'rgba(56, 189, 248, 0.15)',
                    border: '1px solid rgba(56, 189, 248, 0.4)',
                    color: '#38bdf8',
                    fontSize: '0.68rem',
                    fontWeight: 800,
                    padding: '2px 8px',
                    borderRadius: '6px'
                  }}
                >
                  {selectedStock.sector}
                </span>
                <span
                  style={{
                    background: 'rgba(255, 255, 255, 0.06)',
                    color: '#cbd5e1',
                    fontSize: '0.68rem',
                    fontWeight: 700,
                    padding: '2px 8px',
                    borderRadius: '6px'
                  }}
                >
                  {selectedStock.industry}
                </span>
              </div>

              {/* Price and Day Change */}
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '12px', marginTop: '6px' }}>
                <span style={{ fontSize: '24px', fontWeight: 900, color: '#0f172a' }}>
                  ₹{selectedStock.ltp.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </span>
                <span
                  style={{
                    fontSize: '0.92rem',
                    fontWeight: 800,
                    color: selectedStock.percent_change >= 0 ? '#34d399' : '#f87171'
                  }}
                >
                  {selectedStock.percent_change >= 0 ? '+' : ''}
                  {selectedStock.percent_change.toFixed(2)}% ({selectedStock.change >= 0 ? '+' : ''}₹{selectedStock.change.toFixed(2)})
                </span>
              </div>
            </div>

            {/* 52-Week Range Barometer */}
            <div style={{ flex: '1 1 280px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.72rem', color: '#64748b', marginBottom: '4px' }}>
                <span>52W Low: <strong>₹{selectedStock.low_52w.toFixed(1)}</strong></span>
                <span style={{ color: '#38bdf8', fontWeight: 800 }}>52-WEEK RANGE</span>
                <span>52W High: <strong>₹{selectedStock.high_52w.toFixed(1)}</strong></span>
              </div>
              <div style={{ width: '100%', height: '6px', background: '#e2e8f0', borderRadius: '3px', position: 'relative' }}>
                {(() => {
                  const range = selectedStock.high_52w - selectedStock.low_52w || 1;
                  const pos = Math.min(100, Math.max(0, ((selectedStock.ltp - selectedStock.low_52w) / range) * 100));
                  return (
                    <div
                      style={{
                        position: 'absolute',
                        left: `${pos}%`,
                        top: '-3px',
                        width: '12px',
                        height: '12px',
                        borderRadius: '50%',
                        background: '#38bdf8',
                        border: '2px solid white',
                        boxShadow: '0 0 8px #38bdf8',
                        transform: 'translateX(-50%)'
                      }}
                    />
                  );
                })()}
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '6px', fontSize: '0.70rem', color: 'var(--text-secondary)' }}>
                <span>Index Weight: <strong style={{ color: '#0f172a' }}>{selectedStock.index_weight_pct}%</strong></span>
                <span>P/E Ratio: <strong style={{ color: '#0f172a' }}>{selectedStock.pe_ratio.toFixed(1)}</strong></span>
                <span>Signal: <strong style={{ color: selectedStock.percent_change >= 0 ? '#34d399' : '#f87171' }}>{selectedStock.signal}</strong></span>
              </div>
            </div>

            {/* 1-Click Action Buttons */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <Link
                href={`/signals?search=${encodeURIComponent(selectedStock.symbol)}`}
                className="btn"
                style={{
                  background: '#2563eb',
                  color: 'white',
                  padding: '9px 18px',
                  borderRadius: '8px',
                  fontSize: '0.80rem',
                  fontWeight: 800,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  boxShadow: '0 1px 3px rgba(37, 99, 235, 0.3)',
                  border: 'none',
                  cursor: 'pointer'
                }}
                title={`View active quantitative buy/sell signals for ${selectedStock.symbol}`}
              >
                <Zap size={15} />
                <span>Trade Signals for {selectedStock.symbol} &rarr;</span>
              </Link>

              <Link
                href={`/52-week?search=${encodeURIComponent(selectedStock.symbol)}`}
                style={{
                  padding: '8px 14px',
                  borderRadius: '8px',
                  fontSize: '13px',
                  fontWeight: 600,
                  background: '#ffffff',
                  border: '1px solid #e2e8f0',
                  color: '#334155',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  textDecoration: 'none'
                }}
              >
                <TrendingUp size={15} color="#16a34a" />
                <span>52W Radar</span>
              </Link>

              <Link
                href={`/terminal?symbol=${encodeURIComponent(selectedStock.symbol)}`}
                className="btn"
                style={{
                  background: '#eff6ff',
                  border: '1px solid #bfdbfe',
                  color: '#2563eb',
                  padding: '9px 16px',
                  borderRadius: '8px',
                  fontSize: '0.80rem',
                  fontWeight: 800,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  cursor: 'pointer'
                }}
                title={`Open Institutional TradingView Canvas for ${selectedStock.symbol}`}
              >
                <BarChart2 size={15} />
                <span>TradingView Chart &rarr;</span>
              </Link>

              <a
                href={selectedStock.nse_official_url}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-secondary"
                style={{
                  padding: '9px 12px',
                  borderRadius: '8px',
                  fontSize: '0.78rem',
                  color: '#64748b'
                }}
                title="View on Official NSE Website"
              >
                <ExternalLink size={14} />
              </a>
            </div>
          </div>
        )}

        {/* Filter & Search Bar */}
        <div
          style={{
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: '12px',
            padding: '16px 20px',
            boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)',
            marginBottom: '20px'
          }}
        >
          {/* Top Row: Search Input + Sort + Layout Toggle */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '14px', marginBottom: '14px' }}>
            {/* Search Input */}
            <div style={{ position: 'relative', flex: '1 1 300px' }}>
              <Search
                size={16}
                color="var(--text-muted)"
                style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)' }}
              />
              <input
                type="text"
                placeholder="Search by Symbol, Company Name, or Sector (e.g. RELIANCE, TCS, Banking)..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                style={{
                  width: '100%',
                  padding: '10px 14px 10px 38px',
                  borderRadius: '8px',
                  background: 'rgba(255, 255, 255, 0.05)',
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                  color: '#ffffff',
                  fontSize: '0.84rem',
                  outline: 'none',
                  boxSizing: 'border-box'
                }}
              />
            </div>

            {/* Sort Options */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.74rem', color: '#64748b', fontWeight: 700 }}>SORT:</span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as any)}
                style={{
                  padding: '8px 12px',
                  borderRadius: '8px',
                  background: 'rgba(255, 255, 255, 0.06)',
                  border: '1px solid rgba(255, 255, 255, 0.12)',
                  color: '#ffffff',
                  fontSize: '0.80rem',
                  fontWeight: 700,
                  outline: 'none',
                  cursor: 'pointer'
                }}
              >
                <option value="pct_desc" style={{ background: '#0f172a' }}>Top Gainers First (% Change)</option>
                <option value="pct_asc" style={{ background: '#0f172a' }}>Top Losers First (% Change)</option>
                <option value="weight" style={{ background: '#0f172a' }}>Index Weight (Heavyweights)</option>
                <option value="alpha" style={{ background: '#0f172a' }}>Alphabetical (A - Z)</option>
              </select>

              {/* View Layout Switcher */}
              <div style={{ display: 'flex', alignItems: 'center', background: 'rgba(255, 255, 255, 0.04)', padding: '3px', borderRadius: '8px', border: '1px solid rgba(255, 255, 255, 0.1)' }}>
                <button
                  onClick={() => setViewMode('sectors')}
                  style={{
                    padding: '6px 12px',
                    borderRadius: '6px',
                    fontSize: '0.74rem',
                    fontWeight: viewMode === 'sectors' ? 800 : 600,
                    background: viewMode === 'sectors' ? '#38bdf8' : 'transparent',
                    color: viewMode === 'sectors' ? '#0f172a' : 'var(--text-secondary)',
                    border: 'none',
                    cursor: 'pointer'
                  }}
                >
                  By Sector
                </button>
                <button
                  onClick={() => setViewMode('unified')}
                  style={{
                    padding: '6px 12px',
                    borderRadius: '6px',
                    fontSize: '0.74rem',
                    fontWeight: viewMode === 'unified' ? 800 : 600,
                    background: viewMode === 'unified' ? '#38bdf8' : 'transparent',
                    color: viewMode === 'unified' ? '#0f172a' : 'var(--text-secondary)',
                    border: 'none',
                    cursor: 'pointer'
                  }}
                >
                  All 50 Matrix
                </button>
              </div>
            </div>
          </div>

          {/* Sector Filter Tabs */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', overflowX: 'auto', paddingBottom: '4px', scrollbarWidth: 'none' }}>
            <span style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 800, whiteSpace: 'nowrap' }}>
              SECTORS:
            </span>
            {availableSectorNames.map((secName) => {
              const isActive = selectedSector === secName;
              return (
                <button
                  key={secName}
                  onClick={() => setSelectedSector(secName)}
                  style={{
                    padding: '6px 14px',
                    borderRadius: '8px',
                    fontSize: '0.76rem',
                    fontWeight: isActive ? 800 : 600,
                    whiteSpace: 'nowrap',
                    background: isActive ? 'linear-gradient(135deg, #0284c7 0%, #38bdf8 100%)' : 'rgba(255, 255, 255, 0.04)',
                    border: isActive ? '1px solid #38bdf8' : '1px solid rgba(255, 255, 255, 0.08)',
                    color: isActive ? '#ffffff' : 'var(--text-secondary)',
                    cursor: 'pointer',
                    boxShadow: isActive ? '0 0 12px rgba(56, 189, 248, 0.35)' : 'none'
                  }}
                >
                  {secName === 'ALL' ? 'All Sectors' : secName}
                </button>
              );
            })}
          </div>
        </div>

        {/* Heat Map Main Display */}
        {loading && !currentSectors.length ? (
          <div style={{ padding: '60px 0', textAlign: 'center', color: '#64748b' }}>
            <RefreshCw size={28} className="pulse-indicator" color="#38bdf8" style={{ margin: '0 auto 12px auto' }} />
            <div>Loading live NSE India market map...</div>
          </div>
        ) : viewMode === 'sectors' ? (
          /* SECTOR-GROUPED VIEW */
          <div style={{ display: 'flex', flexDirection: 'column', gap: '22px' }}>
            {filteredSectors.map((sec) => (
              <div
                key={sec.sector}
                style={{
                  background: '#ffffff',
                  borderRadius: '12px',
                  border: '1px solid #e2e8f0',
                  padding: '18px 20px',
                  boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)'
                }}
              >
                {/* Sector Header Strip */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px', flexWrap: 'wrap', gap: '8px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <span style={{ fontSize: '16px', fontWeight: 800, color: '#0f172a', letterSpacing: '-0.01em' }}>
                      {sec.sector}
                    </span>
                    <span
                      style={{
                        fontSize: '0.74rem',
                        fontWeight: 800,
                        padding: '3px 10px',
                        borderRadius: '6px',
                        background: sec.average_percent_change >= 0 ? '#ecfdf5' : '#fef2f2',
                        color: sec.average_percent_change >= 0 ? '#16a34a' : '#dc2626',
                        border: sec.average_percent_change >= 0 ? '1px solid #a7f3d0' : '1px solid #fecaca'
                      }}
                    >
                      {sec.average_percent_change >= 0 ? '+' : ''}
                      {sec.average_percent_change.toFixed(2)}% Avg
                    </span>
                  </div>

                  <div style={{ fontSize: '0.74rem', color: '#64748b' }}>
                    Index Weight: <strong style={{ color: '#2563eb' }}>{sec.total_index_weight_pct}%</strong> &bull; {sec.stocks.length} Constituents
                  </div>
                </div>

                {/* Grid of Stock Tiles in this Sector */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
                    gap: '12px'
                  }}
                >
                  {sec.stocks.map((stock) => {
                    const isSelected = selectedStock?.symbol === stock.symbol;
                    const isGain = stock.percent_change >= 0;
                    return (
                      <div
                        key={stock.symbol}
                        onClick={() => setSelectedStock(stock)}
                        style={{
                          background: getTileBg(stock.percent_change),
                          border: getTileBorder(stock.percent_change, isSelected),
                          borderRadius: '12px',
                          padding: '14px 16px',
                          cursor: 'pointer',
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'space-between',
                          color: '#ffffff',
                          transition: 'all 0.15s ease',
                          boxShadow: isSelected
                            ? '0 0 20px rgba(56, 189, 248, 0.5)'
                            : '0 2px 10px rgba(0, 0, 0, 0.25)',
                          transform: isSelected ? 'scale(1.02)' : 'none'
                        }}
                        onMouseEnter={(e) => {
                          if (!isSelected) {
                            e.currentTarget.style.transform = 'translateY(-2px)';
                            e.currentTarget.style.boxShadow = '0 6px 16px rgba(0, 0, 0, 0.35)';
                          }
                        }}
                        onMouseLeave={(e) => {
                          if (!isSelected) {
                            e.currentTarget.style.transform = 'none';
                            e.currentTarget.style.boxShadow = '0 2px 10px rgba(0, 0, 0, 0.25)';
                          }
                        }}
                      >
                        {/* Top Row: Symbol & Signal Pill */}
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                          <span style={{ fontSize: '0.98rem', fontWeight: 900, letterSpacing: '0.01em' }}>
                            {stock.symbol}
                          </span>
                          <span
                            style={{
                              fontSize: '0.62rem',
                              fontWeight: 900,
                              background: 'rgba(0, 0, 0, 0.4)',
                              padding: '2px 6px',
                              borderRadius: '4px',
                              letterSpacing: '0.03em'
                            }}
                          >
                            {stock.signal}
                          </span>
                        </div>

                        {/* Middle: Company Name */}
                        <div style={{ fontSize: '0.70rem', color: 'rgba(255, 255, 255, 0.85)', marginTop: '4px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {stock.company_name}
                        </div>

                        {/* Price & Change */}
                        <div style={{ marginTop: '10px' }}>
                          <div style={{ fontSize: '1.20rem', fontWeight: 900 }}>
                            ₹{stock.ltp.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                          </div>
                          <div style={{ fontSize: '0.78rem', fontWeight: 800, marginTop: '2px' }}>
                            {isGain ? '+' : ''}
                            {stock.percent_change.toFixed(2)}% ({isGain ? '+' : ''}₹{stock.change.toFixed(2)})
                          </div>
                        </div>

                        {/* Bottom Row: Weight & P/E */}
                        <div style={{ marginTop: '10px', paddingTop: '8px', borderTop: '1px solid rgba(255, 255, 255, 0.15)', fontSize: '0.64rem', display: 'flex', justifyContent: 'space-between', opacity: 0.9 }}>
                          <span>Weight: <strong>{stock.index_weight_pct}%</strong></span>
                          <span>P/E: <strong>{stock.pe_ratio.toFixed(1)}</strong></span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        ) : (
          /* UNIFIED 50 MATRIX VIEW */
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
              gap: '12px'
            }}
          >
            {unifiedFilteredStocks.map((stock) => {
              const isSelected = selectedStock?.symbol === stock.symbol;
              const isGain = stock.percent_change >= 0;
              return (
                <div
                  key={stock.symbol}
                  onClick={() => setSelectedStock(stock)}
                  style={{
                    background: getTileBg(stock.percent_change),
                    border: getTileBorder(stock.percent_change, isSelected),
                    borderRadius: '12px',
                    padding: '14px 16px',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    color: '#ffffff',
                    transition: 'all 0.15s ease',
                    boxShadow: isSelected
                      ? '0 0 20px rgba(56, 189, 248, 0.5)'
                      : '0 2px 10px rgba(0, 0, 0, 0.25)',
                    transform: isSelected ? 'scale(1.02)' : 'none'
                  }}
                  onMouseEnter={(e) => {
                    if (!isSelected) {
                      e.currentTarget.style.transform = 'translateY(-2px)';
                      e.currentTarget.style.boxShadow = '0 6px 16px rgba(0, 0, 0, 0.35)';
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (!isSelected) {
                      e.currentTarget.style.transform = 'none';
                      e.currentTarget.style.boxShadow = '0 2px 10px rgba(0, 0, 0, 0.25)';
                    }
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: '0.98rem', fontWeight: 900 }}>{stock.symbol}</span>
                    <span
                      style={{
                        fontSize: '0.62rem',
                        fontWeight: 800,
                        background: 'rgba(0, 0, 0, 0.35)',
                        padding: '2px 6px',
                        borderRadius: '4px'
                      }}
                    >
                      {stock.sector}
                    </span>
                  </div>

                  <div style={{ fontSize: '0.70rem', color: 'rgba(255, 255, 255, 0.85)', marginTop: '4px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {stock.company_name}
                  </div>

                  <div style={{ marginTop: '10px' }}>
                    <div style={{ fontSize: '1.20rem', fontWeight: 900 }}>
                      ₹{stock.ltp.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                    </div>
                    <div style={{ fontSize: '0.78rem', fontWeight: 800, marginTop: '2px' }}>
                      {isGain ? '+' : ''}
                      {stock.percent_change.toFixed(2)}% ({isGain ? '+' : ''}₹{stock.change.toFixed(2)})
                    </div>
                  </div>

                  <div style={{ marginTop: '10px', paddingTop: '8px', borderTop: '1px solid rgba(255, 255, 255, 0.15)', fontSize: '0.64rem', display: 'flex', justifyContent: 'space-between', opacity: 0.9 }}>
                    <span>Weight: <strong>{stock.index_weight_pct}%</strong></span>
                    <span>P/E: <strong>{stock.pe_ratio.toFixed(1)}</strong></span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Navigation Drawer Component */}
      <NavigationDrawer isOpen={navDrawerOpen} onClose={() => setNavDrawerOpen(false)} />
    </div>
  );
}

export default function ChartingAndHeatmapPage() {
  return (
    <React.Suspense fallback={<div style={{ minHeight: '100vh', background: '#f8fafc' }} />}>
      <HeatmapContent />
    </React.Suspense>
  );
}
