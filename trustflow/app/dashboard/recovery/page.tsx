'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { formatCurrency, timeAgo, getStateColor, getStateBg } from '@/lib/utils';

interface Transaction {
  id: string; traceId: string; amount: number; currentState: string;
  createdAt: string; isSimulated: boolean;
  intent: { purpose: string; maximumAmount: number } | null;
  agent: { name: string } | null;
}

export default function RecoveryCenterPage() {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [actioning, setActioning] = useState<string | null>(null);
  const [tab, setTab] = useState<'active' | 'all'>('active');

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/transactions');
      const data = await res.json();
      if (data.success) setTransactions(data.data);
    } catch {} finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); const t = setInterval(load, 4000); return () => clearInterval(t); }, [load]);

  const handleVerify = async (txId: string) => {
    setActioning(txId);
    try {
      await fetch('/api/transactions/' + txId + '/verify', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ simulateResult: 'CAPTURED' }),
      });
      await load();
    } finally { setActioning(null); }
  };

  const handleRecover = async (txId: string) => {
    setActioning(txId);
    try {
      await fetch('/api/transactions/' + txId + '/recover', { method: 'POST' });
      await load();
    } finally { setActioning(null); }
  };

  const unknown = transactions.filter(t => t.currentState === 'PAYMENT_UNKNOWN');
  const needsRecovery = transactions.filter(t => ['RECOVERY_REQUIRED','RECOVERY_IN_PROGRESS','PAYMENT_FAILED'].includes(t.currentState));
  const blocked = transactions.filter(t => t.currentState === 'BLOCKED');
  const completed = transactions.filter(t => t.currentState === 'COMPLETED');
  const activeCount = unknown.length + needsRecovery.length;

  const TxRow = ({ tx, actions }: { tx: Transaction; actions?: React.ReactNode }) => (
    <div style={{
      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      padding: '13px 18px', gap: 16,
      borderBottom: '1px solid var(--bg-border)15',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1, minWidth: 0 }}>
        <div>
          <div style={{ fontSize: 13, color: 'var(--text-primary)', fontWeight: 500, marginBottom: 2 }}>
            {tx.intent?.purpose || 'Payment'}
          </div>
          <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--text-muted)' }}>
            {tx.traceId}
          </div>
        </div>
      </div>
      <div style={{ flexShrink: 0, textAlign: 'right' }}>
        <div style={{ fontSize: 13, fontWeight: 600, fontFamily: 'var(--font-mono)', color: 'var(--text-primary)' }}>
          {formatCurrency(tx.amount)}
        </div>
        <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2 }}>{timeAgo(tx.createdAt)}</div>
      </div>
      <div style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
        <span className="state-badge" style={{
          background: getStateBg(tx.currentState),
          color: getStateColor(tx.currentState),
          borderColor: `${getStateColor(tx.currentState)}25`,
        }}>
          {tx.currentState === 'PAYMENT_UNKNOWN' && <span className="pulse-amber" />}
          {tx.currentState.replace(/_/g, ' ')}
        </span>
      </div>
      {actions && <div style={{ flexShrink: 0 }}>{actions}</div>}
      <Link href={`/dashboard/transactions/${tx.id}`} style={{
        fontSize: 11, color: 'var(--accent-blue)', textDecoration: 'none', flexShrink: 0,
      }}>→</Link>
    </div>
  );

  const Section = ({ title, color, txs, empty, children }: {
    title: string; color: string; txs: Transaction[]; empty: string;
    children?: (tx: Transaction) => React.ReactNode;
  }) => (
    <div style={{
      background: 'var(--bg-surface)', border: '1px solid var(--bg-border)',
      borderRadius: 'var(--r-lg)', overflow: 'hidden', marginBottom: 16,
    }}>
      <div style={{
        padding: '13px 18px', borderBottom: `1px solid var(--bg-border)`,
        display: 'flex', alignItems: 'center', gap: 10,
        borderLeft: `3px solid ${color}`,
      }}>
        <span className="label">{title}</span>
        <span style={{
          padding: '1px 7px', borderRadius: 100, fontSize: 10, fontWeight: 700,
          background: `${color}15`, color, border: `1px solid ${color}30`,
        }}>{txs.length}</span>
      </div>
      {txs.length === 0 ? (
        <div style={{ padding: '28px 18px', textAlign: 'center', fontSize: 12, color: 'var(--text-muted)' }}>
          {empty}
        </div>
      ) : txs.map(tx => (
        <TxRow key={tx.id} tx={tx} actions={children?.(tx)} />
      ))}
    </div>
  );

  return (
    <div style={{ padding: '28px 32px', maxWidth: 900 }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 24 }}>
        <div>
          <h1 style={{ fontSize: 20, fontWeight: 700, color: 'var(--text-primary)', letterSpacing: '-0.03em', marginBottom: 4 }}>
            Recovery Center
          </h1>
          <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            Manage UNKNOWN states, failed payments, and blocked transactions.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          {(['active', 'all'] as const).map(t => (
            <button key={t} onClick={() => setTab(t)} style={{
              padding: '6px 14px', borderRadius: 'var(--r-sm)',
              background: tab === t ? 'var(--accent-blue)' : 'var(--bg-surface)',
              color: tab === t ? '#fff' : 'var(--text-secondary)',
              border: tab === t ? 'none' : '1px solid var(--bg-border)',
              fontSize: 12, fontWeight: 600, cursor: 'pointer',
            }}>
              {t === 'active' ? `Active (${activeCount})` : 'All'}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div>{[1,2,3].map(i => <div key={i} className="skeleton" style={{ height: 72, marginBottom: 8, borderRadius: 'var(--r-lg)' }} />)}</div>
      ) : (
        <>
          {/* UNKNOWN — highest priority */}
          {(tab === 'active' || tab === 'all') && (
            <Section
              title="PAYMENT UNKNOWN — Verify Before Any Action"
              color="var(--accent-amber)"
              txs={unknown}
              empty="No transactions in UNKNOWN state. System is operating normally."
            >
              {(tx) => (
                <button
                  onClick={() => handleVerify(tx.id)}
                  disabled={actioning === tx.id}
                  className="btn btn-amber"
                  style={{ fontSize: 11, padding: '6px 12px' }}
                >
                  {actioning === tx.id ? <span className="spinner" style={{ width: 10, height: 10 }} /> : null}
                  {actioning === tx.id ? 'Verifying...' : 'Verify →'}
                </button>
              )}
            </Section>
          )}

          {/* Failed / needs recovery */}
          {(tab === 'active' || tab === 'all') && (
            <Section
              title="Recovery Required"
              color="var(--accent-red)"
              txs={needsRecovery}
              empty="No transactions need recovery."
            >
              {(tx) => (
                <button
                  onClick={() => handleRecover(tx.id)}
                  disabled={actioning === tx.id}
                  className="btn btn-ghost"
                  style={{ fontSize: 11, padding: '6px 12px' }}
                >
                  {actioning === tx.id ? 'Running...' : 'Recover'}
                </button>
              )}
            </Section>
          )}

          {/* Blocked */}
          {(tab === 'active' || tab === 'all') && (
            <Section
              title="Blocked by Authorization Engine"
              color="var(--accent-red)"
              txs={blocked}
              empty="No blocked transactions."
            />
          )}

          {/* Completed */}
          {tab === 'all' && (
            <Section
              title="Completed"
              color="var(--accent-green)"
              txs={completed}
              empty="No completed transactions yet."
            />
          )}

          {tab === 'active' && activeCount === 0 && (
            <div style={{
              padding: '48px 24px', textAlign: 'center',
              background: 'var(--bg-surface)', border: '1px solid var(--bg-border)',
              borderRadius: 'var(--r-lg)',
            }}>
              <div style={{ fontSize: 32, marginBottom: 12, opacity: 0.3 }}>↻</div>
              <div style={{ fontSize: 14, color: 'var(--text-secondary)', marginBottom: 4 }}>
                All clear — no active recovery needed
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 16 }}>
                Use the Failure Simulator to trigger UNKNOWN or failure scenarios
              </div>
              <Link href="/dashboard/simulator" style={{
                display: 'inline-flex', alignItems: 'center', gap: 6,
                padding: '8px 16px', background: 'var(--bg-elevated)',
                border: '1px solid var(--bg-border)',
                color: 'var(--text-secondary)', borderRadius: 'var(--r-sm)',
                fontSize: 12, fontWeight: 600, textDecoration: 'none',
              }}>Open Simulator →</Link>
            </div>
          )}
        </>
      )}
    </div>
  );
}
