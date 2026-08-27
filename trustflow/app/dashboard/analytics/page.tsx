'use client';

import { useEffect, useState, useCallback } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { formatCurrency } from '@/lib/utils';

interface AnalyticsData {
  summary: {
    intentRequests: number; completedIntents: number; duplicatesPrevented: number;
    unknownStates: number; unknownStatesResolved: number; recoveredTransactions: number;
    totalRecoveredRevenue: number; intentCompletionRate: number; paymentFailureRate: number;
    unknownResolutionRate: number; recoverySuccessRate: number;
    totalTransactions: number; completed: number; failed: number; unknown: number; blocked: number;
  };
  chartData: Array<{ date: string; total: number; completed: number; failed: number }>;
}

function Stat({ label, value, sub, color = 'var(--text-primary)', pct = false }: {
  label: string; value: number | string; sub?: string; color?: string; pct?: boolean;
}) {
  return (
    <div style={{ padding: '16px 18px', background: 'var(--bg-surface)', border: '1px solid var(--bg-border)', borderRadius: 'var(--r-lg)' }}>
      <div className="label" style={{ marginBottom: 8 }}>{label}</div>
      <div style={{ fontSize: 24, fontWeight: 700, color, letterSpacing: '-0.03em', fontFamily: 'var(--font-mono)' }}>
        {typeof value === 'number' && pct ? `${value}%` : value}
      </div>
      {sub && <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>{sub}</div>}
    </div>
  );
}

const CustomTooltip = ({ active, payload, label }: { active?: boolean; payload?: Array<{ color: string; name: string; value: number }>; label?: string }) => {
  if (!active || !payload) return null;
  return (
    <div style={{ background: 'var(--bg-elevated)', border: '1px solid var(--bg-border)', borderRadius: 8, padding: '10px 14px', fontSize: 12 }}>
      <div style={{ color: 'var(--text-muted)', marginBottom: 6, fontSize: 11 }}>{label}</div>
      {payload.map(p => (
        <div key={p.name} style={{ color: p.color, marginBottom: 2 }}>
          {p.name}: <strong>{p.value}</strong>
        </div>
      ))}
    </div>
  );
};

export default function AnalyticsPage() {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/analytics');
      const d = await res.json();
      if (d.success) setData(d.data);
    } catch {} finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); const t = setInterval(load, 8000); return () => clearInterval(t); }, [load]);

  const s = data?.summary;

  return (
    <div style={{ padding: '28px 32px', maxWidth: 1000 }}>
      <div style={{ marginBottom: 24 }}>
        <h1 style={{ fontSize: 20, fontWeight: 700, color: 'var(--text-primary)', letterSpacing: '-0.03em', marginBottom: 4 }}>Analytics</h1>
        <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>
          Real-time metrics derived from the transaction database.
        </p>
      </div>

      {loading ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12 }}>
          {[1,2,3,4,5,6,7,8].map(i => <div key={i} className="skeleton" style={{ height: 86 }} />)}
        </div>
      ) : (
        <>
          {/* KPIs */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 24 }}>
            <Stat label="Intent Completion" value={s?.intentCompletionRate ?? 0} sub={`${s?.completedIntents ?? 0} of ${s?.intentRequests ?? 0}`} color="var(--accent-green)" pct />
            <Stat label="Duplicates Prevented" value={s?.duplicatesPrevented ?? 0} sub="by idempotency engine" color="var(--accent-blue)" />
            <Stat label="Unknown Resolved" value={s?.unknownResolutionRate ?? 0} sub={`${s?.unknownStatesResolved ?? 0} of ${s?.unknownStates ?? 0}`} color="var(--accent-amber)" pct />
            <Stat label="Revenue Recovered" value={formatCurrency(s?.totalRecoveredRevenue ?? 0)} sub="via verify+recover" color="var(--accent-green)" />
            <Stat label="Total Transactions" value={s?.totalTransactions ?? 0} sub="all time" />
            <Stat label="Completed" value={s?.completed ?? 0} sub="terminal success" color="var(--accent-green)" />
            <Stat label="Failed" value={s?.failed ?? 0} sub="definitive failures" color={s?.failed ? 'var(--accent-red)' : 'var(--text-secondary)'} />
            <Stat label="Blocked" value={s?.blocked ?? 0} sub="by auth engine" color={s?.blocked ? 'var(--accent-amber)' : 'var(--text-secondary)'} />
          </div>

          {/* Transaction state breakdown bar */}
          <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--bg-border)', borderRadius: 'var(--r-lg)', padding: '18px 20px', marginBottom: 20 }}>
            <div className="label" style={{ marginBottom: 14 }}>Transaction state distribution</div>
            {s && s.totalTransactions > 0 ? (
              <div>
                <div style={{ display: 'flex', height: 10, borderRadius: 5, overflow: 'hidden', gap: 1, marginBottom: 10 }}>
                  {[
                    { val: s.completed, color: 'var(--accent-green)' },
                    { val: s.failed, color: 'var(--accent-red)' },
                    { val: s.unknown, color: 'var(--accent-amber)' },
                    { val: s.blocked, color: '#ef444470' },
                    { val: s.totalTransactions - s.completed - s.failed - s.unknown - s.blocked, color: 'var(--bg-border)' },
                  ].filter(x => x.val > 0).map((seg, i) => (
                    <div key={i} style={{
                      flex: seg.val / s.totalTransactions, background: seg.color,
                      minWidth: seg.val > 0 ? 3 : 0,
                    }} />
                  ))}
                </div>
                <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
                  {[
                    { label: 'Completed', val: s.completed, color: 'var(--accent-green)' },
                    { label: 'Failed', val: s.failed, color: 'var(--accent-red)' },
                    { label: 'Unknown', val: s.unknown, color: 'var(--accent-amber)' },
                    { label: 'Blocked', val: s.blocked, color: 'var(--text-muted)' },
                    { label: 'In progress', val: s.totalTransactions - s.completed - s.failed - s.unknown - s.blocked, color: 'var(--text-muted)' },
                  ].map(({ label, val, color }) => (
                    <div key={label} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <div style={{ width: 8, height: 8, borderRadius: 2, background: color }} />
                      <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{label}</span>
                      <span style={{ fontSize: 11, color, fontWeight: 600 }}>{val}</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div style={{ fontSize: 12, color: 'var(--text-muted)', padding: '16px 0' }}>No transactions recorded yet.</div>
            )}
          </div>

          {/* Chart */}
          {data?.chartData && data.chartData.length > 0 ? (
            <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--bg-border)', borderRadius: 'var(--r-lg)', padding: '18px 20px' }}>
              <div className="label" style={{ marginBottom: 16 }}>Daily transaction activity (last 7 days)</div>
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={data.chartData} barGap={2}>
                  <XAxis dataKey="date" tick={{ fontSize: 10, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 10, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} />
                  <Tooltip content={<CustomTooltip />} />
                  <Bar dataKey="completed" name="Completed" radius={[3,3,0,0]} maxBarSize={32}>
                    {data.chartData.map((_, i) => <Cell key={i} fill="#22c55e" fillOpacity={0.8} />)}
                  </Bar>
                  <Bar dataKey="failed" name="Failed" radius={[3,3,0,0]} maxBarSize={32}>
                    {data.chartData.map((_, i) => <Cell key={i} fill="#ef4444" fillOpacity={0.7} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div style={{
              background: 'var(--bg-surface)', border: '1px solid var(--bg-border)',
              borderRadius: 'var(--r-lg)', padding: '40px 24px', textAlign: 'center',
            }}>
              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                Chart will populate as transactions are created and completed.
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
