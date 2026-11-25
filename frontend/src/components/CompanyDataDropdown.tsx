'use client';

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Search, Check, X, ChevronDown, ChevronUp, Database, Sliders, CheckSquare, Square, Edit3, ChevronLeft, ChevronRight, RefreshCw, Filter } from 'lucide-react';
import { getApiBase } from '@/config/api';

export interface CompanyDataItem {
  symbol: string;
  name: string;
  exchange?: string;
  security_id?: string;
  instrument_id?: string;
  sector?: string;
  cap?: string;
  lot_size?: number;
  timeframes?: string[];
  has_data?: boolean;
  data_status?: string;
  historical_supported?: boolean;
  live_supported?: boolean;
  backtest_eligible?: boolean;
  is_fno?: boolean;
}

interface CompanyDataDropdownProps {
  value: string; // Comma separated string e.g. "RELIANCE, TCS, HDFCBANK"
  onChange: (value: string) => void;
  disabled?: boolean;
}

// Fallback top liquid companies with verified Paytm Money data
const FALLBACK_COMPANIES: CompanyDataItem[] = [
  { symbol: 'RELIANCE', name: 'Reliance Industries Limited', exchange: 'NSE', sector: 'Energy & Petrochemicals', timeframes: ['15m', '1D'], has_data: true },
  { symbol: 'TCS', name: 'Tata Consultancy Services Limited', exchange: 'NSE', sector: 'Information Technology', timeframes: ['15m', '1D'], has_data: true },
  { symbol: 'HDFCBANK', name: 'HDFC Bank Limited', exchange: 'NSE', sector: 'Financial Services', timeframes: ['15m', '1D'], has_data: true },
  { symbol: 'INFY', name: 'Infosys Limited', exchange: 'NSE', sector: 'Information Technology', timeframes: ['15m', '1D'], has_data: true },
  { symbol: 'ICICIBANK', name: 'ICICI Bank Limited', exchange: 'NSE', sector: 'Financial Services', timeframes: ['15m', '1D'], has_data: true },
  { symbol: 'SBIN', name: 'State Bank of India', exchange: 'NSE', sector: 'Financial Services', timeframes: ['15m', '1D'], has_data: true },
  { symbol: 'BHARTIARTL', name: 'Bharti Airtel Limited', exchange: 'NSE', sector: 'Telecommunication', timeframes: ['15m', '1D'], has_data: true },
  { symbol: 'KOTAKBANK', name: 'Kotak Mahindra Bank Limited', exchange: 'NSE', sector: 'Financial Services', timeframes: ['15m', '1D'], has_data: true },
  { symbol: 'LT', name: 'Larsen & Toubro Limited', exchange: 'NSE', sector: 'Capital Goods & Infrastructure', timeframes: ['15m', '1D'], has_data: true },
  { symbol: 'AXISBANK', name: 'Axis Bank Limited', exchange: 'NSE', sector: 'Financial Services', timeframes: ['15m', '1D'], has_data: true },
  { symbol: 'BAJFINANCE', name: 'Bajaj Finance Limited', exchange: 'NSE', sector: 'Financial Services', timeframes: ['15m', '1D'], has_data: true },
  { symbol: 'TATAMOTORS', name: 'Tata Motors Limited', exchange: 'NSE', sector: 'Automobile', timeframes: ['15m', '1D'], has_data: true },
  { symbol: 'MARUTI', name: 'Maruti Suzuki India Limited', exchange: 'NSE', sector: 'Automobile', timeframes: ['15m', '1D'], has_data: true },
  { symbol: 'SUNPHARMA', name: 'Sun Pharmaceutical Industries Limited', exchange: 'NSE', sector: 'Healthcare & Pharma', timeframes: ['15m', '1D'], has_data: true },
  { symbol: 'NIFTY', name: 'NIFTY 50 Benchmark Index', exchange: 'NSE', sector: 'Benchmark Index', timeframes: ['15m', '1D'], has_data: true },
  { symbol: 'BANKNIFTY', name: 'NIFTY Bank Index', exchange: 'NSE', sector: 'Benchmark Index', timeframes: ['15m', '1D'], has_data: true },
];

export default function CompanyDataDropdown({ value, onChange, disabled = false }: CompanyDataDropdownProps) {
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');
  const [selectedExchange, setSelectedExchange] = useState<string>('ALL');
  const [filterType, setFilterType] = useState<string>('ALL'); // ALL, WITH_DATA, FNO
  const [page, setPage] = useState<number>(1);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [totalCount, setTotalCount] = useState<number>(5179);
  const [cachedCount, setCachedCount] = useState<number>(72);
  const [totalUniverse, setTotalUniverse] = useState<number>(5179);
  const [companies, setCompanies] = useState<CompanyDataItem[]>(FALLBACK_COMPANIES);
  const [loading, setLoading] = useState<boolean>(false);
  const [isRawMode, setIsRawMode] = useState<boolean>(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Debounce search input by 220ms for smooth server-side searching
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(searchTerm);
      setPage(1); // Reset to page 1 on new search term
    }, 220);
    return () => clearTimeout(handler);
  }, [searchTerm]);

  // Fetch paginated symbols from server
  const fetchSymbols = useCallback(async (q: string, ex: string, fType: string, pg: number) => {
    setLoading(true);
    try {
      const apiBase = getApiBase();
      const params = new URLSearchParams({
        exchange: ex,
        filter_type: fType,
        page: String(pg),
        limit: '50'
      });
      if (q.trim()) {
        params.set('q', q.trim());
      }
      const res = await fetch(`${apiBase}/api/backtest/symbols-universe?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        if (data.symbols && Array.isArray(data.symbols)) {
          setCompanies(data.symbols);
          setTotalCount(data.total_count ?? data.symbols.length);
          setTotalPages(data.total_pages ?? 1);
          if (data.total_universe) setTotalUniverse(data.total_universe);
          if (data.cached_count) setCachedCount(data.cached_count);
        }
      }
    } catch (err) {
      console.warn('Symbols universe query error:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  // Fetch on state changes when open
  useEffect(() => {
    if (isOpen) {
      fetchSymbols(debouncedSearch, selectedExchange, filterType, page);
    }
  }, [isOpen, debouncedSearch, selectedExchange, filterType, page, fetchSymbols]);

  // Initial pre-load of counts
  useEffect(() => {
    fetchSymbols('', 'ALL', 'ALL', 1);
  }, [fetchSymbols]);

  // Close dropdown on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  // Focus search input when dropdown opens
  useEffect(() => {
    if (isOpen && searchInputRef.current) {
      searchInputRef.current.focus();
    }
  }, [isOpen]);

  // Current selected symbols parsed as uppercase trimmed list
  const selectedSymbols = useMemo(() => {
    return value
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter((s) => s.length > 0);
  }, [value]);

  const selectedSet = useMemo(() => new Set(selectedSymbols), [selectedSymbols]);

  // Toggle a single company
  const handleToggleSymbol = (symbol: string) => {
    const sym = symbol.toUpperCase();
    let newSelected: string[];
    if (selectedSet.has(sym)) {
      newSelected = selectedSymbols.filter((s) => s !== sym);
    } else {
      newSelected = [...selectedSymbols, sym];
    }
    onChange(newSelected.join(', '));
  };

  // Remove a symbol via badge '✕'
  const handleRemoveSymbol = (e: React.MouseEvent, symbol: string) => {
    e.stopPropagation();
    const newSelected = selectedSymbols.filter((s) => s !== symbol);
    onChange(newSelected.join(', '));
  };

  // Select all currently visible companies
  const handleSelectAllVisible = () => {
    const newSet = new Set(selectedSymbols);
    companies.forEach((c) => newSet.add(c.symbol.toUpperCase()));
    onChange(Array.from(newSet).join(', '));
  };

  // Clear all selections
  const handleClearAll = () => {
    onChange('');
  };

  // Quick Presets
  const applyPreset = (presetSymbols: string[]) => {
    onChange(presetSymbols.join(', '));
  };

  return (
    <div ref={containerRef} style={{ position: 'relative', width: '100%' }}>
      {/* Header controls: Dropdown vs Raw Text Switch */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px', flexWrap: 'wrap', gap: '6px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <label style={{ fontSize: '0.74rem', color: '#475569', fontWeight: 800, margin: 0 }}>
            SYMBOLS UNIVERSE ({selectedSymbols.length} Selected)
          </label>
          <span
            style={{
              fontSize: '0.64rem',
              background: '#ecfdf5',
              color: '#059669',
              border: '1px solid #a7f3d0',
              padding: '1px 7px',
              borderRadius: '4px',
              fontWeight: 700
            }}
            title="All 5,000+ eligible listed companies across NSE and BSE available via Paytm Money"
          >
            ● {totalUniverse.toLocaleString('en-IN')} Eligible Listed Companies
          </span>
          <span
            style={{
              fontSize: '0.64rem',
              background: '#eff6ff',
              color: '#2563eb',
              border: '1px solid #bfdbfe',
              padding: '1px 6px',
              borderRadius: '4px',
              fontWeight: 700
            }}
            title="72 companies with instant pre-cached historical OHLCV data"
          >
            ● {cachedCount} Cached Ready
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <button
            type="button"
            onClick={() => setIsRawMode(!isRawMode)}
            style={{
              background: 'none',
              border: 'none',
              color: '#2563eb',
              fontSize: '0.70rem',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              padding: '2px 6px',
              borderRadius: '4px'
            }}
            title="Toggle between Searchable Multi-Select Dropdown and Raw Comma Text"
          >
            <Edit3 size={12} />
            <span>{isRawMode ? 'Use Interactive Dropdown' : 'Edit as Raw Comma Text'}</span>
          </button>
        </div>
      </div>

      {/* Raw Text Mode */}
      {isRawMode ? (
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          placeholder="RELIANCE, TCS, HDFCBANK, INFY, ICICIBANK"
          style={{
            width: '100%',
            padding: '9px 12px',
            background: '#ffffff',
            border: '1px solid #cbd5e1',
            borderRadius: '8px',
            color: '#0f172a',
            fontSize: '0.82rem',
            outline: 'none'
          }}
        />
      ) : (
        /* Interactive Multi-Select Trigger Box */
        <div
          onClick={() => !disabled && setIsOpen(!isOpen)}
          style={{
            minHeight: '44px',
            padding: '6px 12px',
            background: '#ffffff',
            border: isOpen ? '1.5px solid #2563eb' : '1px solid #cbd5e1',
            borderRadius: '8px',
            cursor: disabled ? 'not-allowed' : 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            boxShadow: isOpen ? '0 0 0 3px rgba(37, 99, 235, 0.12)' : '0 1px 2px rgba(0, 0, 0, 0.04)',
            transition: 'all 0.15s ease'
          }}
        >
          {/* Selected Badges Flow */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center', flex: 1 }}>
            {selectedSymbols.length === 0 ? (
              <span style={{ color: '#94a3b8', fontSize: '0.82rem' }}>
                Search and select companies from 5,000+ universe (e.g. RELIANCE, TCS, KAYNES)...
              </span>
            ) : (
              selectedSymbols.map((sym) => {
                const comp = companies.find((c) => c.symbol === sym);
                return (
                  <span
                    key={sym}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      background: '#eff6ff',
                      border: '1px solid #bfdbfe',
                      color: '#1d4ed8',
                      padding: '3px 8px',
                      borderRadius: '6px',
                      fontSize: '0.74rem',
                      fontWeight: 700
                    }}
                  >
                    <span>{sym}</span>
                    {comp?.exchange && (
                      <span style={{ fontSize: '0.62rem', color: '#64748b', fontWeight: 600 }}>({comp.exchange})</span>
                    )}
                    <button
                      type="button"
                      onClick={(e) => handleRemoveSymbol(e, sym)}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: '#60a5fa',
                        padding: 0,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        borderRadius: '50%'
                      }}
                      title={`Remove ${sym}`}
                    >
                      <X size={12} />
                    </button>
                  </span>
                );
              })
            )}
          </div>

          {/* Right Chevron & Counter */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0, color: '#64748b' }}>
            <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#334155' }}>
              {selectedSymbols.length} Selected
            </span>
            {isOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </div>
        </div>
      )}

      {/* Dropdown Menu Overlay */}
      {isOpen && !isRawMode && (
        <div
          style={{
            position: 'absolute',
            top: 'calc(100% + 6px)',
            left: 0,
            right: 0,
            zIndex: 100,
            background: '#ffffff',
            border: '1px solid #cbd5e1',
            borderRadius: '12px',
            boxShadow: '0 12px 30px -4px rgba(15, 23, 42, 0.15), 0 4px 12px -2px rgba(15, 23, 42, 0.08)',
            padding: '14px',
            animation: 'fadeIn 0.15s ease-out'
          }}
        >
          {/* Search Bar with Live Spinner */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              padding: '8px 12px',
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: '8px',
              marginBottom: '10px'
            }}
          >
            {loading ? (
              <RefreshCw size={15} color="#2563eb" className="animate-spin" style={{ flexShrink: 0 }} />
            ) : (
              <Search size={15} color="#64748b" style={{ flexShrink: 0 }} />
            )}
            <input
              ref={searchInputRef}
              type="text"
              placeholder={`Search ${totalCount.toLocaleString('en-IN')} eligible companies by symbol, name or ID...`}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={{
                width: '100%',
                background: 'transparent',
                border: 'none',
                outline: 'none',
                color: '#0f172a',
                fontSize: '0.84rem',
                fontWeight: 500
              }}
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#94a3b8',
                  cursor: 'pointer',
                  padding: '2px',
                  display: 'flex',
                  alignItems: 'center'
                }}
              >
                <X size={14} />
              </button>
            )}
          </div>

          {/* Filter Bar: Exchange (ALL / NSE / BSE) & Categories */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '10px', flexWrap: 'wrap' }}>
            {/* Exchange Pills */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
              <span style={{ fontSize: '0.66rem', color: '#64748b', fontWeight: 700 }}>Exchange:</span>
              {['ALL', 'NSE', 'BSE'].map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => {
                    setSelectedExchange(ex);
                    setPage(1);
                  }}
                  style={{
                    fontSize: '0.66rem',
                    fontWeight: selectedExchange === ex ? 800 : 600,
                    padding: '2px 8px',
                    borderRadius: '4px',
                    border: selectedExchange === ex ? '1px solid #2563eb' : '1px solid #e2e8f0',
                    background: selectedExchange === ex ? '#2563eb' : '#f8fafc',
                    color: selectedExchange === ex ? '#ffffff' : '#475569',
                    cursor: 'pointer'
                  }}
                >
                  {ex}
                </button>
              ))}
            </div>

            {/* Filter Type Pills */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
              <span style={{ fontSize: '0.66rem', color: '#64748b', fontWeight: 700 }}>Filter:</span>
              <button
                type="button"
                onClick={() => { setFilterType('ALL'); setPage(1); }}
                style={{
                  fontSize: '0.66rem',
                  fontWeight: filterType === 'ALL' ? 800 : 600,
                  padding: '2px 8px',
                  borderRadius: '4px',
                  border: filterType === 'ALL' ? '1px solid #059669' : '1px solid #e2e8f0',
                  background: filterType === 'ALL' ? '#ecfdf5' : '#f8fafc',
                  color: filterType === 'ALL' ? '#065f46' : '#475569',
                  cursor: 'pointer'
                }}
              >
                All 5,000+
              </button>
              <button
                type="button"
                onClick={() => { setFilterType('WITH_DATA'); setPage(1); }}
                style={{
                  fontSize: '0.66rem',
                  fontWeight: filterType === 'WITH_DATA' ? 800 : 600,
                  padding: '2px 8px',
                  borderRadius: '4px',
                  border: filterType === 'WITH_DATA' ? '1px solid #2563eb' : '1px solid #e2e8f0',
                  background: filterType === 'WITH_DATA' ? '#eff6ff' : '#f8fafc',
                  color: filterType === 'WITH_DATA' ? '#1e40af' : '#475569',
                  cursor: 'pointer'
                }}
              >
                Cached Data ({cachedCount})
              </button>
              <button
                type="button"
                onClick={() => { setFilterType('FNO'); setPage(1); }}
                style={{
                  fontSize: '0.66rem',
                  fontWeight: filterType === 'FNO' ? 800 : 600,
                  padding: '2px 8px',
                  borderRadius: '4px',
                  border: filterType === 'FNO' ? '1px solid #7c3aed' : '1px solid #e2e8f0',
                  background: filterType === 'FNO' ? '#f5f3ff' : '#f8fafc',
                  color: filterType === 'FNO' ? '#6d28d9' : '#475569',
                  cursor: 'pointer'
                }}
              >
                F&amp;O Liquid
              </button>
            </div>
          </div>

          {/* Quick Presets & Actions */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '10px', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <button
                type="button"
                onClick={handleSelectAllVisible}
                style={{
                  fontSize: '0.68rem',
                  fontWeight: 700,
                  padding: '3px 8px',
                  background: '#eff6ff',
                  border: '1px solid #bfdbfe',
                  color: '#2563eb',
                  borderRadius: '5px',
                  cursor: 'pointer'
                }}
              >
                Select Page ({companies.length})
              </button>

              <button
                type="button"
                onClick={handleClearAll}
                style={{
                  fontSize: '0.68rem',
                  fontWeight: 700,
                  padding: '3px 8px',
                  background: '#fef2f2',
                  border: '1px solid #fecaca',
                  color: '#dc2626',
                  borderRadius: '5px',
                  cursor: 'pointer'
                }}
              >
                Clear All
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
              <span style={{ fontSize: '0.66rem', color: '#64748b', fontWeight: 600 }}>Presets:</span>
              <button
                type="button"
                onClick={() => applyPreset(['RELIANCE', 'TCS', 'HDFCBANK', 'INFY', 'ICICIBANK'])}
                style={{
                  fontSize: '0.66rem',
                  padding: '2px 6px',
                  background: '#f1f5f9',
                  border: '1px solid #e2e8f0',
                  color: '#334155',
                  borderRadius: '4px',
                  cursor: 'pointer'
                }}
              >
                Top 5
              </button>
              <button
                type="button"
                onClick={() =>
                  applyPreset([
                    'HDFCBANK',
                    'ICICIBANK',
                    'SBIN',
                    'KOTAKBANK',
                    'AXISBANK',
                    'FEDERALBNK',
                    'INDUSINDBK',
                    'BANKBARODA'
                  ])
                }
                style={{
                  fontSize: '0.66rem',
                  padding: '2px 6px',
                  background: '#f1f5f9',
                  border: '1px solid #e2e8f0',
                  color: '#334155',
                  borderRadius: '4px',
                  cursor: 'pointer'
                }}
              >
                Banks
              </button>
              <button
                type="button"
                onClick={() => applyPreset(['TCS', 'INFY', 'HCLTECH', 'WIPRO', 'TECHM', 'COFORGE', 'LTIM'])}
                style={{
                  fontSize: '0.66rem',
                  padding: '2px 6px',
                  background: '#f1f5f9',
                  border: '1px solid #e2e8f0',
                  color: '#334155',
                  borderRadius: '4px',
                  cursor: 'pointer'
                }}
              >
                IT Tech
              </button>
            </div>
          </div>

          {/* Companies List */}
          <div
            style={{
              maxHeight: '280px',
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: '4px',
              paddingRight: '4px'
            }}
          >
            {loading && companies.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '24px 12px', color: '#64748b', fontSize: '0.80rem' }}>
                <RefreshCw size={18} className="animate-spin" style={{ margin: '0 auto 6px auto', display: 'block', color: '#2563eb' }} />
                Loading universe from Paytm Money Security Master...
              </div>
            ) : companies.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '24px 12px', color: '#94a3b8', fontSize: '0.78rem' }}>
                No companies found matching &ldquo;{searchTerm}&rdquo;
              </div>
            ) : (
              companies.map((comp) => {
                const isSelected = selectedSet.has(comp.symbol);
                return (
                  <div
                    key={`${comp.exchange || 'NSE'}_${comp.symbol}`}
                    onClick={() => handleToggleSymbol(comp.symbol)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '8px 10px',
                      borderRadius: '8px',
                      background: isSelected ? '#eff6ff' : '#ffffff',
                      border: isSelected ? '1px solid #93c5fd' : '1px solid #f1f5f9',
                      cursor: 'pointer',
                      transition: 'all 0.12s ease'
                    }}
                    onMouseEnter={(e) => {
                      if (!isSelected) e.currentTarget.style.background = '#f8fafc';
                    }}
                    onMouseLeave={(e) => {
                      if (!isSelected) e.currentTarget.style.background = '#ffffff';
                    }}
                  >
                    {/* Left: Checkbox & Company Identity */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                      <div
                        style={{
                          width: '18px',
                          height: '18px',
                          borderRadius: '4px',
                          border: isSelected ? '1.5px solid #2563eb' : '1.5px solid #cbd5e1',
                          background: isSelected ? '#2563eb' : '#ffffff',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                          transition: 'all 0.12s ease'
                        }}
                      >
                        {isSelected && <Check size={12} color="#ffffff" strokeWidth={3} />}
                      </div>

                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span style={{ fontWeight: 800, fontSize: '0.82rem', color: '#0f172a' }}>
                            {comp.symbol}
                          </span>
                          <span
                            style={{
                              fontSize: '0.60rem',
                              background: '#f1f5f9',
                              color: '#475569',
                              padding: '1px 5px',
                              borderRadius: '3px',
                              fontWeight: 700
                            }}
                          >
                            {comp.exchange || 'NSE'}
                          </span>
                          {comp.is_fno && (
                            <span
                              style={{
                                fontSize: '0.60rem',
                                background: '#f5f3ff',
                                color: '#7c3aed',
                                border: '1px solid #ddd6fe',
                                padding: '1px 5px',
                                borderRadius: '3px',
                                fontWeight: 700
                              }}
                            >
                              F&amp;O
                            </span>
                          )}
                          {comp.security_id && (
                            <span style={{ fontSize: '0.60rem', color: '#94a3b8' }}>
                              ID: {comp.security_id}
                            </span>
                          )}
                        </div>
                        <div
                          style={{
                            fontSize: '0.72rem',
                            color: '#64748b',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            maxWidth: '320px'
                          }}
                        >
                          {comp.name || comp.symbol}
                        </div>
                      </div>
                    </div>

                    {/* Right: Authentic Data & Availability Status */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                      {comp.has_data ? (
                        <span
                          style={{
                            fontSize: '0.62rem',
                            fontWeight: 700,
                            background: '#ecfdf5',
                            color: '#059669',
                            border: '1px solid #a7f3d0',
                            padding: '2px 6px',
                            borderRadius: '4px',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '3px'
                          }}
                          title="Instant historical OHLCV data available in database/cache"
                        >
                          <span>●</span>
                          <span>Cached ({comp.timeframes ? comp.timeframes.slice(0, 2).join(', ') : '15m, 1D'})</span>
                        </span>
                      ) : (
                        <span
                          style={{
                            fontSize: '0.62rem',
                            fontWeight: 600,
                            background: '#f8fafc',
                            color: '#0284c7',
                            border: '1px solid #bae6fd',
                            padding: '2px 6px',
                            borderRadius: '4px'
                          }}
                          title="Paytm Money On-Demand Historical API supported"
                        >
                          ● On-Demand Supported
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Footer Bar: Pagination Controls & Done Button */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginTop: '10px',
              paddingTop: '8px',
              borderTop: '1px solid #e2e8f0',
              flexWrap: 'wrap',
              gap: '8px'
            }}
          >
            {/* Pagination Controls */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
                style={{
                  padding: '3px 8px',
                  background: page <= 1 ? '#f8fafc' : '#ffffff',
                  border: '1px solid #cbd5e1',
                  borderRadius: '5px',
                  cursor: page <= 1 ? 'not-allowed' : 'pointer',
                  color: page <= 1 ? '#cbd5e1' : '#334155',
                  display: 'flex',
                  alignItems: 'center'
                }}
              >
                <ChevronLeft size={14} />
              </button>

              <span style={{ fontSize: '0.70rem', color: '#475569', fontWeight: 700 }}>
                Page {page} of {totalPages} ({totalCount.toLocaleString('en-IN')} Total)
              </span>

              <button
                type="button"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages}
                style={{
                  padding: '3px 8px',
                  background: page >= totalPages ? '#f8fafc' : '#ffffff',
                  border: '1px solid #cbd5e1',
                  borderRadius: '5px',
                  cursor: page >= totalPages ? 'not-allowed' : 'pointer',
                  color: page >= totalPages ? '#cbd5e1' : '#334155',
                  display: 'flex',
                  alignItems: 'center'
                }}
              >
                <ChevronRight size={14} />
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '0.72rem', color: '#475569', fontWeight: 600 }}>
                {selectedSymbols.length} Selected
              </span>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                style={{
                  background: '#2563eb',
                  border: 'none',
                  color: '#ffffff',
                  padding: '5px 14px',
                  borderRadius: '6px',
                  fontSize: '0.74rem',
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
