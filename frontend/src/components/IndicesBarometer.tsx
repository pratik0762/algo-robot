'use client';

import React, { useEffect, useState, useRef, useCallback } from 'react';
import {
  TrendingUp,
  TrendingDown,
  Activity,
  Globe2,
  ShieldAlert,
  Layers,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Sparkles
} from 'lucide-react';

import Link from 'next/link';
import { getApiBase } from '@/config/api';
import MarketStatusBanner, { MarketStatusDetail } from '@/components/MarketStatusBanner';
import ThemeToggle from '@/components/ThemeToggle';

export interface LiveTickerItem {
  name: string;
  symbol: string;
  last_price: number;
  change: number;
  percent_change: number;
  badge: string;
  special?: 'gift' | 'vix' | null;
  volatility_status?: string;
}

interface IndicesBarometerProps {
  onOpenAllIndices?: () => void;
  onSelectIndex?: (indexName: string) => void;
}

export default function IndicesBarometer({ onOpenAllIndices, onSelectIndex }: IndicesBarometerProps) {
  const [tickerItems, setTickerItems] = useState<LiveTickerItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [timestamp, setTimestamp] = useState<string>('');
  const [isMarketOpen, setIsMarketOpen] = useState<boolean>(true);
  const [marketStatusDetail, setMarketStatusDetail] = useState<MarketStatusDetail | null>(null);

  // Scroll, Drag & Marquee Controls
  const tickerRef = useRef<HTMLDivElement>(null);
  const isHoveredRef = useRef<boolean>(false);
  const isDraggingRef = useRef<boolean>(false);
  const startXRef = useRef<number>(0);
  const startScrollLeftRef = useRef<number>(0);
  const hasDraggedRef = useRef<boolean>(false);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  const fetchLiveTicker = async () => {
    try {
      const apiBase = getApiBase();
      const res = await fetch(`${apiBase}/api/indices/live`);
      if (res.ok) {
        const data = await res.json();
        setTickerItems(data.items || []);
        setTimestamp(data.timestamp || '');
        if (data.is_market_open !== undefined) {
          setIsMarketOpen(Boolean(data.is_market_open));
        }
        if (data.market_status_detail) {
          setMarketStatusDetail(data.market_status_detail);
        }
      }
    } catch (err) {
      // Graceful offline fallback: log warning without triggering Turbopack red console overlay
      console.warn('Live indices ticker waiting for backend on port 8000:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLiveTicker();
    const interval = setInterval(fetchLiveTicker, 15000); // 15s live refresh
    return () => clearInterval(interval);
  }, []);

  // Continuous smooth marquee animation with loop & pause on hover
  useEffect(() => {
    const el = tickerRef.current;
    if (!el || tickerItems.length === 0) return;

    let animId: number;
    let lastTime = performance.now();

    const loop = (currentTime: number) => {
      const delta = currentTime - lastTime;
      lastTime = currentTime;

      if (!isHoveredRef.current && !isDraggingRef.current && el) {
        // Comfortable readable ticker speed (~30px per sec)
        const step = 0.032 * Math.min(delta, 64);
        el.scrollLeft += step;

        // When reached midpoint of duplicated list, seamlessly loop back
        const halfWidth = el.scrollWidth / 2;
        if (halfWidth > 0 && el.scrollLeft >= halfWidth) {
          el.scrollLeft -= halfWidth;
        }
      }
      animId = requestAnimationFrame(loop);
    };

    animId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(animId);
  }, [tickerItems]);

  // Horizontal mouse wheel scrolling
  const handleWheel = (e: React.WheelEvent) => {
    const el = tickerRef.current;
    if (!el) return;
    if (e.deltaY !== 0) {
      el.scrollLeft += e.deltaY;
      const halfWidth = el.scrollWidth / 2;
      if (halfWidth > 0) {
        if (el.scrollLeft >= halfWidth) el.scrollLeft -= halfWidth;
        else if (el.scrollLeft < 0) el.scrollLeft += halfWidth;
      }
    }
  };

  // Manual scroll buttons
  const scrollManual = (offset: number) => {
    const el = tickerRef.current;
    if (!el) return;
    el.scrollBy({ left: offset, behavior: 'smooth' });
  };

  // Drag-to-scroll handlers
  const handleMouseDown = (e: React.MouseEvent) => {
    const el = tickerRef.current;
    if (!el) return;
    isDraggingRef.current = true;
    hasDraggedRef.current = false;
    setIsDragging(true);
    startXRef.current = e.pageX - el.offsetLeft;
    startScrollLeftRef.current = el.scrollLeft;
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    const el = tickerRef.current;
    if (!isDraggingRef.current || !el) return;
    const x = e.pageX - el.offsetLeft;
    const walk = (x - startXRef.current) * 1.4;
    if (Math.abs(walk) > 4) {
      hasDraggedRef.current = true;
    }
    el.scrollLeft = startScrollLeftRef.current - walk;

    const halfWidth = el.scrollWidth / 2;
    if (halfWidth > 0) {
      if (el.scrollLeft >= halfWidth) el.scrollLeft -= halfWidth;
      else if (el.scrollLeft < 0) el.scrollLeft += halfWidth;
    }
  };

  const handleMouseUp = () => {
    isDraggingRef.current = false;
    setIsDragging(false);
  };

  const handleMouseEnter = () => {
    isHoveredRef.current = true;
  };

  const handleMouseLeave = () => {
    isHoveredRef.current = false;
    isDraggingRef.current = false;
    setIsDragging(false);
  };

  if (loading && tickerItems.length === 0) {
    return (
      <div
        style={{
          background: 'rgba(15, 23, 42, 0.7)',
          borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
          padding: '8px 24px',
          fontSize: '0.75rem',
          color: 'var(--text-muted)',
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
        }}
      >
        <RefreshCw size={13} className="pulse-indicator" color="#2563eb" />
        <span>Loading live market indices, GIFT NIFTY & India VIX...</span>
      </div>
    );
  }

  // Duplicate items array for seamless continuous marquee loop
  const displayItems = tickerItems.length > 0 ? [...tickerItems, ...tickerItems] : [];

  return (
    <>
      {!isMarketOpen && (
        <MarketStatusBanner statusDetail={marketStatusDetail} compact={true} />
      )}
      <div
        style={{
          background: '#ffffff',
          borderBottom: '1px solid #e2e8f0',
          padding: '8px 20px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          overflow: 'hidden',
          gap: '12px',
          fontSize: '12px',
          boxSizing: 'border-box'
        }}
      >
        {/* Left Label & Dedicated Full Page Link */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexShrink: 0 }}>
          <Link
            href="/indices"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '6px 14px',
              minHeight: '32px',
              borderRadius: '8px',
              background: '#2563eb',
              color: '#ffffff',
              fontWeight: 700,
              fontSize: '12px',
              border: 'none',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              textDecoration: 'none',
            }}
            title="Open dedicated page with ALL 140+ official Indian indices"
          >
            <Layers size={13} />
            <span>ALL 140+ INDICES (PAGE)</span>
            <ChevronRight size={13} />
          </Link>

          {isMarketOpen ? (
            <span style={{ color: '#16a34a', fontSize: '11px', display: 'flex', alignItems: 'center', gap: '5px', fontWeight: 600 }}>
              <span className="pulse-indicator" style={{ background: '#16a34a', width: '6px', height: '6px' }}></span>
              LIVE NSE &amp; BSE FEED
            </span>
          ) : (
            <span style={{
              background: '#fef2f2',
              border: '1px solid #fecaca',
              color: '#dc2626',
              fontSize: '11px',
              padding: '3px 10px',
              borderRadius: '9999px',
              display: 'flex',
              alignItems: 'center',
              gap: '5px',
              fontWeight: 700
            }}>
              <span style={{ background: '#dc2626', width: '6px', height: '6px', borderRadius: '50%', display: 'inline-block' }}></span>
              MARKET CLOSED
            </span>
          )}
        </div>

        {/* Marquee Ticker of Key Indices with GIFT NIFTY & INDIA VIX Spotlight */}
        <div
          style={{
            flex: 1,
            minWidth: 0,
            display: 'flex',
            alignItems: 'center',
            position: 'relative',
            gap: '6px',
          }}
        >
          {/* Scroll Left Button */}
          <button
            onClick={() => scrollManual(-260)}
            style={{
              flexShrink: 0,
              width: '26px',
              height: '30px',
              borderRadius: '6px',
              background: '#ffffff',
              border: '1px solid #e2e8f0',
              color: '#64748b',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              transition: 'all 0.15s ease',
              zIndex: 3,
            }}
            title="Scroll ticker left"
            aria-label="Scroll ticker left"
          >
            <ChevronLeft size={15} />
          </button>

          {/* Scrolling Ticker Track */}
          <div
            ref={tickerRef}
            onWheel={handleWheel}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseEnter={handleMouseEnter}
            onMouseLeave={handleMouseLeave}
            className="no-scrollbar"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              overflowX: 'auto',
              scrollbarWidth: 'none',
              msOverflowStyle: 'none',
              padding: '2px 0',
              flex: 1,
              minWidth: 0,
              cursor: isDragging ? 'grabbing' : 'grab',
              userSelect: 'none',
            }}
          >
            {displayItems.map((item, idx) => {
              const isPositive = item.change >= 0;
              const isGift = item.special === 'gift';
              const isVix = item.special === 'vix';

              return (
                <Link
                  key={`${item.symbol}-${idx}`}
                  href="/indices"
                  onClick={(e) => {
                    if (hasDraggedRef.current) {
                      e.preventDefault();
                    }
                  }}
                  style={{
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '8px',
                    padding: '5px 12px',
                    minHeight: '30px',
                    borderRadius: '8px',
                    background: '#ffffff',
                    border: '1px solid #e2e8f0',
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                    transition: 'all 0.15s ease',
                    boxShadow: '0 1px 2px rgba(0,0,0,0.02)'
                  }}
                  title={
                    isGift
                      ? 'GIFT NIFTY: Traded on NSE IX (GIFT City, Gandhinagar) across 21 trading hours'
                      : isVix
                      ? `INDIA VIX: NSE Volatility Index. ${item.volatility_status || ''}`
                      : `Click to view all indices data`
                  }
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    {isGift && <Globe2 size={13} color="#c026d3" />}
                    {isVix && <Activity size={13} color="#d97706" />}
                    <span
                      style={{
                        fontWeight: 700,
                        color: isGift ? '#c026d3' : isVix ? '#d97706' : '#0f172a',
                        fontSize: '12px',
                      }}
                    >
                      {item.name}
                    </span>
                    {isGift && (
                      <span
                        style={{
                          fontSize: '10px',
                          fontWeight: 800,
                          padding: '1px 5px',
                          borderRadius: '4px',
                          background: '#fdf4ff',
                          border: '1px solid #f5d0fe',
                          color: '#c026d3',
                        }}
                      >
                        GIFT
                      </span>
                    )}
                    {isVix && (
                      <span
                        style={{
                          fontSize: '10px',
                          fontWeight: 800,
                          padding: '1px 5px',
                          borderRadius: '4px',
                          background: '#fffbeb',
                          border: '1px solid #fde68a',
                          color: '#d97706',
                        }}
                      >
                        VOLATILITY
                      </span>
                    )}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span style={{ fontWeight: 800, color: '#0f172a', fontSize: '12px' }}>
                      {item.last_price.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                    </span>
                    <span
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '2px',
                        fontWeight: 700,
                        fontSize: '11px',
                        color: isPositive ? '#16a34a' : '#dc2626',
                      }}
                    >
                      {isPositive ? '+' : ''}
                      {item.percent_change.toFixed(2)}%
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>

          {/* Scroll Right Button */}
          <button
            onClick={() => scrollManual(260)}
            style={{
              flexShrink: 0,
              width: '26px',
              height: '30px',
              borderRadius: '6px',
              background: '#ffffff',
              border: '1px solid #e2e8f0',
              color: '#64748b',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              transition: 'all 0.15s ease',
              zIndex: 3,
            }}
            title="Scroll ticker right"
            aria-label="Scroll ticker right"
          >
            <ChevronRight size={15} />
          </button>
        </div>

        {/* Timestamp, Theme Toggle & Refresh Button */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
          <ThemeToggle showLabel={false} />
          <button
            onClick={fetchLiveTicker}
            style={{
              background: '#ffffff',
              border: '1px solid #e2e8f0',
              color: '#64748b',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '30px',
              height: '30px',
              borderRadius: '6px',
              transition: 'all 0.15s ease',
            }}
            title="Refresh live indices feed"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>
    </>
  );
}
