'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Zap,
  Activity,
  DollarSign,
  Lock,
  ArrowRight,
  RefreshCw,
  Sliders,
  Send,
  WifiOff
} from 'lucide-react';
import { getApiBase } from '@/config/api';

interface BrokerProfile {
  broker: string;
  client_id: string;
  user_name: string;
  email: string;
  broker_status: string;
  exchanges: string[];
  products: string[];
}

interface BrokerFunds {
  available_cash: number;
  collateral: number;
  used_margin: number;
  total_balance: number;
  equity_margin: number;
}

interface BrokerCard {
  id: string;
  name: string;
  client_id: string;
  is_active: boolean;
  is_connected: boolean;
  funds: BrokerFunds;
  profile: BrokerProfile;
  last_auth: string | null;
}

export default function LiveBrokerDesk() {
  const [activeBroker, setActiveBroker] = useState<string>('PAPER_TRADING');
  const [brokers, setBrokers] = useState<BrokerCard[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [switching, setSwitching] = useState<boolean>(false);
  const [positions, setPositions] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);

  // Selected broker for credentials modal/form
  const [selectedBrokerForAuth, setSelectedBrokerForAuth] = useState<string>('ZERODHA');
  const [apiKey, setApiKey] = useState<string>('');
  const [apiSecret, setApiSecret] = useState<string>('');
  const [clientId, setClientId] = useState<string>('');
  const [totpSecret, setTotpSecret] = useState<string>('');
  const [authMsg, setAuthMsg] = useState<string | null>(null);

  // Dedicated Paytm Money state
  const [paytmStatus, setPaytmStatus] = useState<any>(null);
  const [paytmAuthFlowState, setPaytmAuthFlowState] = useState<string>('DISCONNECTED');

  const fetchPaytmStatus = useCallback(async () => {
    try {
      const res = await fetch(`${getApiBase()}/api/brokers/paytm/status`);
      if (res.ok) {
        const d = await res.json();
        setPaytmStatus(d);
        if (d.is_connected || d.session_active) {
          setPaytmAuthFlowState('CONNECTED');
        } else if (paytmAuthFlowState !== 'AUTHENTICATION_PENDING') {
          setPaytmAuthFlowState('DISCONNECTED');
        }
      }
    } catch (e) {
      console.error('Failed to load Paytm status:', e);
    }
  }, [paytmAuthFlowState]);

  const fetchBrokersStatus = useCallback(async () => {
    try {
      const res = await fetch(`${getApiBase()}/api/brokers/status`);
      const data = await res.json();
      if (res.ok) {
        setActiveBroker(data.active_broker);
        setBrokers(data.brokers || []);
      }
    } catch (e) {
      console.error('Failed to load broker status:', e);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchActivePositionsAndOrders = useCallback(async () => {
    try {
      const res = await fetch(`${getApiBase()}/api/brokers/positions-and-orders`);
      const data = await res.json();
      if (res.ok) {
        setPositions(data.positions || []);
        setOrders(data.orders || []);
      }
    } catch (e) {
      console.error('Failed to load positions:', e);
    }
  }, []);

  useEffect(() => {
    fetchBrokersStatus();
    fetchActivePositionsAndOrders();
    fetchPaytmStatus();
  }, [fetchBrokersStatus, fetchActivePositionsAndOrders, fetchPaytmStatus]);

  useEffect(() => {
    const handleAuthMessage = (event: MessageEvent) => {
      if (event.data?.type === 'PAYTM_AUTH_SUCCESS') {
        setPaytmAuthFlowState('LOGIN_SUCCESSFUL');
        setAuthMsg('Login Successful: Paytm Money OAuth completed! Session active and vaulted in PostgreSQL.');
        fetchBrokersStatus();
        fetchPaytmStatus();
        setTimeout(() => setPaytmAuthFlowState('CONNECTED'), 3000);
      }
    };
    window.addEventListener('message', handleAuthMessage);
    return () => window.removeEventListener('message', handleAuthMessage);
  }, [fetchBrokersStatus, fetchPaytmStatus]);

  const handleConnectPaytm = async () => {
    try {
      setPaytmAuthFlowState('AUTHENTICATION_PENDING');
      setAuthMsg('Generating secure one-time OAuth state with CSRF protection...');
      const res = await fetch(`${getApiBase()}/api/brokers/paytm/connect`, { method: 'POST' });
      const data = await res.json();
      if (res.ok && data.login_url) {
        const width = 600;
        const height = 740;
        const left = typeof window !== 'undefined' ? window.screen.width / 2 - width / 2 : 100;
        const top = typeof window !== 'undefined' ? window.screen.height / 2 - height / 2 : 100;
        const popup = window.open(
          data.login_url,
          'PaytmMoneyAuth',
          `width=${width},height=${height},top=${top},left=${left},resizable=yes,scrollbars=yes,status=yes`
        );
        const pollTimer = setInterval(() => {
          if (popup && popup.closed) {
            clearInterval(pollTimer);
            fetchPaytmStatus();
            fetchBrokersStatus();
          }
        }, 1200);
      } else {
        setPaytmAuthFlowState('AUTHENTICATION_FAILED');
        setAuthMsg(`Authentication Failed: ${data.detail || 'Could not generate login URL'}`);
      }
    } catch (e: any) {
      setPaytmAuthFlowState('AUTHENTICATION_FAILED');
      setAuthMsg(`Authentication Failed: ${e.message}`);
    }
  };

  const handleDisconnectPaytm = async () => {
    try {
      setAuthMsg('Disconnecting Paytm Money session...');
      const res = await fetch(`${getApiBase()}/api/brokers/paytm/disconnect`, { method: 'POST' });
      if (res.ok) {
        setPaytmAuthFlowState('DISCONNECTED');
        setAuthMsg('Disconnected: Paytm Money session terminated and tokens cleared.');
        fetchPaytmStatus();
        fetchBrokersStatus();
      } else {
        const d = await res.json();
        setAuthMsg(`Disconnect failed: ${d.detail || 'Error'}`);
      }
    } catch (e: any) {
      setAuthMsg(`Disconnect error: ${e.message}`);
    }
  };

  const handleSwitchActiveBroker = async (brokerId: string) => {
    setSwitching(true);
    try {
      const res = await fetch(`${getApiBase()}/api/brokers/active`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ broker_id: brokerId })
      });
      const data = await res.json();
      if (res.ok) {
        setActiveBroker(brokerId);
        fetchBrokersStatus();
        fetchActivePositionsAndOrders();
      }
    } catch (e: any) {
      alert(`Failed to switch broker: ${e.message}`);
    } finally {
      setSwitching(false);
    }
  };

  const handleAuthenticate = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthMsg(null);
    try {
      const res = await fetch(`${getApiBase()}/api/brokers/authenticate/${selectedBrokerForAuth}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          api_key: apiKey,
          api_secret: apiSecret,
          client_id: clientId,
          totp_secret: totpSecret
        })
      });
      const data = await res.json();
      if (res.ok) {
        setAuthMsg(`Success: ${data.message}`);
        fetchBrokersStatus();
      } else {
        setAuthMsg(`Error: ${data.detail || 'Authentication failed'}`);
      }
    } catch (err: any) {
      setAuthMsg(`Error: ${err.message}`);
    }
  };

  const currentBrokerMeta = brokers.find((b) => b.id === activeBroker) || brokers[0];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Active Broker Switcher Banner */}
      <div
        style={{
          padding: '24px',
          background: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: '12px',
          boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '18px', flexWrap: 'wrap', gap: '10px' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <ShieldCheck size={22} color="#059669" />
              Live Broker API Integration Hub
            </h3>
            <p style={{ margin: '4px 0 0 0', fontSize: '0.84rem', color: '#64748b' }}>
              Unified OMS/RMS order routing bridge supporting Paytm Money, Zerodha Kite, Angel One, Dhan, and Upstox with TOTP &amp; OAuth automation.
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b' }}>ACTIVE EXECUTION DESTINATION:</span>
            <span
              style={{
                padding: '6px 12px',
                fontSize: '0.74rem',
                fontWeight: 800,
                borderRadius: '6px',
                background: activeBroker === 'PAPER_TRADING' ? '#eff6ff' : '#ecfdf5',
                border: activeBroker === 'PAPER_TRADING' ? '1px solid #bfdbfe' : '1px solid #a7f3d0',
                color: activeBroker === 'PAPER_TRADING' ? '#2563eb' : '#059669'
              }}
            >
              {activeBroker === 'PAPER_TRADING' ? 'SIMULATED PAPER TRADING' : `LIVE BROKER: ${activeBroker}`}
            </span>
          </div>
        </div>

        {/* Broker Destination Selector Grid */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
          {/* Paper Trading Option */}
          <div
            onClick={() => handleSwitchActiveBroker('PAPER_TRADING')}
            style={{
              padding: '16px',
              borderRadius: '10px',
              cursor: 'pointer',
              border: activeBroker === 'PAPER_TRADING' ? '2px solid #2563eb' : '1px solid #e2e8f0',
              background: activeBroker === 'PAPER_TRADING' ? '#eff6ff' : '#f8fafc',
              boxShadow: activeBroker === 'PAPER_TRADING' ? '0 0 0 1px #2563eb' : 'none',
              transition: 'all 0.15s ease'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <b style={{ fontSize: '0.92rem', color: activeBroker === 'PAPER_TRADING' ? '#1d4ed8' : '#0f172a' }}>Virtual Paper Desk</b>
              {activeBroker === 'PAPER_TRADING' && <CheckCircle2 size={18} color="#2563eb" />}
            </div>
            <div style={{ fontSize: '0.76rem', color: '#64748b', marginTop: '6px' }}>
              Zero real financial risk. Trades filled in simulated real-time market.
            </div>
          </div>

          {/* Connected Real Brokers */}
          {brokers.map((b) => (
            <div
              key={b.id}
              onClick={() => handleSwitchActiveBroker(b.id)}
              style={{
                padding: '16px',
                borderRadius: '10px',
                cursor: 'pointer',
                border: activeBroker === b.id ? '2px solid #059669' : '1px solid #e2e8f0',
                background: activeBroker === b.id ? '#ecfdf5' : '#f8fafc',
                boxShadow: activeBroker === b.id ? '0 0 0 1px #059669' : 'none',
                transition: 'all 0.15s ease'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <b style={{ fontSize: '0.92rem', color: activeBroker === b.id ? '#065f46' : '#0f172a' }}>{b.name}</b>
                {activeBroker === b.id && <CheckCircle2 size={18} color="#059669" />}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '6px' }}>
                <span style={{ fontSize: '0.75rem', color: '#64748b' }}>ID: {b.client_id}</span>
                <span
                  style={{
                    fontSize: '0.65rem',
                    fontWeight: 700,
                    padding: '2px 6px',
                    borderRadius: '4px',
                    background: '#ecfdf5',
                    border: '1px solid #a7f3d0',
                    color: '#059669'
                  }}
                >
                  READY
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Active Broker Funds & Limits */}
      {currentBrokerMeta && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px' }}>
          <div style={{ padding: '18px', background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '12px', boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)' }}>
            <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Available Cash Margin</span>
            <div style={{ fontSize: '1.35rem', fontWeight: 900, color: '#0284c7', marginTop: '4px' }}>
              ₹{currentBrokerMeta.funds.available_cash.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
            <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '4px' }}>
              {currentBrokerMeta.name} Demat Pool
            </div>
          </div>

          <div style={{ padding: '18px', background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '12px', boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)' }}>
            <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Collateral Margin</span>
            <div style={{ fontSize: '1.35rem', fontWeight: 900, color: '#059669', marginTop: '4px' }}>
              ₹{currentBrokerMeta.funds.collateral.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
            <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '4px' }}>
              Pledged Shares &amp; Liquid ETFs
            </div>
          </div>

          <div style={{ padding: '18px', background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '12px', boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)' }}>
            <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Used Margin</span>
            <div style={{ fontSize: '1.35rem', fontWeight: 900, color: '#d97706', marginTop: '4px' }}>
              ₹{currentBrokerMeta.funds.used_margin.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
            <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '4px' }}>
              Allocated across active orders
            </div>
          </div>

          <div style={{ padding: '18px', background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '12px', boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)' }}>
            <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Total Portfolio Net Worth</span>
            <div style={{ fontSize: '1.35rem', fontWeight: 900, color: '#0f172a', marginTop: '4px' }}>
              ₹{currentBrokerMeta.funds.total_balance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
            <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '4px' }}>
              Cash + Collateral Equity
            </div>
          </div>
        </div>
      )}

      {/* Main Split: Broker Live Order Book & Credentials Setup */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '20px' }}>
        {/* Open Positions from Active Broker */}
        <div style={{ padding: '24px', background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '12px', boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
            <h4 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Activity size={18} color="#059669" />
              Active Broker Open Positions ({positions.length})
            </h4>
            <button
              onClick={fetchActivePositionsAndOrders}
              className="btn btn-secondary"
              style={{ padding: '6px 10px', fontSize: '0.75rem', border: '1px solid #cbd5e1' }}
            >
              <RefreshCw size={13} />
            </button>
          </div>

          {positions.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {positions.map((pos, idx) => (
                <div
                  key={idx}
                  style={{
                    padding: '12px 14px',
                    borderRadius: '8px',
                    background: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between'
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <b style={{ color: '#0f172a' }}>{pos.symbol}</b>
                      <span
                        style={{
                          fontSize: '0.65rem',
                          fontWeight: 700,
                          padding: '2px 6px',
                          borderRadius: '4px',
                          background: '#eff6ff',
                          border: '1px solid #bfdbfe',
                          color: '#2563eb'
                        }}
                      >
                        {pos.product || 'MIS'}
                      </span>
                      <span style={{ fontSize: '0.75rem', color: '#64748b' }}>{pos.quantity} Qty</span>
                    </div>
                    <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '2px' }}>
                      Buy: ₹{pos.buy_price} | LTP: ₹{pos.last_price}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontWeight: 800, color: (pos.pnl || pos.m2m || 0) >= 0 ? '#059669' : '#dc2626' }}>
                      {(pos.pnl || pos.m2m || 0) >= 0 ? '+' : ''}₹{(pos.pnl || pos.m2m || 0).toFixed(2)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ padding: '36px', textAlign: 'center', color: '#64748b', fontSize: '0.85rem', background: '#f8fafc', borderRadius: '8px', border: '1px dashed #cbd5e1' }}>
              No open positions currently reported by {activeBroker}.
            </div>
          )}
        </div>

        {/* Broker Credentials & Auth Form */}
        <div style={{ padding: '24px', background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '12px', boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)' }}>
          <h4 style={{ margin: '0 0 16px 0', fontSize: '1rem', fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Lock size={18} color="#0284c7" />
            Connect / Update Broker Credentials
          </h4>

          {authMsg && (
            <div
              style={{
                padding: '10px 14px',
                background: authMsg.startsWith('Success') || authMsg.startsWith('Login Successful') ? '#ecfdf5' : '#fef2f2',
                border: `1px solid ${authMsg.startsWith('Success') || authMsg.startsWith('Login Successful') ? '#a7f3d0' : '#fecaca'}`,
                borderRadius: '8px',
                color: authMsg.startsWith('Success') || authMsg.startsWith('Login Successful') ? '#065f46' : '#991b1b',
                fontSize: '0.80rem',
                marginBottom: '14px',
                fontWeight: 600
              }}
            >
              {authMsg}
            </div>
          )}

          <form onSubmit={handleAuthenticate} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div>
              <label style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b' }}>SELECT BROKER</label>
              <select
                value={selectedBrokerForAuth}
                onChange={(e) => setSelectedBrokerForAuth(e.target.value)}
                style={{
                  width: '100%',
                  marginTop: '6px',
                  padding: '10px 12px',
                  border: '1px solid #cbd5e1',
                  borderRadius: '8px',
                  background: '#ffffff',
                  color: '#0f172a',
                  fontSize: '0.85rem',
                  outline: 'none'
                }}
              >
                <option value="PAYTM_MONEY">Paytm Money Open API (Primary Data &amp; Execution)</option>
                <option value="ZERODHA">Zerodha Kite Connect v3</option>
                <option value="ANGEL_ONE">Angel One SmartAPI</option>
                <option value="DHAN">Dhan HQ v2</option>
                <option value="UPSTOX">Upstox API v2</option>
              </select>
            </div>

            {selectedBrokerForAuth === 'PAYTM_MONEY' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', padding: '18px', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <div style={{
                      width: '10px',
                      height: '10px',
                      borderRadius: '50%',
                      background:
                        paytmAuthFlowState === 'CONNECTED' || paytmAuthFlowState === 'LOGIN_SUCCESSFUL'
                          ? '#059669'
                          : paytmAuthFlowState === 'AUTHENTICATION_PENDING'
                          ? '#d97706'
                          : paytmAuthFlowState === 'AUTHENTICATION_FAILED'
                          ? '#dc2626'
                          : '#94a3b8'
                    }} />
                    <span style={{ fontSize: '0.85rem', fontWeight: 800, color: '#0f172a' }}>
                      Paytm Money Official SDK (pyPMClient)
                    </span>
                  </div>
                  <span style={{
                    fontSize: '0.72rem',
                    fontWeight: 800,
                    padding: '3px 10px',
                    borderRadius: '6px',
                    background:
                      paytmAuthFlowState === 'CONNECTED'
                        ? '#ecfdf5'
                        : paytmAuthFlowState === 'LOGIN_SUCCESSFUL'
                        ? '#ecfdf5'
                        : paytmAuthFlowState === 'AUTHENTICATION_PENDING'
                        ? '#fffbeb'
                        : paytmAuthFlowState === 'AUTHENTICATION_FAILED'
                        ? '#fef2f2'
                        : '#f1f5f9',
                    border:
                      paytmAuthFlowState === 'CONNECTED'
                        ? '1px solid #a7f3d0'
                        : paytmAuthFlowState === 'LOGIN_SUCCESSFUL'
                        ? '1px solid #a7f3d0'
                        : paytmAuthFlowState === 'AUTHENTICATION_PENDING'
                        ? '1px solid #fde68a'
                        : paytmAuthFlowState === 'AUTHENTICATION_FAILED'
                        ? '1px solid #fecaca'
                        : '1px solid #cbd5e1',
                    color:
                      paytmAuthFlowState === 'CONNECTED' || paytmAuthFlowState === 'LOGIN_SUCCESSFUL'
                        ? '#059669'
                        : paytmAuthFlowState === 'AUTHENTICATION_PENDING'
                        ? '#d97706'
                        : paytmAuthFlowState === 'AUTHENTICATION_FAILED'
                        ? '#dc2626'
                        : '#64748b'
                  }}>
                    {paytmAuthFlowState === 'CONNECTED'
                      ? 'CONNECTED'
                      : paytmAuthFlowState === 'LOGIN_SUCCESSFUL'
                      ? 'LOGIN SUCCESSFUL'
                      : paytmAuthFlowState === 'AUTHENTICATION_PENDING'
                      ? 'AUTH PENDING'
                      : paytmAuthFlowState === 'AUTHENTICATION_FAILED'
                      ? 'AUTH FAILED'
                      : 'DISCONNECTED'}
                  </span>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', fontSize: '0.78rem', background: '#ffffff', border: '1px solid #e2e8f0', padding: '12px', borderRadius: '8px' }}>
                  <div>
                    <span style={{ color: '#64748b' }}>Last Connection Time:</span>
                    <div style={{ color: '#0f172a', fontWeight: 700, marginTop: '2px' }}>
                      {paytmStatus?.last_connection_time ? new Date(paytmStatus.last_connection_time).toLocaleString('en-IN') : 'Not Connected'}
                    </div>
                  </div>
                  <div>
                    <span style={{ color: '#64748b' }}>Account Verification:</span>
                    <div style={{ color: '#0284c7', fontWeight: 700, marginTop: '2px' }}>
                      {paytmStatus?.user_details?.name || (paytmStatus?.session_active ? 'Verified Account' : 'Awaiting Auth')}
                    </div>
                  </div>
                </div>

                <p style={{ margin: 0, fontSize: '0.80rem', color: '#64748b', lineHeight: 1.55 }}>
                  Clicking below initializes a cryptographically protected OAuth session with one-time state validation. The <strong>request token is processed 100% in the backend</strong> using official <code>pyPMClient</code> and encrypted in PostgreSQL.
                </p>

                <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={handleConnectPaytm}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '8px',
                      background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
                      border: '1px solid #1d4ed8',
                      color: 'white',
                      padding: '10px 20px',
                      borderRadius: '8px',
                      fontSize: '0.84rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                      boxShadow: '0 2px 8px rgba(37, 99, 235, 0.25)'
                    }}
                  >
                    <Zap size={16} />
                    {paytmStatus?.session_active ? 'Re-Authenticate' : 'Connect Paytm Money'}
                  </button>

                  {paytmStatus?.session_active && (
                    <button
                      type="button"
                      onClick={handleDisconnectPaytm}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        background: '#fef2f2',
                        border: '1px solid #fecaca',
                        color: '#dc2626',
                        padding: '9px 16px',
                        borderRadius: '8px',
                        fontSize: '0.80rem',
                        fontWeight: 700,
                        cursor: 'pointer'
                      }}
                    >
                      <WifiOff size={14} /> Disconnect
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      fetchBrokersStatus();
                      fetchPaytmStatus();
                    }}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      background: '#ffffff',
                      border: '1px solid #cbd5e1',
                      color: '#334155',
                      padding: '9px 14px',
                      borderRadius: '8px',
                      fontSize: '0.80rem',
                      fontWeight: 600,
                      cursor: 'pointer'
                    }}
                  >
                    <RefreshCw size={14} /> Refresh
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div>
                    <label style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b' }}>CLIENT ID / CODE</label>
                    <input
                      type="text"
                      placeholder="e.g. ZR9081"
                      value={clientId}
                      onChange={(e) => setClientId(e.target.value)}
                      style={{
                        width: '100%',
                        marginTop: '6px',
                        padding: '10px 12px',
                        border: '1px solid #cbd5e1',
                        borderRadius: '8px',
                        background: '#ffffff',
                        color: '#0f172a',
                        fontSize: '0.85rem',
                        outline: 'none'
                      }}
                    />
                  </div>

                  <div>
                    <label style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b' }}>API KEY</label>
                    <input
                      type="password"
                      placeholder="API Key"
                      value={apiKey}
                      onChange={(e) => setApiKey(e.target.value)}
                      style={{
                        width: '100%',
                        marginTop: '6px',
                        padding: '10px 12px',
                        border: '1px solid #cbd5e1',
                        borderRadius: '8px',
                        background: '#ffffff',
                        color: '#0f172a',
                        fontSize: '0.85rem',
                        outline: 'none'
                      }}
                    />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div>
                    <label style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b' }}>API SECRET / ENCTOKEN</label>
                    <input
                      type="password"
                      placeholder="Secret or Enctoken"
                      value={apiSecret}
                      onChange={(e) => setApiSecret(e.target.value)}
                      style={{
                        width: '100%',
                        marginTop: '6px',
                        padding: '10px 12px',
                        border: '1px solid #cbd5e1',
                        borderRadius: '8px',
                        background: '#ffffff',
                        color: '#0f172a',
                        fontSize: '0.85rem',
                        outline: 'none'
                      }}
                    />
                  </div>

                  <div>
                    <label style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b' }}>TOTP SECRET (2FA)</label>
                    <input
                      type="password"
                      placeholder="Base32 TOTP Key"
                      value={totpSecret}
                      onChange={(e) => setTotpSecret(e.target.value)}
                      style={{
                        width: '100%',
                        marginTop: '6px',
                        padding: '10px 12px',
                        border: '1px solid #cbd5e1',
                        borderRadius: '8px',
                        background: '#ffffff',
                        color: '#0f172a',
                        fontSize: '0.85rem',
                        outline: 'none'
                      }}
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  style={{
                    width: '100%',
                    marginTop: '8px',
                    padding: '12px',
                    fontSize: '0.85rem',
                    fontWeight: 700,
                    borderRadius: '8px',
                    background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
                    border: '1px solid #1d4ed8',
                    color: '#ffffff',
                    cursor: 'pointer',
                    boxShadow: '0 2px 8px rgba(37, 99, 235, 0.25)'
                  }}
                >
                  Verify &amp; Connect {selectedBrokerForAuth}
                </button>
              </>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}
