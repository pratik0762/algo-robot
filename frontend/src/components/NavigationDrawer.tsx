'use client';

import React, { useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import {
  X,
  ArrowLeft,
  ChevronRight,
  Globe2,
  Building2,
  Landmark,
  TrendingUp,
  Cpu,
  Car,
  Zap,
  ArrowLeftRight,
  Newspaper,
  Boxes,
  Grid,
  SlidersHorizontal,
  ShieldCheck,
  Layers,
  Target,
  Activity,
  Database,
  HardDrive
} from 'lucide-react';
import { getApiBase } from '@/config/api';

export interface NavHubItem {
  id: string;
  name: string;
  subtitle: string;
  exchange: string;
  count: number;
  icon: any;
  badge: string;
  color: string;
  gradient: string;
}

export const NAV_HUBS: NavHubItem[] = [
  {
    id: 'nifty50',
    name: 'NIFTY 50 FINANCIAL HUB',
    subtitle: 'National Stock Exchange of India (NSE) Benchmark Index',
    exchange: 'NSE',
    count: 50,
    icon: Building2,
    badge: 'Flagship 50',
    color: '#2563eb',
    gradient: 'linear-gradient(135deg, #1d4ed8 0%, #2563eb 100%)'
  },
  {
    id: 'sensex',
    name: 'SENSEX FINANCIAL HUB',
    subtitle: 'Bombay Stock Exchange (BSE) 30 Blue-Chip Giants',
    exchange: 'BSE',
    count: 30,
    icon: Landmark,
    badge: 'Sensex 30',
    color: '#f59e0b',
    gradient: 'linear-gradient(135deg, #d97706 0%, #f59e0b 100%)'
  },
  {
    id: 'bank',
    name: 'NIFTY BANK FINANCIAL HUB',
    subtitle: 'Top Public & Private Banking Powerhouses',
    exchange: 'NSE',
    count: 12,
    icon: TrendingUp,
    badge: 'Banking Index',
    color: '#10b981',
    gradient: 'linear-gradient(135deg, #059669 0%, #10b981 100%)'
  },
  {
    id: 'it',
    name: 'NIFTY IT FINANCIAL HUB',
    subtitle: 'Global Technology, Cloud & AI Leaders',
    exchange: 'NSE',
    count: 10,
    icon: Cpu,
    badge: 'Tech Index',
    color: '#38bdf8',
    gradient: 'linear-gradient(135deg, #0284c7 0%, #38bdf8 100%)'
  },
  {
    id: 'auto',
    name: 'NIFTY AUTO FINANCIAL HUB',
    subtitle: 'Passenger Cars, Commercial Vehicles & 2-Wheelers',
    exchange: 'NSE',
    count: 8,
    icon: Car,
    badge: 'Automotive Index',
    color: '#ec4899',
    gradient: 'linear-gradient(135deg, #db2777 0%, #ec4899 100%)'
  },
  {
    id: 'energy',
    name: 'NIFTY ENERGY FINANCIAL HUB',
    subtitle: 'Hydrocarbons, Gas, Power & Renewable Utilities',
    exchange: 'NSE',
    count: 8,
    icon: Zap,
    badge: 'Energy Index',
    color: '#eab308',
    gradient: 'linear-gradient(135deg, #ca8a04 0%, #eab308 100%)'
  },
  {
    id: 'fmcg',
    name: 'NIFTY FMCG FINANCIAL HUB',
    subtitle: 'Consumer Staples, Foods & Personal Care Giants',
    exchange: 'NSE',
    count: 5,
    icon: Building2,
    badge: 'FMCG Index',
    color: '#a855f7',
    gradient: 'linear-gradient(135deg, #7e22ce 0%, #a855f7 100%)'
  },
  {
    id: 'pharma',
    name: 'NIFTY PHARMA FINANCIAL HUB',
    subtitle: 'Pharmaceuticals, Biotech & Healthcare Leaders',
    exchange: 'NSE',
    count: 4,
    icon: Globe2,
    badge: 'Pharma Index',
    color: '#06b6d4',
    gradient: 'linear-gradient(135deg, #0891b2 0%, #06b6d4 100%)'
  },
  {
    id: 'metal',
    name: 'NIFTY METAL FINANCIAL HUB',
    subtitle: 'Steel, Aluminium, Mining & Non-Ferrous Metals',
    exchange: 'NSE',
    count: 4,
    icon: Landmark,
    badge: 'Metal Index',
    color: '#f97316',
    gradient: 'linear-gradient(135deg, #c2410c 0%, #f97316 100%)'
  },
  {
    id: 'financial',
    name: 'NIFTY FINANCIAL SERVICES (FINNIFTY)',
    subtitle: 'Banks, NBFCs, Insurance & Housing Finance',
    exchange: 'NSE',
    count: 14,
    icon: TrendingUp,
    badge: 'Fin Services',
    color: '#14b8a6',
    gradient: 'linear-gradient(135deg, #0f766e 0%, #14b8a6 100%)'
  }
];

export interface PortalItem {
  id: string;
  name: string;
  route: string;
  icon: React.ComponentType<{ size?: number; color?: string }>;
  color: string;
  prefetchEndpoint?: string;
  cacheKey?: string;
}

export const PORTALS: PortalItem[] = [
  {
    id: 'financial-hub',
    name: 'FINANCIAL HUB',
    route: '/',
    icon: Building2,
    color: '#2563eb'
  },
  {
    id: 'fii-dii',
    name: 'FII / DII INSTITUTIONAL DATA',
    route: '/fii-dii',
    icon: ArrowLeftRight,
    color: '#10b981',
    prefetchEndpoint: '/api/fii-dii',
    cacheKey: 'fii_dii_cache'
  },
  {
    id: 'news',
    name: 'MARKET & COMPANY NEWS',
    route: '/news',
    icon: Newspaper,
    color: '#f59e0b',
    prefetchEndpoint: '/api/news',
    cacheKey: 'news_cache'
  },
  {
    id: 'deals',
    name: 'MARKET DEAL',
    route: '/deals',
    icon: Boxes,
    color: '#8b5cf6',
    prefetchEndpoint: '/api/deals',
    cacheKey: 'deals_cache_v3'
  },
  {
    id: '52-week',
    name: '52-WEEK HIGH & LOW',
    route: '/52-week',
    icon: TrendingUp,
    color: '#10b981',
    prefetchEndpoint: '/api/52-week',
    cacheKey: 'week52_cache'
  },
  {
    id: 'chart-hub',
    name: 'NSE MARKET HEAT MAP',
    route: '/chart',
    icon: Grid,
    color: '#06b6d4',
    prefetchEndpoint: '/api/heatmap'
  },
  {
    id: 'signals',
    name: 'TRADE SIGNALS',
    route: '/signals',
    icon: Zap,
    color: '#f97316',
    prefetchEndpoint: '/api/trade-signals'
  },
  {
    id: 'strategy',
    name: 'STRATEGY',
    route: '/strategy',
    icon: SlidersHorizontal,
    color: '#6366f1',
    prefetchEndpoint: '/api/trade-signals/strategies'
  },
  {
    id: 'broker',
    name: 'BROKER',
    route: '/broker',
    icon: ShieldCheck,
    color: '#14b8a6',
    prefetchEndpoint: '/api/brokers/status'
  },
  {
    id: 'option-chain',
    name: 'OPTION CHAIN',
    route: '/option-chain',
    icon: Layers,
    color: '#a855f7',
    prefetchEndpoint: '/api/options/instruments'
  },
  {
    id: 'heatmap',
    name: 'MARKET HEATMAP',
    route: '/heatmap',
    icon: Grid,
    color: '#0ea5e9',
    prefetchEndpoint: '/api/heatmap/data?exchange=ALL&limit=100'
  },
  {
    id: 'order-block',
    name: 'ORDER-BLOCK',
    route: '/order-block',
    icon: Target,
    color: '#ea580c',
    prefetchEndpoint: '/api/order-block/scan'
  },
  {
    id: 'terminal-chart',
    name: 'TRADING TERMINAL',
    route: '/chart',
    icon: Zap,
    color: '#2563eb'
  },
  {
    id: 'terminal',
    name: 'TRADING TERMINAL',
    route: '/terminal',
    icon: Zap,
    color: '#3b82f6'
  },
  {
    id: 'companies',
    name: 'ALL LISTED COMPANIES',
    route: '/companies',
    icon: Building2,
    color: '#10b981'
  },
  {
    id: 'data-center',
    name: 'MARKET DATA CENTER',
    route: '/data-center',
    icon: Database,
    color: '#d946ef'
  },
  {
    id: 'historical-data',
    name: 'HISTORICAL DATA CENTER',
    route: '/historical-data',
    icon: HardDrive,
    color: '#0284c7'
  }
];

interface NavigationDrawerProps {
  isOpen?: boolean;
  onClose: () => void;
  activeHub?: string;
  onSelectHub?: (hubId: string) => void;
}

export default function NavigationDrawer({
  isOpen = true,
  onClose,
  activeHub,
  onSelectHub
}: NavigationDrawerProps) {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };

    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleNavigate = (portal: PortalItem) => {
    if (portal.route === '/' && onSelectHub) {
      onSelectHub('nifty50');
    }
    onClose();
    if (pathname !== portal.route) {
      router.push(portal.route);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handlePrefetch = (portal: PortalItem) => {
    if (!portal.prefetchEndpoint) return;
    try {
      fetch(`${getApiBase()}${portal.prefetchEndpoint}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d && portal.cacheKey) {
            try {
              sessionStorage.setItem(portal.cacheKey, JSON.stringify(d));
            } catch (_) {}
          }
        })
        .catch(() => {});
    } catch (_) {}
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.4)',
        backdropFilter: 'blur(4px)',
        WebkitBackdropFilter: 'blur(4px)',
        zIndex: 1000,
        display: 'flex',
        justifyContent: 'flex-start',
        alignItems: 'stretch',
        animation: 'fadeIn 0.2s ease-out'
      }}
      onClick={onClose}
    >
      <nav
        onClick={(e) => e.stopPropagation()}
        role="navigation"
        aria-label="Platform Hub Navigation"
        style={{
          width: '360px',
          maxWidth: '85vw',
          height: '100vh',
          backgroundColor: '#ffffff',
          borderRight: '1px solid #e2e8f0',
          boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.05)',
          display: 'flex',
          flexDirection: 'column',
          boxSizing: 'border-box',
          overflow: 'hidden'
        }}
      >
        {/* Drawer Header - Exact match to screenshot */}
        <div
          style={{
            padding: '16px 20px',
            borderBottom: '1px solid #f1f5f9',
            backgroundColor: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexShrink: 0
          }}
        >
          {/* Left: Round Blue Icon + Title */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '50%',
                backgroundColor: '#2563eb',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#ffffff',
                boxShadow: '0 2px 6px rgba(37, 99, 235, 0.3)',
                flexShrink: 0
              }}
            >
              <Globe2 size={16} color="#ffffff" />
            </div>

            <h2
              style={{
                fontSize: '13px',
                fontWeight: 800,
                letterSpacing: '0.02em',
                color: '#0f172a',
                margin: 0,
                whiteSpace: 'nowrap'
              }}
            >
              MARKET HUBS NAVIGATOR
            </h2>
          </div>

          {/* Right: Square action buttons (Back Arrow and Close X) */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <button
              onClick={onClose}
              style={{
                width: '28px',
                height: '28px',
                borderRadius: '6px',
                border: '1px solid #e2e8f0',
                backgroundColor: '#ffffff',
                color: '#64748b',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                transition: 'all 0.15s ease'
              }}
              title="Back"
            >
              <ArrowLeft size={14} />
            </button>
            <button
              onClick={onClose}
              style={{
                width: '28px',
                height: '28px',
                borderRadius: '6px',
                border: '1px solid #e2e8f0',
                backgroundColor: '#ffffff',
                color: '#64748b',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                transition: 'all 0.15s ease'
              }}
              title="Close"
            >
              <X size={14} />
            </button>
          </div>
        </div>

        {/* Drawer Body - Scrollable list */}
        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: '16px 16px 32px 16px',
            backgroundColor: '#ffffff',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
            boxSizing: 'border-box'
          }}
        >
          {/* Subheader: AVAILABLE MARKET PORTALS */}
          <div
            style={{
              fontSize: '11px',
              fontWeight: 700,
              color: '#64748b',
              letterSpacing: '0.05em',
              textTransform: 'uppercase',
              marginBottom: '4px',
              paddingLeft: '4px'
            }}
          >
            AVAILABLE MARKET PORTALS
          </div>

          {/* List of 17 Portals Matching Screenshot */}
          {PORTALS.map((portal, idx) => {
            const Icon = portal.icon;
            const isActive = portal.route === '/'
              ? pathname === '/'
              : (pathname === portal.route && (idx !== 12 || pathname !== '/chart'));

            return (
              <div
                key={portal.id + idx}
                onClick={() => handleNavigate(portal)}
                onMouseEnter={() => handlePrefetch(portal)}
                style={{
                  backgroundColor: '#ffffff',
                  border: isActive ? '1.5px solid #2563eb' : '1px solid #e2e8f0',
                  borderRadius: '12px',
                  padding: '9px 14px',
                  minHeight: '48px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  boxShadow: isActive ? '0 0 0 1px #2563eb' : '0 1px 2px rgba(0, 0, 0, 0.02)',
                  transition: 'all 0.15s ease',
                  boxSizing: 'border-box',
                  width: '100%'
                }}
              >
                {/* Left Part: Colored Icon Badge + Portal Name + ACTIVE Badge */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0, flex: 1 }}>
                  <div
                    style={{
                      width: '32px',
                      height: '32px',
                      borderRadius: '8px',
                      backgroundColor: portal.color,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#ffffff',
                      flexShrink: 0
                    }}
                  >
                    <Icon size={16} />
                  </div>

                  <span
                    style={{
                      fontSize: '12.5px',
                      fontWeight: 800,
                      color: '#0f172a',
                      letterSpacing: '0.02em',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis'
                    }}
                  >
                    {portal.name}
                  </span>

                  {isActive && (
                    <span
                      style={{
                        padding: '2px 8px',
                        borderRadius: '9999px',
                        fontSize: '10px',
                        fontWeight: 800,
                        backgroundColor: '#eff6ff',
                        color: '#2563eb',
                        letterSpacing: '0.04em',
                        flexShrink: 0
                      }}
                    >
                      ACTIVE
                    </span>
                  )}
                </div>

                {/* Right Part: Matching Color Chevron */}
                <ChevronRight size={15} color={portal.color} style={{ flexShrink: 0, marginLeft: '8px' }} />
              </div>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
