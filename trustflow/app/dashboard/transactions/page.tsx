'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { formatCurrency, getStateColor, getStateBg, timeAgo } from '@/lib/utils';

interface Transaction {
  id: string; traceId: string; amount: number; currentState: string;
  createdAt: string; isSimulated: boolean;
  intent: { purpose: string } | null;
  agent: { name: string } | null;
}

const FILTERS = ['ALL', 'COMPLETED', 'PAYMENT_UNKNOWN', 'PAYMENT_FAILED', 'BLOCKED', 'RECOVERY_REQUIRED', 'ORDER_CREATED'];

export default function TransactionsPage() {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('ALL');

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/transactions');
      const data = await res.json();
      if (data.success) setTransactions(data.data);
    } catch {} finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); const t = setInterval(load, 4000); return () => clearInterval(t); }, [load]);

  const filtered = filter === 'ALL' ? transactions : transactions.filter(t => t.currentState === filter);

  return (
    <div style={{ padding: '28px 32px' }}>
      <div style={{ marginBottom: 20 }}>
        <h1 style={{ fontSize: 20, fontWeight: 700, color: 'var(--text-primary)', letterSpacing: '-0.03em', marginBottom: 4 }}>
          Transactions
        </h1>
        <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>
          {transactions.length} transactions — click any row for the full audit trail
        </p>
      </div>

      {/* Filters */}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 16 }}>
        {FILTERS.map(f => {
          const count = f === 'ALL' ? transactions.length : transactions.filter(t => t.currentState === f).length;
          const isUnknownFilter = f === 'PAYMENT_UNKNOWN';
          return (
            <button key={f} onClick={() => setFilter(f)} style={{
              padding: '4px 12px', borderRadius: 100,
              background: filter === f ? 'var(--accent-blue)' : 'var(--bg-surface)',
              color: filter === f ? '#fff' : 'var(--text-secondary)',
              border: filter === f ? 'none' : '1px solid var(--bg-border)',
              fontSize: 11, fontWeight: 600, cursor: 'pointer', letterSpacing: '0.03em',
              display: 'flex', alignItems: 'center', gap: 5,
            }}>
              {isUnknownFilter && filter !== f && count > 0 && <span className="pulse-amber" style={{ width: 5, height: 5 }} />}
              {f === 'ALL' ? 'All' : f.replace(/_/g, ' ')}
              <span style={{ opacity: 0.7 }}>({count})</span>
            </button>
          );
        })}
      </div>

      <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--bg-border)', borderRadius: 'var(--r-lg)', overflow: 'hidden' }}>
        {/* Header */}
        <div style={{ display: 'grid', gridTemplateColumns: '160px 1fr 100px 150px 90px 60px', gap: 12, padding: '9px 16px', borderBottom: '1px solid var(--bg-border)' }}>
          {['Trace ID', 'Purpose', 'Amount', 'State', 'Created', 'Type'].map(h => (
            <span key={h} className="label" style={{ fontSize: 9 }}>{h}</span>
          ))}
        </div>

        {loading ? (
          <div style={{ padding: 16 }}>
            {[1,2,3,4,5].map(i => <div key={i} className="skeleton" style={{ height: 50, marginBottom: 5 }} />)}
          </div>
        ) : filtered.length === 0 ? (
          <div style={{ padding: '48px 24px', textAlign: 'center' }}>
            <div style={{ fontSize: 28, marginBottom: 10, opacity: 0.3 }}>≡</div>
            <div style={{ fontSize: 14, color: 'var(--text-secondary)', marginBottom: 4 }}>No transactions</div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 16 }}>
              Use the Agent Console or Failure Simulator to create transactions
            </div>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
              <Link href="/dashboard/agent" style={{
                padding: '8px 16px', background: 'var(--accent-blue)', color: '#fff',
                borderRadius: 'var(--r-sm)', fontSize: 12, fontWeight: 600, textDecoration: 'none',
              }}>Agent Console</Link>
              <Link href="/dashboard/simulator" style={{
                padding: '8px 16px', background: 'var(--bg-elevated)',
                border: '1px solid var(--bg-border)', color: 'var(--text-secondary)',
                borderRadius: 'var(--r-sm)', fontSize: 12, fontWeight: 600, textDecoration: 'none',
              }}>Simulator</Link>
            </div>
          </div>
        ) : (
          filtered.map((tx, i) => (
            <Link key={tx.id} href={`/dashboard/transactions/${tx.id}`} style={{
              display: 'grid', gridTemplateColumns: '160px 1fr 100px 150px 90px 60px',
              gap: 12, padding: '11px 16px', textDecoration: 'none',
              borderBottom: i < filtered.length - 1 ? '1px solid var(--bg-border)18' : 'none',
              alignItems: 'center', transition: 'background 0.1s',
            }}
              onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg-hover)')}
              onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
            >
              <div style={{
                fontFamily: 'var(--font-mono)', fontSize: 10,
                color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis',
              }}>{tx.traceId}</div>

              <div>
                <div style={{ fontSize: 13, color: 'var(--text-primary)', fontWeight: 500 }}>
                  {tx.intent?.purpose || 'Purchase'}
                </div>
                <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 1 }}>
                  {tx.agent?.name}
                </div>
              </div>

              <div style={{ fontSize: 13, fontWeight: 600, fontFamily: 'var(--font-mono)', color: 'var(--text-primary)' }}>
                {formatCurrency(tx.amount)}
              </div>

              <div>
                <span className="state-badge" style={{
                  background: getStateBg(tx.currentState),
                  color: getStateColor(tx.currentState),
                  borderColor: `${getStateColor(tx.currentState)}28`,
                }}>
                  {tx.currentState === 'PAYMENT_UNKNOWN' && <span className="pulse-amber" />}
                  {tx.currentState === 'COMPLETED' && <span className="pulse-green" />}
                  {tx.currentState.replace(/_/g, ' ')}
                </span>
              </div>

              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{timeAgo(tx.createdAt)}</div>

              <div>
                <span style={{
                  fontSize: 9, fontWeight: 700, letterSpacing: '0.05em',
                  color: tx.isSimulated ? 'var(--accent-amber)' : 'var(--accent-blue)',
                  padding: '2px 6px',
                  background: tx.isSimulated ? 'rgba(245,158,11,0.1)' : 'rgba(59,127,255,0.1)',
                  border: `1px solid ${tx.isSimulated ? 'rgba(245,158,11,0.2)' : 'rgba(59,127,255,0.2)'}`,
                  borderRadius: 3,
                }}>{tx.isSimulated ? 'SIM' : 'LIVE'}</span>
              </div>
            </Link>
          ))
        )}
      </div>
    </div>
  );
}
