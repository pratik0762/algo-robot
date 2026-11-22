'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Search, Check, X, ChevronDown, ChevronUp, Database, Sliders, CheckSquare, Square, Edit3 } from 'lucide-react';
import { getApiBase } from '@/config/api';

export interface CompanyDataItem {
  symbol: string;
  name: string;
  sector?: string;
  cap?: string;
  lot_size?: number;
  timeframes?: string[];
  has_data?: boolean;
}

interface CompanyDataDropdownProps {
  value: string; // Comma separated string e.g. "RELIANCE, TCS, HDFCBANK"
  onChange: (value: string) => void;
  disabled?: boolean;
}

// Fallback top liquid companies with data
const FALLBACK_COMPANIES: CompanyDataItem[] = [
  { symbol: 'RELIANCE', name: 'Reliance Industries Limited', sector: 'Energy & Petrochemicals', timeframes: ['15m', '1D'] },
  { symbol: 'TCS', name: 'Tata Consultancy Services Limited', sector: 'Information Technology', timeframes: ['15m', '1D'] },
  { symbol: 'HDFCBANK', name: 'HDFC Bank Limited', sector: 'Financial Services', timeframes: ['15m', '1D'] },
  { symbol: 'INFY', name: 'Infosys Limited', sector: 'Information Technology', timeframes: ['15m', '1D'] },
  { symbol: 'ICICIBANK', name: 'ICICI Bank Limited', sector: 'Financial Services', timeframes: ['15m', '1D'] },
  { symbol: 'SBIN', name: 'State Bank of India', sector: 'Financial Services', timeframes: ['15m', '1D'] },
  { symbol: 'BHARTIARTL', name: 'Bharti Airtel Limited', sector: 'Telecommunication', timeframes: ['15m', '1D'] },
  { symbol: 'KOTAKBANK', name: 'Kotak Mahindra Bank Limited', sector: 'Financial Services', timeframes: ['15m', '1D'] },
  { symbol: 'LT', name: 'Larsen & Toubro Limited', sector: 'Capital Goods & Infrastructure', timeframes: ['15m', '1D'] },
  { symbol: 'AXISBANK', name: 'Axis Bank Limited', sector: 'Financial Services', timeframes: ['15m', '1D'] },
  { symbol: 'BAJFINANCE', name: 'Bajaj Finance Limited', sector: 'Financial Services', timeframes: ['15m', '1D'] },
  { symbol: 'TATAMOTORS', name: 'Tata Motors Limited', sector: 'Automobile', timeframes: ['15m', '1D'] },
  { symbol: 'MARUTI', name: 'Maruti Suzuki India Limited', sector: 'Automobile', timeframes: ['15m', '1D'] },
  { symbol: 'SUNPHARMA', name: 'Sun Pharmaceutical Industries Limited', sector: 'Healthcare & Pharma', timeframes: ['15m', '1D'] },
  { symbol: 'NIFTY', name: 'NIFTY 50 Benchmark Index', sector: 'Benchmark Index', timeframes: ['15m', '1D'] },
  { symbol: 'BANKNIFTY', name: 'NIFTY Bank Index', sector: 'Benchmark Index', timeframes: ['15m', '1D'] },
];

export default function CompanyDataDropdown({ value, onChange, disabled = false }: CompanyDataDropdownProps) {
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [selectedSector, setSelectedSector] = useState<string>('ALL');
  const [availableCompanies, setAvailableCompanies] = useState<CompanyDataItem[]>(FALLBACK_COMPANIES);
  const [loading, setLoading] = useState<boolean>(true);
  const [isRawMode, setIsRawMode] = useState<boolean>(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Load available symbols with real historical data from backend
  useEffect(() => {
    let isMounted = true;
    async function loadSymbols() {
      try {
        const apiBase = getApiBase();
        const res = await fetch(`${apiBase}/api/backtest/available-symbols`);
        if (res.ok) {
          const data = await res.json();
          if (isMounted && data.symbols && Array.isArray(data.symbols) && data.symbols.length > 0) {
            setAvailableCompanies(data.symbols);
          }
        }
      } catch (err) {
        console.error('Failed to fetch available backtest symbols:', err);
      } finally {
        if (isMounted) setLoading(false);
      }
    }
    loadSymbols();
    return () => {
      isMounted = false;
    };
  }, []);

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

  // Extract unique sectors
  const sectors = useMemo(() => {
    const set = new Set<string>();
    availableCompanies.forEach((c) => {
      if (c.sector) set.add(c.sector);
    });
    return ['ALL', ...Array.from(set).sort()];
  }, [availableCompanies]);

  // Filtered companies based on search and sector
  const filteredCompanies = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return availableCompanies.filter((c) => {
      const matchQuery =
        !q ||
        c.symbol.toLowerCase().includes(q) ||
        (c.name && c.name.toLowerCase().includes(q)) ||
        (c.sector && c.sector.toLowerCase().includes(q));

      const matchSector = selectedSector === 'ALL' || c.sector === selectedSector;
      return matchQuery && matchSector;
    });
  }, [availableCompanies, searchTerm, selectedSector]);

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

  // Select all currently filtered companies
  const handleSelectAllFiltered = () => {
    const newSet = new Set(selectedSymbols);
    filteredCompanies.forEach((c) => newSet.add(c.symbol.toUpperCase()));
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
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <label style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 700, margin: 0 }}>
            SYMBOLS UNIVERSE ({selectedSymbols.length} Selected)
          </label>
          <span
            style={{
              fontSize: '0.64rem',
              background: '#ecfdf5',
              color: '#059669',
              border: '1px solid #a7f3d0',
              padding: '1px 6px',
              borderRadius: '4px',
              fontWeight: 700
            }}
          >
            ● {availableCompanies.length} with Authentic Data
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
              fontSize: '0.7rem',
              fontWeight: 600,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              padding: '2px 6px',
              borderRadius: '4px'
            }}
            title="Toggle between Interactive Company Dropdown and Raw Text input"
          >
            <Edit3 size={11} />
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
            minHeight: '42px',
            padding: '6px 10px',
            background: '#ffffff',
            border: isOpen ? '1.5px solid #2563eb' : '1px solid #cbd5e1',
            borderRadius: '8px',
            cursor: disabled ? 'not-allowed' : 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            boxShadow: isOpen ? '0 0 0 3px rgba(37, 99, 235, 0.1)' : '0 1px 2px rgba(0, 0, 0, 0.04)',
            transition: 'all 0.15s ease'
          }}
        >
          {/* Selected Badges Flow */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center', flex: 1 }}>
            {selectedSymbols.length === 0 ? (
              <span style={{ color: '#94a3b8', fontSize: '0.82rem' }}>
                Click to search and select companies for backtest...
              </span>
            ) : (
              selectedSymbols.map((sym) => {
                const comp = availableCompanies.find((c) => c.symbol === sym);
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
            <span style={{ fontSize: '0.7rem', fontWeight: 600, color: '#64748b' }}>
              {selectedSymbols.length}/{availableCompanies.length}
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
            padding: '12px',
            animation: 'fadeIn 0.15s ease-out'
          }}
        >
          {/* Search Bar */}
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
            <Search size={15} color="#64748b" style={{ flexShrink: 0 }} />
            <input
              ref={searchInputRef}
              type="text"
              placeholder={`Search ${availableCompanies.length} companies by symbol or name (e.g. RELIANCE, TCS, Bank)...`}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={{
                width: '100%',
                background: 'transparent',
                border: 'none',
                outline: 'none',
                color: '#0f172a',
                fontSize: '0.82rem',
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

          {/* Quick Filter Presets & Sector Filter */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '10px', flexWrap: 'wrap' }}>
            {/* Quick Actions */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <button
                type="button"
                onClick={handleSelectAllFiltered}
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
                Select All Filtered ({filteredCompanies.length})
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

            {/* Presets */}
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

          {/* Sector Pill Tabs */}
          <div
            style={{
              display: 'flex',
              gap: '4px',
              overflowX: 'auto',
              paddingBottom: '6px',
              marginBottom: '8px',
              borderBottom: '1px solid #f1f5f9'
            }}
          >
            {sectors.map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => setSelectedSector(sec)}
                style={{
                  whiteSpace: 'nowrap',
                  fontSize: '0.66rem',
                  fontWeight: selectedSector === sec ? 800 : 500,
                  padding: '3px 8px',
                  borderRadius: '4px',
                  border: selectedSector === sec ? '1px solid #2563eb' : '1px solid #e2e8f0',
                  background: selectedSector === sec ? '#2563eb' : '#f8fafc',
                  color: selectedSector === sec ? '#ffffff' : '#64748b',
                  cursor: 'pointer'
                }}
              >
                {sec}
              </button>
            ))}
          </div>

          {/* Companies List */}
          <div
            style={{
              maxHeight: '260px',
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: '4px',
              paddingRight: '4px'
            }}
          >
            {filteredCompanies.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '24px 12px', color: '#94a3b8', fontSize: '0.78rem' }}>
                No companies found matching &ldquo;{searchTerm}&rdquo;
              </div>
            ) : (
              filteredCompanies.map((comp) => {
                const isSelected = selectedSet.has(comp.symbol);
                return (
                  <div
                    key={comp.symbol}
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
                          {comp.sector && (
                            <span
                              style={{
                                fontSize: '0.62rem',
                                color: '#475569',
                                background: '#f1f5f9',
                                padding: '1px 5px',
                                borderRadius: '4px',
                                fontWeight: 600
                              }}
                            >
                              {comp.sector}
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

                    {/* Right: Authentic Data Badge */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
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
                      >
                        <span>●</span>
                        <span>{comp.timeframes ? comp.timeframes.slice(0, 3).join(', ') : '15m, 1D'}</span>
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Footer Bar */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginTop: '10px',
              paddingTop: '8px',
              borderTop: '1px solid #e2e8f0'
            }}
          >
            <span style={{ fontSize: '0.72rem', color: '#475569', fontWeight: 600 }}>
              {selectedSymbols.length} companies selected for backtest simulation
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
      )}
    </div>
  );
}
