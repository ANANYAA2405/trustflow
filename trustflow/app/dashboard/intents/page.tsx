'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { formatCurrency, timeAgo } from '@/lib/utils';

interface Intent {
  id: string; purpose: string; maximumAmount: number; currency: string;
  status: string; version: number; quantityLimit: number; validityMinutes: number;
  createdAt: string; expiresAt: string;
  agent: { name: string } | null;
  transactions?: Array<{ id: string; currentState: string; amount: number }>;
}

const STATUS_COLOR: Record<string, string> = {
  AUTHORIZED: 'var(--accent-blue)', APPROVED: 'var(--accent-blue)',
  COMPLETED: 'var(--accent-green)', ACTIVE: 'var(--accent-green)',
  PENDING: 'var(--accent-amber)', REJECTED: 'var(--accent-red)', EXPIRED: 'var(--text-muted)',
};

export default function IntentsPage() {
  const [intents, setIntents] = useState<Intent[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('ALL');

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/intents');
      const data = await res.json();
      if (data.success) setIntents(data.data);
    } catch {} finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); const t = setInterval(load, 6000); return () => clearInterval(t); }, [load]);

  const statuses = ['ALL', 'PENDING', 'AUTHORIZED', 'APPROVED', 'ACTIVE', 'COMPLETED', 'REJECTED', 'EXPIRED'];
  const filtered = filter === 'ALL' ? intents : intents.filter(i => i.status === filter);

  return (
    <div style={{ padding: '28px 32px', maxWidth: 1000 }}>
      <div style={{ marginBottom: 20 }}>
        <h1 style={{ fontSize: 20, fontWeight: 700, color: 'var(--text-primary)', letterSpacing: '-0.03em', marginBottom: 4 }}>
          Intent Contracts
        </h1>
        <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>
          Authorized spending contracts that govern what AI agents are permitted to execute.
        </p>
      </div>

      {/* Filters */}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 16 }}>
        {statuses.map(s => (
          <button key={s} onClick={() => setFilter(s)} style={{
            padding: '4px 12px', borderRadius: 100,
            background: filter === s ? 'var(--accent-blue)' : 'var(--bg-surface)',
            color: filter === s ? '#fff' : 'var(--text-secondary)',
            border: filter === s ? 'none' : '1px solid var(--bg-border)',
            fontSize: 11, fontWeight: 600, cursor: 'pointer', letterSpacing: '0.03em',
          }}>
            {s}
            {s !== 'ALL' && (
              <span style={{ marginLeft: 5, opacity: 0.7 }}>
                ({intents.filter(i => i.status === s).length})
              </span>
            )}
          </button>
        ))}
      </div>

      <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--bg-border)', borderRadius: 'var(--r-lg)', overflow: 'hidden' }}>
        {/* Header */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 110px 100px 120px 80px', padding: '9px 18px', borderBottom: '1px solid var(--bg-border)' }}>
          {['Purpose & Agent', 'Maximum', 'Status', 'Created', 'v'].map(h => (
            <span key={h} className="label" style={{ fontSize: 9 }}>{h}</span>
          ))}
        </div>

        {loading ? (
          <div style={{ padding: 16 }}>
            {[1,2,3,4].map(i => <div key={i} className="skeleton" style={{ height: 56, marginBottom: 6 }} />)}
          </div>
        ) : filtered.length === 0 ? (
          <div style={{ padding: '48px 24px', textAlign: 'center' }}>
            <div style={{ fontSize: 28, marginBottom: 10, opacity: 0.3 }}>◇</div>
            <div style={{ fontSize: 14, color: 'var(--text-secondary)', marginBottom: 4 }}>No intent contracts yet</div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 16 }}>
              Create one via the Agent Console
            </div>
            <Link href="/dashboard/agent" style={{
              display: 'inline-flex', alignItems: 'center', gap: 6,
              padding: '8px 16px', background: 'var(--accent-blue)', color: '#fff',
              borderRadius: 'var(--r-sm)', fontSize: 12, fontWeight: 600, textDecoration: 'none',
            }}>Open Agent Console →</Link>
          </div>
        ) : (
          filtered.map((intent, i) => {
            const isExpired = new Date(intent.expiresAt) < new Date();
            const statusColor = STATUS_COLOR[intent.status] || 'var(--text-muted)';
            return (
              <div key={intent.id} style={{
                display: 'grid', gridTemplateColumns: '1fr 110px 100px 120px 80px',
                padding: '12px 18px', alignItems: 'center',
                borderBottom: i < filtered.length - 1 ? '1px solid var(--bg-border)12' : 'none',
                transition: 'background 0.1s',
              }}
                onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg-hover)')}
                onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
              >
                <div>
                  <div style={{ fontSize: 13, color: 'var(--text-primary)', fontWeight: 500, marginBottom: 2 }}>
                    {intent.purpose}
                  </div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                      {intent.agent?.name || 'Demo Agent'}
                    </span>
                    {isExpired && intent.status !== 'COMPLETED' && (
                      <span style={{ fontSize: 9, color: 'var(--text-muted)', fontStyle: 'italic' }}>expired</span>
                    )}
                  </div>
                </div>
                <div style={{ fontSize: 13, fontWeight: 600, fontFamily: 'var(--font-mono)', color: 'var(--text-primary)' }}>
                  {formatCurrency(intent.maximumAmount)}
                </div>
                <div>
                  <span style={{
                    fontSize: 10, fontWeight: 700, letterSpacing: '0.05em',
                    color: statusColor, display: 'inline-flex', alignItems: 'center',
                  }}>
                    {intent.status}
                  </span>
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{timeAgo(intent.createdAt)}</div>
                <div style={{
                  fontSize: 10, fontWeight: 700, color: 'var(--text-muted)',
                  fontFamily: 'var(--font-mono)',
                }}>v{intent.version}</div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
