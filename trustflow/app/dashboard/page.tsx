'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { formatCurrency, getStateColor, getStateBg, timeAgo } from '@/lib/utils';

interface AnalyticsData {
  summary: {
    intentRequests: number;
    completedIntents: number;
    duplicatesPrevented: number;
    unknownStates: number;
    unknownStatesResolved: number;
    recoveredTransactions: number;
    totalRecoveredRevenue: number;
    intentCompletionRate: number;
    totalTransactions: number;
    completed: number;
    failed: number;
    unknown: number;
    blocked: number;
  };
  recentTransactions: Array<{
    id: string; traceId: string; amount: number; state: string;
    purpose: string; createdAt: string; isSimulated: boolean;
  }>;
}

const FLOW_STEPS = [
  { id: 'ALLOW',    label: 'ALLOW',   desc: 'Intent created & authorized',       color: '#3b7fff' },
  { id: 'EXECUTE',  label: 'EXECUTE', desc: 'Order placed, payment initiated',   color: '#a78bfa' },
  { id: 'VERIFY',   label: 'VERIFY',  desc: 'Unknown state — verify first',      color: '#f59e0b' },
  { id: 'RECOVER',  label: 'RECOVER', desc: 'Decide retry / escalate / stop',   color: '#ef4444' },
  { id: 'COMPLETE', label: 'COMPLETE',desc: 'Idempotent completion confirmed',   color: '#22c55e' },
];

function MetricCard({ label, value, sub, color = 'var(--text-primary)', mono = false }: {
  label: string; value: string | number; sub?: string; color?: string; mono?: boolean;
}) {
  return (
    <div style={{
      background: 'var(--bg-surface)', border: '1px solid var(--bg-border)',
      borderRadius: 'var(--r-lg)', padding: '18px 20px',
    }}>
      <div className="label" style={{ marginBottom: 10 }}>{label}</div>
      <div style={{
        fontSize: 26, fontWeight: 700, color, lineHeight: 1,
        fontFamily: mono ? 'var(--font-mono)' : 'inherit',
        letterSpacing: mono ? '-0.02em' : '-0.03em',
      }}>{value}</div>
      {sub && <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 6 }}>{sub}</div>}
    </div>
  );
}

export default function OverviewPage() {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/analytics');
      const d = await res.json();
      if (d.success) setData(d.data);
    } catch {} finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); const t = setInterval(load, 5000); return () => clearInterval(t); }, [load]);

  const s = data?.summary;

  return (
    <div style={{ padding: '28px 32px', maxWidth: 1100 }}>

      {/* Header */}
      <div style={{ marginBottom: 28 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
          <h1 style={{ fontSize: 20, fontWeight: 700, color: 'var(--text-primary)', letterSpacing: '-0.03em' }}>
            Agentic Payment Infrastructure
          </h1>
          <span style={{
            padding: '2px 8px', borderRadius: 100, fontSize: 10, fontWeight: 700,
            letterSpacing: '0.06em', background: 'rgba(34,197,94,0.1)',
            border: '1px solid rgba(34,197,94,0.2)', color: 'var(--accent-green)',
          }}>LIVE</span>
        </div>
        <p style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
          Trusted execution layer for AI agent payments — deterministic authorization, idempotent execution, verified recovery.
        </p>
      </div>

      {/* ALLOW → EXECUTE → VERIFY → RECOVER → COMPLETE flow */}
      <div style={{
        background: 'var(--bg-surface)', border: '1px solid var(--bg-border)',
        borderRadius: 'var(--r-lg)', padding: '20px 24px', marginBottom: 24,
      }}>
        <div className="label" style={{ marginBottom: 14 }}>Payment execution lifecycle</div>
        <div style={{ display: 'flex', alignItems: 'stretch', gap: 0, position: 'relative' }}>
          {FLOW_STEPS.map((step, i) => (
            <div key={step.id} style={{ flex: 1, display: 'flex', alignItems: 'center' }}>
              <div style={{
                flex: 1, padding: '12px 14px', borderRadius: 'var(--r)',
                background: `${step.color}0d`, border: `1px solid ${step.color}22`,
                position: 'relative',
              }}>
                <div style={{ fontSize: 11, fontWeight: 800, color: step.color, letterSpacing: '0.06em', marginBottom: 3 }}>
                  {step.label}
                </div>
                <div style={{ fontSize: 10, color: 'var(--text-muted)', lineHeight: 1.4 }}>{step.desc}</div>
                {step.id === 'VERIFY' && (
                  <div style={{
                    fontSize: 9, fontWeight: 700, color: step.color,
                    marginTop: 5, letterSpacing: '0.04em',
                  }}>UNKNOWN ≠ FAILED</div>
                )}
              </div>
              {i < FLOW_STEPS.length - 1 && (
                <div style={{
                  width: 20, textAlign: 'center', fontSize: 12,
                  color: 'var(--text-muted)', flexShrink: 0,
                }}>›</div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Metrics grid */}
      {loading ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 24 }}>
          {[1,2,3,4,5,6,7,8].map(i => <div key={i} className="skeleton" style={{ height: 88 }} />)}
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 24 }}>
          <MetricCard
            label="Intent Requests"
            value={s?.intentRequests ?? 0}
            sub="total authorized"
          />
          <MetricCard
            label="Completed"
            value={s?.completedIntents ?? 0}
            color="var(--accent-green)"
            sub={`${s?.intentCompletionRate ?? 0}% completion rate`}
          />
          <MetricCard
            label="Duplicates Prevented"
            value={s?.duplicatesPrevented ?? 0}
            color="var(--accent-blue)"
            sub="by idempotency engine"
          />
          <MetricCard
            label="Unknown States"
            value={s?.unknownStates ?? 0}
            color="var(--accent-amber)"
            sub={`${s?.unknownStatesResolved ?? 0} resolved`}
          />
          <MetricCard
            label="Total Transactions"
            value={s?.totalTransactions ?? 0}
            sub={`${s?.blocked ?? 0} blocked by auth engine`}
          />
          <MetricCard
            label="Failed"
            value={s?.failed ?? 0}
            color={s?.failed ? 'var(--accent-red)' : 'var(--text-secondary)'}
            sub="definitive failures"
          />
          <MetricCard
            label="Recovered"
            value={s?.recoveredTransactions ?? 0}
            color="var(--accent-green)"
            sub="via verify+recover flow"
          />
          <MetricCard
            label="Revenue Saved"
            value={formatCurrency(s?.totalRecoveredRevenue ?? 0)}
            color="var(--accent-green)"
            mono
            sub="from recovery engine"
          />
        </div>
      )}

      {/* Recent transactions */}
      <div style={{
        background: 'var(--bg-surface)', border: '1px solid var(--bg-border)',
        borderRadius: 'var(--r-lg)', overflow: 'hidden',
      }}>
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '14px 20px', borderBottom: '1px solid var(--bg-border)',
        }}>
          <span className="label">Recent Transactions</span>
          <Link href="/dashboard/transactions" style={{ fontSize: 12, color: 'var(--accent-blue)', textDecoration: 'none' }}>
            View all →
          </Link>
        </div>

        {loading ? (
          <div style={{ padding: 16 }}>
            {[1,2,3].map(i => <div key={i} className="skeleton" style={{ height: 44, marginBottom: 6 }} />)}
          </div>
        ) : !data?.recentTransactions.length ? (
          <div style={{ padding: '48px 20px', textAlign: 'center' }}>
            <div style={{ fontSize: 28, marginBottom: 10, opacity: 0.3 }}>◈</div>
            <div style={{ fontSize: 14, color: 'var(--text-secondary)', marginBottom: 4 }}>No transactions yet</div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 16 }}>
              Use the Agent Console to create your first transaction
            </div>
            <Link href="/dashboard/agent" style={{
              display: 'inline-flex', alignItems: 'center', gap: 6,
              padding: '8px 16px', background: 'var(--accent-blue)', color: '#fff',
              borderRadius: 'var(--r-sm)', fontSize: 13, fontWeight: 600, textDecoration: 'none',
            }}>
              Open Agent Console →
            </Link>
          </div>
        ) : (
          <>
            <div style={{
              display: 'grid', gridTemplateColumns: '1fr 100px 130px 80px',
              padding: '8px 20px', borderBottom: '1px solid var(--bg-border)',
            }}>
              {['Purpose', 'Amount', 'State', 'When'].map(h => (
                <span key={h} className="label" style={{ fontSize: 9 }}>{h}</span>
              ))}
            </div>
            {data.recentTransactions.slice(0, 8).map((tx) => (
              <Link key={tx.id} href={`/dashboard/transactions/${tx.id}`}
                className="table-row"
                style={{ gridTemplateColumns: '1fr 100px 130px 80px', borderBottom: '1px solid var(--bg-border)15' }}
              >
                <div>
                  <div style={{ fontSize: 13, color: 'var(--text-primary)', fontWeight: 500 }}>
                    {tx.purpose || 'Purchase'}
                  </div>
                  <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 1, fontFamily: 'var(--font-mono)' }}>
                    {typeof tx.traceId === 'string' ? tx.traceId.substring(0, 18) : ''}
                  </div>
                </div>
                <div style={{ fontSize: 13, fontWeight: 600, fontFamily: 'var(--font-mono)', color: 'var(--text-primary)' }}>
                  {formatCurrency(tx.amount)}
                </div>
                <div>
                  <span className="state-badge" style={{
                    background: getStateBg(tx.state),
                    color: getStateColor(tx.state),
                    borderColor: `${getStateColor(tx.state)}25`,
                  }}>
                    {tx.state === 'PAYMENT_UNKNOWN' && <span className="pulse-amber" />}
                    {tx.state === 'COMPLETED' && <span className="pulse-green" />}
                    {tx.state.replace(/_/g, ' ')}
                  </span>
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{timeAgo(tx.createdAt)}</div>
              </Link>
            ))}
          </>
        )}
      </div>

      {/* Quick actions */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, marginTop: 16 }}>
        {[
          { href: '/dashboard/agent', icon: '◎', label: 'Agent Console', desc: 'Run demo payment scenarios A, B, C' },
          { href: '/dashboard/simulator', icon: '⚡', label: 'Failure Simulator', desc: 'Trigger 11 failure scenarios' },
          { href: '/dashboard/recovery', icon: '↻', label: 'Recovery Center', desc: 'Verify UNKNOWN states' },
        ].map(({ href, icon, label, desc }) => (
          <Link key={href} href={href} style={{
            display: 'block', padding: '16px 18px',
            background: 'var(--bg-surface)', border: '1px solid var(--bg-border)',
            borderRadius: 'var(--r-lg)', textDecoration: 'none',
            transition: 'border-color 0.15s, background 0.15s',
          }}
            onMouseEnter={e => { (e.currentTarget as HTMLElement).style.borderColor = 'rgba(59,127,255,0.3)'; (e.currentTarget as HTMLElement).style.background = 'var(--bg-hover)'; }}
            onMouseLeave={e => { (e.currentTarget as HTMLElement).style.borderColor = 'var(--bg-border)'; (e.currentTarget as HTMLElement).style.background = 'var(--bg-surface)'; }}
          >
            <div style={{ fontSize: 18, marginBottom: 8, opacity: 0.7 }}>{icon}</div>
            <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 3 }}>{label}</div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{desc}</div>
          </Link>
        ))}
      </div>
    </div>
  );
}
