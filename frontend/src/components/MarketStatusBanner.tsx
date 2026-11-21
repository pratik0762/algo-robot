'use client';

import React, { useState, useEffect } from 'react';
import {
  AlertTriangle,
  Clock,
  Calendar,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
  Info,
  CheckCircle2
} from 'lucide-react';
import { getApiBase } from '@/config/api';

export interface MarketStatusDetail {
  is_open: boolean;
  status: string;
  market_state: string;
  badge: string;
  headline: string;
  reason_category: string;
  reason: string;
  detailed_explanation: string;
  next_session: string;
  trading_hours: string;
  holiday_name?: string;
  holiday_desc?: string;
  current_time_ist?: string;
  exchange: string;
  settlement_note?: string;
}

interface MarketStatusBannerProps {
  statusDetail?: MarketStatusDetail | null;
  compact?: boolean;
}

export default function MarketStatusBanner({ statusDetail: propDetail, compact = false }: MarketStatusBannerProps) {
  const [detail, setDetail] = useState<MarketStatusDetail | null>(propDetail || null);
  const [isExpanded, setIsExpanded] = useState<boolean>(false);

  useEffect(() => {
    if (propDetail) {
      setDetail(propDetail);
      return;
    }

    const fetchStatus = async () => {
      try {
        const apiBase = getApiBase();
        const res = await fetch(`${apiBase}/api/market-status`);
        if (res.ok) {
          const json = await res.json();
          setDetail(json);
        }
      } catch (e) {
        console.warn('Market status waiting for backend on port 8000:', e);
      }
    };

    fetchStatus();
    const interval = setInterval(fetchStatus, 30000);
    return () => clearInterval(interval);
  }, [propDetail]);

  if (!detail || detail.is_open) return null;

  if (compact) {
    return (
      <div
        style={{
          background: '#f8fafc',
          borderBottom: '1px solid #e2e8f0',
          padding: '6px 24px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          fontSize: '12px',
          color: '#0f172a',
          gap: '12px',
          flexWrap: 'wrap',
          boxSizing: 'border-box'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
          <span
            style={{
              width: '8px',
              height: '8px',
              borderRadius: '50%',
              background: '#ef4444',
              display: 'inline-block',
              flexShrink: 0
            }}
          />
          <strong style={{ color: '#0f172a', fontWeight: 700 }}>{detail.badge}:</strong>
          <span style={{ color: '#475569' }}>{detail.reason}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: '#d97706', flexShrink: 0, fontWeight: 600 }}>
          <Clock size={13} color="#d97706" />
          <span>Next Open: <strong>{detail.next_session}</strong></span>
        </div>
      </div>
    );
  }

  return (
    <div
      style={{
        background: '#fffbeb',
        border: '1px solid #fef3c7',
        borderRadius: '12px',
        padding: '16px 20px',
        marginBottom: '20px',
        boxShadow: '0 1px 3px rgba(0, 0, 0, 0.03)',
        position: 'relative',
        overflow: 'hidden',
        boxSizing: 'border-box'
      }}
    >
      {/* Top Banner Row matching screenshot */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '16px'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px', minWidth: 0, flex: 1 }}>
          <div
            style={{
              width: '40px',
              height: '40px',
              borderRadius: '10px',
              background: '#fee2e2',
              border: '1px solid #fecaca',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#ef4444',
              flexShrink: 0
            }}
          >
            <AlertTriangle size={20} />
          </div>

          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '3px' }}>
              <span
                style={{
                  fontSize: '11px',
                  fontWeight: 800,
                  letterSpacing: '0.04em',
                  textTransform: 'uppercase',
                  padding: '2px 8px',
                  borderRadius: '6px',
                  background: '#fef3c7',
                  border: '1px solid #fde68a',
                  color: '#92400e'
                }}
              >
                {detail.badge}
              </span>

              <h2
                style={{
                  fontSize: '15px',
                  fontWeight: 800,
                  color: '#0f172a',
                  margin: 0,
                  letterSpacing: '-0.01em'
                }}
              >
                {detail.headline}
              </h2>
            </div>

            <p
              style={{
                fontSize: '12.5px',
                color: '#475569',
                margin: 0,
                lineHeight: 1.4
              }}
            >
              {detail.reason}
            </p>
          </div>
        </div>

        {/* Next Session Box & Details Toggle */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexShrink: 0 }}>
          <div
            style={{
              textAlign: 'right'
            }}
          >
            <div style={{ fontSize: '10px', color: '#64748b', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.04em' }}>
              Next Trading Session
            </div>
            <div style={{ fontSize: '13px', color: '#0369a1', fontWeight: 700 }}>
              {detail.next_session}
            </div>
          </div>

          <button
            onClick={() => setIsExpanded(!isExpanded)}
            style={{
              background: '#ffffff',
              border: '1px solid #cbd5e1',
              borderRadius: '6px',
              color: '#475569',
              padding: '5px 12px',
              fontSize: '12px',
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              cursor: 'pointer'
            }}
            title="Toggle closure details"
          >
            <span>{isExpanded ? 'Less' : 'Details'}</span>
            {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>
        </div>
      </div>

      {/* Expanded Accordion Details */}
      {isExpanded && (
        <div
          style={{
            marginTop: '16px',
            paddingTop: '16px',
            borderTop: '1px solid #fde68a',
            fontSize: '12px',
            color: '#334155',
            lineHeight: 1.6
          }}
        >
          <div style={{ marginBottom: '8px' }}>
            <strong>Authentic Schedule:</strong> Regular NSE/BSE trading hours are Monday to Friday, 09:15 AM to 03:30 PM IST.
          </div>
          <div>
            <strong>GIFT NIFTY Dual Session:</strong> Operates 06:30 AM to 15:40 PM & 16:35 PM to 02:45 AM IST on trading days.
          </div>
        </div>
      )}
    </div>
  );
}
