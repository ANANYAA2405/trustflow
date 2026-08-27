'use client';

import { useState, useCallback, useEffect } from 'react';
import Link from 'next/link';
import { formatCurrency } from '@/lib/utils';

interface Scenario {
  id: string; name: string; description: string; risk: string; category: string;
}

interface SimResult {
  scenario: string; transactionId?: string; intentId?: string; state: string;
  message: string; nextAction?: string;
}

const RISK_COLORS: Record<string, string> = {
  CRITICAL: '#ef4444', HIGH: '#f59e0b', MEDIUM: '#3b7fff', LOW: '#22c55e',
};
const CAT_COLORS: Record<string, string> = {
  CORE: '#a78bfa', SAFETY: '#3b7fff', AUTHORIZATION: '#f59e0b', RECOVERY: '#22c55e',
};

export default function SimulatorPage() {
  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [running, setRunning] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, SimResult>>({});
  const [customAmount, setCustomAmount] = useState('2500');

  useEffect(() => {
    fetch('/api/simulations').then(r => r.json()).then(d => {
      if (d.success) setScenarios(d.data);
    });
  }, []);

  const runScenario = useCallback(async (scenarioId: string) => {
    setRunning(scenarioId);
    try {
      const res = await fetch('/api/simulations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scenario: scenarioId, customAmount: parseFloat(customAmount) || 2500 }),
      });
      const data = await res.json();
      if (data.success) {
        setResults(prev => ({ ...prev, [scenarioId]: data.data }));
      } else {
        setResults(prev => ({
          ...prev,
          [scenarioId]: { scenario: scenarioId, state: 'ERROR', message: data.error?.message || 'Failed' },
        }));
      }
    } catch (e) {
      setResults(prev => ({
        ...prev,
        [scenarioId]: { scenario: scenarioId, state: 'ERROR', message: String(e) },
      }));
    } finally {
      setRunning(null);
    }
  }, [customAmount]);

  const stateColor = (state: string) => {
    if (state === 'COMPLETED') return 'var(--accent-green)';
    if (state === 'PAYMENT_UNKNOWN') return 'var(--accent-amber)';
    if (['BLOCKED','EXPIRED','ERROR'].includes(state)) return 'var(--accent-red)';
    return 'var(--accent-blue)';
  };

  return (
    <div style={{ padding: '28px 32px', maxWidth: 1000 }}>
      <div style={{ marginBottom: 24 }}>
        <h1 style={{ fontSize: 20, fontWeight: 700, color: 'var(--text-primary)', letterSpacing: '-0.03em', marginBottom: 4 }}>
          Failure Simulator
        </h1>
        <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>
          Trigger real failure scenarios against the backend state machine and recovery engine.
        </p>
      </div>

      {/* Custom amount */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24,
        padding: '14px 18px', background: 'var(--bg-surface)',
        border: '1px solid var(--bg-border)', borderRadius: 'var(--r-lg)',
      }}>
        <span style={{ fontSize: 12, color: 'var(--text-secondary)', flexShrink: 0 }}>Simulation amount:</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>₹</span>
          <input
            type="number"
            value={customAmount}
            onChange={e => setCustomAmount(e.target.value)}
            style={{
              width: 100, padding: '6px 10px',
              background: 'var(--bg-elevated)', border: '1px solid var(--bg-border)',
              borderRadius: 'var(--r-sm)', color: 'var(--text-primary)',
              fontSize: 13, fontFamily: 'var(--font-mono)',
            }}
          />
        </div>
        <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
          Intent max will be 1.5× this value ({formatCurrency(parseFloat(customAmount) * 1.5 || 3750)})
        </span>
      </div>

      {/* Scenario grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12 }}>
        {scenarios.map(sc => {
          const result = results[sc.id];
          const isRunning = running === sc.id;
          const riskColor = RISK_COLORS[sc.risk] || 'var(--text-muted)';
          const catColor = CAT_COLORS[sc.category] || 'var(--text-muted)';

          return (
            <div key={sc.id} style={{
              background: 'var(--bg-surface)', border: '1px solid var(--bg-border)',
              borderRadius: 'var(--r-lg)', overflow: 'hidden',
              transition: 'border-color 0.15s',
            }}
              onMouseEnter={e => (e.currentTarget.style.borderColor = 'rgba(59,127,255,0.25)')}
              onMouseLeave={e => (e.currentTarget.style.borderColor = 'var(--bg-border)')}
            >
              <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--bg-border)' }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}>
                  <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)', lineHeight: 1.3 }}>
                    {sc.name}
                  </div>
                  <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
                    <span style={{
                      fontSize: 9, fontWeight: 700, letterSpacing: '0.06em',
                      padding: '2px 7px', borderRadius: 100,
                      background: `${riskColor}15`, color: riskColor, border: `1px solid ${riskColor}25`,
                    }}>{sc.risk}</span>
                    <span style={{
                      fontSize: 9, fontWeight: 700, letterSpacing: '0.06em',
                      padding: '2px 7px', borderRadius: 100,
                      background: `${catColor}12`, color: catColor, border: `1px solid ${catColor}22`,
                    }}>{sc.category}</span>
                  </div>
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.5 }}>{sc.description}</div>
              </div>

              <div style={{ padding: '10px 16px', display: 'flex', alignItems: 'center', gap: 10, justifyContent: 'space-between' }}>
                <button
                  onClick={() => runScenario(sc.id)}
                  disabled={isRunning || running !== null}
                  className="btn btn-ghost"
                  style={{ fontSize: 11, padding: '6px 14px', display: 'flex', alignItems: 'center', gap: 6 }}
                >
                  {isRunning ? <span className="spinner" style={{ width: 10, height: 10, borderTopColor: 'var(--accent-blue)' }} /> : '⚡'}
                  {isRunning ? 'Running...' : 'Run Scenario'}
                </button>

                {result && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 0, justifyContent: 'flex-end' }}>
                    <span style={{
                      fontSize: 10, fontWeight: 700, letterSpacing: '0.04em',
                      color: stateColor(result.state),
                      fontFamily: 'var(--font-mono)',
                    }}>{result.state}</span>
                    {result.transactionId && (
                      <Link href={`/dashboard/transactions/${result.transactionId}`} style={{
                        fontSize: 10, color: 'var(--accent-blue)', textDecoration: 'none',
                        flexShrink: 0,
                      }}>View →</Link>
                    )}
                  </div>
                )}
              </div>

              {result && (
                <div style={{
                  padding: '8px 16px 12px',
                  borderTop: '1px solid var(--bg-border)15',
                }}>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.5 }}>
                    {result.message}
                  </div>
                  {result.nextAction && (
                    <div style={{ fontSize: 11, color: 'var(--accent-blue)', marginTop: 4 }}>
                      → {result.nextAction}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {scenarios.length === 0 && (
        <div style={{ padding: '48px 24px', textAlign: 'center' }}>
          <div className="skeleton" style={{ height: 200, borderRadius: 'var(--r-lg)' }} />
        </div>
      )}
    </div>
  );
}
