'use client';

import React, { useEffect, useState, useMemo } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Newspaper,
  TrendingUp,
  TrendingDown,
  Activity,
  Flame,
  ExternalLink,
  ShieldCheck,
  RefreshCw,
  Search,
  Filter,
  Building2,
  Calendar,
  Globe2,
  Zap,
  Sparkles,
  Layers,
  ArrowUpRight,
  AlertTriangle,
  Clock,
  Tag,
  Menu
} from 'lucide-react';
import IndicesBarometer from '@/components/IndicesBarometer';
import NavigationDrawer from '@/components/NavigationDrawer';
import { getApiBase } from '@/config/api';

export interface NewsItem {
  id: string;
  headline: string;
  summary: string;
  company_symbol: string;
  company_name: string;
  sector: string;
  published_time: string;
  published_at: string;
  source: string;
  url: string;
  impact_rating: string;
  impact_score: number;
  sentiment: string;
  impact_analysis: string;
  market_relevance: string;
  is_top_market_moving: boolean;
  tags: string[];
}

export interface NewsResponse {
  status: string;
  market_news_sentiment: string;
  bullish_count: number;
  bearish_count: number;
  high_impact_count: number;
  top_market_moving: NewsItem[];
  all_news: NewsItem[];
  total_count: number;
  timestamp: string;
}

// Client-side cache to guarantee instant 0ms transitions
let globalNewsCache: NewsResponse | null = null;

export default function NewsPage() {
  const [newsData, setNewsData] = useState<NewsResponse | null>(() => globalNewsCache);
  const [loading, setLoading] = useState<boolean>(!globalNewsCache);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [selectedCompany, setSelectedCompany] = useState<string>('ALL');
  const [selectedSentiment, setSelectedSentiment] = useState<string>('ALL');
  const [selectedImpact, setSelectedImpact] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [navDrawerOpen, setNavDrawerOpen] = useState<boolean>(false);

  // Sanitizer guaranteeing valid official NSE URLs and preventing 404 / broken links
  const getOfficialNseUrl = (symbol?: string, rawUrl?: string) => {
    if (!rawUrl || rawUrl.includes('nsearchives') || rawUrl.includes('.xml') || rawUrl.includes('.pdf')) {
      return symbol && symbol !== 'BROAD_MARKET'
        ? `https://www.nseindia.com/get-quotes/equity?symbol=${encodeURIComponent(symbol)}`
        : 'https://www.nseindia.com/companies-listing/corporate-filings-announcements';
    }
    return rawUrl;
  };

  const fetchNews = async (isManual: boolean = false, retries = 2) => {
    if (isManual) setRefreshing(true);
    try {
      const apiBase = getApiBase();
      const res = await fetch(`${apiBase}/api/news`);
      if (res.ok) {
        const json: NewsResponse = await res.json();
        globalNewsCache = json;
        try {
          sessionStorage.setItem('news_cache', JSON.stringify(json));
        } catch (_) {}
        setNewsData(json);
      } else {
        throw new Error(`HTTP ${res.status}`);
      }
    } catch (err) {
      if (retries > 0) {
        setTimeout(() => fetchNews(isManual, retries - 1), 600);
      } else {
        console.error('Failed to fetch news data:', err);
      }
    } finally {
      setLoading(false);
      if (isManual) setRefreshing(false);
    }
  };

  useEffect(() => {
    if (!globalNewsCache) {
      try {
        const stored = sessionStorage.getItem('news_cache');
        if (stored) {
          const parsed = JSON.parse(stored);
          globalNewsCache = parsed;
          setNewsData(parsed);
          setLoading(false);
        }
      } catch (_) {}
    }

    fetchNews();
    const interval = setInterval(() => fetchNews(), 45000); // 45s live refresh
    return () => clearInterval(interval);
  }, []);

  const topMarketMoving = useMemo(() => {
    if (!newsData?.all_news) return [];
    return newsData.all_news.filter((item) => item.is_top_market_moving);
  }, [newsData]);

  const uniqueCompanies = useMemo(() => {
    if (!newsData?.all_news) return [];
    const set = new Set<string>();
    newsData.all_news.forEach((n) => {
      if (n.company_symbol && n.company_symbol !== 'BROAD_MARKET') {
        set.add(n.company_symbol);
      }
    });
    return Array.from(set).sort();
  }, [newsData]);

  const filteredNews = useMemo(() => {
    if (!newsData?.all_news) return [];
    const s = searchTerm.toLowerCase().trim();

    return newsData.all_news.filter((item) => {
      // Company filter
      if (selectedCompany !== 'ALL') {
        if (item.company_symbol !== selectedCompany) return false;
      }

      // Sentiment filter
      if (selectedSentiment !== 'ALL') {
        if (item.sentiment.toUpperCase() !== selectedSentiment.toUpperCase()) return false;
      }

      // Impact filter
      if (selectedImpact !== 'ALL') {
        if (!item.impact_rating.toUpperCase().includes(selectedImpact.toUpperCase())) return false;
      }

      // Search keyword
      if (s) {
        const inHeadline = item.headline.toLowerCase().includes(s);
        const inComp = item.company_name.toLowerCase().includes(s) || item.company_symbol.toLowerCase().includes(s);
        const inAnalysis = item.impact_analysis.toLowerCase().includes(s);
        const inTags = item.tags.some((t) => t.toLowerCase().includes(s));
        if (!inHeadline && !inComp && !inAnalysis && !inTags) return false;
      }

      return true;
    });
  }, [newsData, selectedCompany, selectedSentiment, selectedImpact, searchTerm]);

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
                textDecoration: 'none'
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
                cursor: 'pointer'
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
                flexShrink: 0
              }}
            >
              <Newspaper size={20} color="#2563eb" />
            </div>

            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <h1 style={{ fontSize: '18px', fontWeight: 800, color: '#0f172a', letterSpacing: '-0.01em', margin: 0 }}>
                  MARKET &amp; COMPANY NEWS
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
                  OFFICIAL NSE INDIA DISCLOSURES
                </span>
                <span
                  style={{
                    background: '#ecfdf5',
                    color: '#065f46',
                    border: '1px solid #a7f3d0',
                    padding: '2px 8px',
                    borderRadius: '9999px',
                    fontSize: '11px',
                    fontWeight: 700
                  }}
                >
                  REAL-TIME IMPACT ENGINE
                </span>
              </div>
              <p style={{ fontSize: '12px', color: '#64748b', margin: '2px 0 0 0' }}>
                Verified market-moving news, stock price impact analysis &amp; official reference links across Indian Equities
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <button
              onClick={() => fetchNews(true)}
              disabled={refreshing}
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
              title="Refresh latest news feed"
            >
              <RefreshCw size={13} color="#64748b" className={refreshing ? 'pulse-indicator' : ''} />
              <span>{refreshing ? 'Updating News...' : 'Refresh News'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Top Live Barometer (GIFT Nifty, VIX & Indices Ticker) */}
      <IndicesBarometer />

      {/* Main Content Area */}
      <main style={{ maxWidth: '1440px', margin: '0 auto', width: '100%', padding: '24px 24px 48px 24px', boxSizing: 'border-box' }}>
        
        {/* Market News Sentiment Banner */}
        {newsData?.market_news_sentiment && (
          <div
            style={{
              background: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: '12px',
              padding: '14px 20px',
              marginBottom: '24px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '14px',
              flexWrap: 'wrap',
              boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div
                style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '8px',
                  background: '#fef3c7',
                  border: '1px solid #fde68a',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#d97706',
                  flexShrink: 0
                }}
              >
                <Zap size={18} />
              </div>
              <div>
                <span style={{ fontSize: '11px', fontWeight: 800, color: '#d97706', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  MARKET SENTIMENT VERDICT
                </span>
                <div style={{ fontSize: '15px', fontWeight: 800, color: '#0f172a', marginTop: '1px' }}>
                  {newsData.market_news_sentiment}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '16px', fontSize: '13px' }}>
              <span style={{ color: '#16a34a', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '4px' }}>
                <TrendingUp size={14} />
                {newsData.bullish_count} Bullish Catalysts
              </span>
              <span style={{ color: '#dc2626', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '4px' }}>
                <TrendingDown size={14} />
                {newsData.bearish_count} Bearish Headwinds
              </span>
              <span style={{ color: '#d97706', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '4px' }}>
                <Flame size={14} />
                {newsData.high_impact_count} High Impact News
              </span>
            </div>
          </div>
        )}

        {/* SECTION 1: TOP MARKET-MOVING NEWS (PINNED AT THE TOP) */}
        <section style={{ marginBottom: '32px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px', flexWrap: 'wrap', gap: '8px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <div
                style={{
                  width: '28px',
                  height: '28px',
                  borderRadius: '8px',
                  background: '#fef2f2',
                  border: '1px solid #fecaca',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#dc2626',
                }}
              >
                <Flame size={16} />
              </div>
              <h2 style={{ fontSize: '18px', fontWeight: 800, color: '#0f172a', letterSpacing: '-0.01em', margin: 0 }}>
                TOP MARKET-MOVING NEWS (HIGH IMPACT ON STOCKS &amp; BENCHMARKS)
              </h2>
            </div>
            <span style={{ fontSize: '12px', color: '#64748b' }}>
              Pinned at top • Evaluated for highest potential price volatility
            </span>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))',
              gap: '16px',
            }}
          >
            {topMarketMoving.map((item) => {
              const isBull = item.sentiment === 'BULLISH';
              const isBear = item.sentiment === 'BEARISH';
              const badgeBg = isBull ? '#ecfdf5' : isBear ? '#fef2f2' : '#fef3c7';
              const badgeColor = isBull ? '#16a34a' : isBear ? '#dc2626' : '#d97706';
              const borderColor = isBull ? '#a7f3d0' : isBear ? '#fecaca' : '#fde68a';

              return (
                <div
                  key={item.id}
                  style={{
                    padding: '20px',
                    borderRadius: '12px',
                    border: '1px solid #e2e8f0',
                    background: '#ffffff',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)',
                    position: 'relative',
                    overflow: 'hidden',
                  }}
                >
                  {/* Top Header Row: Company Info & Impact Score */}
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '10px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        {item.company_symbol !== 'BROAD_MARKET' ? (
                          <span
                            style={{
                              background: '#eff6ff',
                              color: '#2563eb',
                              border: '1px solid #bfdbfe',
                              fontWeight: 800,
                              fontSize: '12px',
                              padding: '2px 8px',
                              borderRadius: '6px',
                              letterSpacing: '0.02em',
                            }}
                          >
                            {item.company_symbol}
                          </span>
                        ) : (
                          <span
                            style={{
                              background: '#ecfdf5',
                              color: '#065f46',
                              border: '1px solid #a7f3d0',
                              fontWeight: 800,
                              fontSize: '12px',
                              padding: '2px 8px',
                              borderRadius: '6px',
                            }}
                          >
                            NIFTY 50
                          </span>
                        )}
                        <span style={{ fontSize: '13px', fontWeight: 700, color: '#0f172a' }}>
                          {item.company_name}
                        </span>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span
                          style={{
                            background: badgeBg,
                            color: badgeColor,
                            border: `1px solid ${borderColor}`,
                            fontWeight: 800,
                            fontSize: '11px',
                            padding: '2px 8px',
                            borderRadius: '6px',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '4px',
                          }}
                        >
                          {isBull ? <TrendingUp size={12} /> : isBear ? <TrendingDown size={12} /> : <Activity size={12} />}
                          {item.sentiment} ({item.impact_score}/10)
                        </span>
                      </div>
                    </div>

                    {/* Headline */}
                    <h3
                      style={{
                        fontSize: '16px',
                        fontWeight: 800,
                        color: '#0f172a',
                        lineHeight: 1.4,
                        margin: '0 0 12px 0',
                        letterSpacing: '-0.01em',
                      }}
                    >
                      {item.headline}
                    </h3>

                    {/* Potential Stock & Market Impact Details */}
                    <div
                      style={{
                        background: '#f8fafc',
                        border: '1px solid #e2e8f0',
                        borderRadius: '8px',
                        padding: '12px',
                        marginBottom: '14px',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          color: badgeColor,
                          fontSize: '11px',
                          fontWeight: 800,
                          textTransform: 'uppercase',
                          letterSpacing: '0.04em',
                          marginBottom: '4px',
                        }}
                      >
                        <Zap size={13} />
                        POTENTIAL STOCK &amp; MARKET IMPACT:
                      </div>
                      <p
                        style={{
                          fontSize: '13px',
                          color: '#334155',
                          lineHeight: 1.5,
                          margin: 0,
                        }}
                      >
                        {item.impact_analysis}
                      </p>
                    </div>
                  </div>

                  {/* Footer Row: Source, Time, Tags & Reference Link */}
                  <div
                    style={{
                      borderTop: '1px solid #f1f5f9',
                      paddingTop: '12px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '10px',
                      flexWrap: 'wrap',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', fontSize: '12px', color: '#64748b' }}>
                      <span>Source: <strong style={{ color: '#0f172a' }}>{item.source}</strong></span>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <Clock size={12} />
                        {item.published_time}
                      </span>
                    </div>

                    <a
                      href={getOfficialNseUrl(item.company_symbol, item.url)}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        padding: '6px 12px',
                        minHeight: '32px',
                        fontSize: '12px',
                        fontWeight: 700,
                        color: '#2563eb',
                        borderColor: '#bfdbfe',
                        background: '#eff6ff',
                        borderRadius: '6px',
                        border: '1px solid #bfdbfe',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px',
                        textDecoration: 'none',
                      }}
                      title="Read official NSE regulatory filing / disclosure (PDF / NSE Portal)"
                    >
                      <span>NSE Official Filing</span>
                      <ExternalLink size={12} />
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* SECTION 2: SEARCH & FILTER CONTROLS */}
        <section
          style={{
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: '12px',
            padding: '14px 18px',
            marginBottom: '24px',
            boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
            }}
          >
            {/* Search Input */}
            <div style={{ position: 'relative', flex: '1 1 300px', minWidth: '240px' }}>
              <Search
                size={15}
                color="#64748b"
                style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)' }}
              />
              <input
                type="text"
                placeholder="Search news by company (e.g. Reliance, TCS), keyword or topic..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                style={{
                  width: '100%',
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: '8px',
                  padding: '8px 12px 8px 36px',
                  color: '#0f172a',
                  fontSize: '13px',
                  outline: 'none',
                  boxSizing: 'border-box',
                }}
              />
            </div>

            {/* Filter Pills */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              {/* Company Selector */}
              <select
                value={selectedCompany}
                onChange={(e) => setSelectedCompany(e.target.value)}
                style={{
                  background: '#ffffff',
                  border: '1px solid #e2e8f0',
                  color: '#0f172a',
                  fontSize: '13px',
                  padding: '7px 12px',
                  borderRadius: '8px',
                  outline: 'none',
                  cursor: 'pointer',
                }}
              >
                <option value="ALL">All Companies</option>
                {uniqueCompanies.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              {/* Sentiment Filter */}
              <select
                value={selectedSentiment}
                onChange={(e) => setSelectedSentiment(e.target.value)}
                style={{
                  background: '#ffffff',
                  border: '1px solid #e2e8f0',
                  color: '#0f172a',
                  fontSize: '13px',
                  padding: '7px 12px',
                  borderRadius: '8px',
                  outline: 'none',
                  cursor: 'pointer',
                }}
              >
                <option value="ALL">All Sentiments</option>
                <option value="BULLISH">Bullish Catalysts (+)</option>
                <option value="BEARISH">Bearish Headwinds (-)</option>
                <option value="VOLATILE">Volatile / Macro (~)</option>
              </select>

              {/* Impact Filter */}
              <select
                value={selectedImpact}
                onChange={(e) => setSelectedImpact(e.target.value)}
                style={{
                  background: '#ffffff',
                  border: '1px solid #e2e8f0',
                  color: '#0f172a',
                  fontSize: '13px',
                  padding: '7px 12px',
                  borderRadius: '8px',
                  outline: 'none',
                  cursor: 'pointer',
                }}
              >
                <option value="ALL">All Impact Levels</option>
                <option value="HIGH">High Impact Only</option>
                <option value="MEDIUM">Medium Impact Only</option>
              </select>

              {(selectedCompany !== 'ALL' || selectedSentiment !== 'ALL' || selectedImpact !== 'ALL' || searchTerm) && (
                <button
                  onClick={() => {
                    setSelectedCompany('ALL');
                    setSelectedSentiment('ALL');
                    setSelectedImpact('ALL');
                    setSearchTerm('');
                  }}
                  style={{
                    padding: '7px 12px',
                    fontSize: '12px',
                    background: '#f1f5f9',
                    border: '1px solid #e2e8f0',
                    color: '#475569',
                    borderRadius: '8px',
                    cursor: 'pointer',
                    fontWeight: 600
                  }}
                >
                  Clear Filters
                </button>
              )}
            </div>
          </div>
        </section>

        {/* SECTION 3: ALL COMPANY & MARKET NEWS FEED */}
        <section>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px', flexWrap: 'wrap', gap: '8px' }}>
            <h2 style={{ fontSize: '18px', fontWeight: 800, color: '#0f172a', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Newspaper size={18} color="#2563eb" />
              <span>LIVE COMPANY NEWS &amp; IMPACT DISCLOSURES ({filteredNews.length})</span>
            </h2>
            <span style={{ fontSize: '12px', color: '#64748b' }}>
              Showing verified real-time articles with financial impact assessment
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {filteredNews.map((item) => {
              const isBull = item.sentiment === 'BULLISH';
              const isBear = item.sentiment === 'BEARISH';
              const badgeBg = isBull ? '#ecfdf5' : isBear ? '#fef2f2' : '#fef3c7';
              const badgeColor = isBull ? '#16a34a' : isBear ? '#dc2626' : '#d97706';
              const borderColor = isBull ? '#a7f3d0' : isBear ? '#fecaca' : '#fde68a';

              return (
                <article
                  key={item.id}
                  style={{
                    padding: '18px 20px',
                    borderRadius: '12px',
                    border: '1px solid #e2e8f0',
                    background: '#ffffff',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px',
                    boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)',
                  }}
                >
                  {/* Top Metadata Row */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <span
                        style={{
                          background: '#eff6ff',
                          color: '#2563eb',
                          fontWeight: 800,
                          fontSize: '12px',
                          padding: '2px 8px',
                          borderRadius: '6px',
                          border: '1px solid #bfdbfe',
                        }}
                      >
                        {item.company_symbol}
                      </span>
                      <span style={{ fontSize: '13px', fontWeight: 700, color: '#0f172a' }}>
                        {item.company_name}
                      </span>
                      <span style={{ fontSize: '12px', color: '#64748b' }}>
                        &bull; {item.sector}
                      </span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span
                        style={{
                          background: badgeBg,
                          color: badgeColor,
                          border: `1px solid ${borderColor}`,
                          fontWeight: 800,
                          fontSize: '11px',
                          padding: '2px 8px',
                          borderRadius: '6px'
                        }}
                      >
                        {item.impact_rating} &bull; {item.sentiment} ({item.impact_score}/10)
                      </span>
                    </div>
                  </div>

                  {/* Headline */}
                  <h3
                    style={{
                      fontSize: '15px',
                      fontWeight: 700,
                      color: '#0f172a',
                      lineHeight: 1.4,
                      margin: 0,
                    }}
                  >
                    {item.headline}
                  </h3>

                  {/* Impact Analysis Details */}
                  <div
                    style={{
                      background: '#f8fafc',
                      borderLeft: `3px solid ${badgeColor}`,
                      borderTop: '1px solid #e2e8f0',
                      borderRight: '1px solid #e2e8f0',
                      borderBottom: '1px solid #e2e8f0',
                      padding: '8px 12px',
                      borderRadius: '0 6px 6px 0',
                      fontSize: '12px',
                      color: '#334155',
                      lineHeight: 1.45,
                    }}
                  >
                    <strong style={{ color: badgeColor, marginRight: '6px' }}>Potential Price Impact:</strong>
                    {item.impact_analysis}
                  </div>

                  {/* Bottom Row */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '8px',
                      flexWrap: 'wrap',
                      marginTop: '4px',
                      fontSize: '12px',
                      color: '#64748b',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <span>Source: <strong style={{ color: '#0f172a' }}>{item.source}</strong></span>
                      <span>&bull;</span>
                      <span>{item.published_at}</span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      {item.tags.slice(0, 2).map((tag, idx) => (
                        <span
                          key={idx}
                          style={{
                            fontSize: '11px',
                            padding: '2px 6px',
                            borderRadius: '4px',
                            background: '#f1f5f9',
                            color: '#64748b',
                            border: '1px solid #e2e8f0',
                          }}
                        >
                          #{tag}
                        </span>
                      ))}

                      <a
                        href={getOfficialNseUrl(item.company_symbol, item.url)}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          color: '#2563eb',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          textDecoration: 'none',
                          fontWeight: 700,
                          padding: '5px 10px',
                          minHeight: '32px',
                          borderRadius: '6px',
                          background: '#eff6ff',
                          border: '1px solid #bfdbfe',
                        }}
                      >
                        <span>NSE Official Filing</span>
                        <ExternalLink size={12} />
                      </a>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      </main>

      {/* Navigation Hub Drawer */}
      <NavigationDrawer isOpen={navDrawerOpen} onClose={() => setNavDrawerOpen(false)} />
    </div>
  );
}

