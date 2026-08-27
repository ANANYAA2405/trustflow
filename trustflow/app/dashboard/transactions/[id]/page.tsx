'use client';

import { useEffect, useState, useCallback, use } from 'react';
import Link from 'next/link';
import { formatCurrency, formatDateTime, getStateColor, getStateBg, timeAgo } from '@/lib/utils';

interface TxDetail {
  transaction: {
    id: string; traceId: string; amount: number; currency: string;
    currentState: string; razorpayOrderId?: string; razorpayPaymentId?: string;
    authorizationStatus: string; riskStatus: string; isSimulated: boolean;
    createdAt: string; updatedAt: string; completedAt?: string;
    intent: { id: string; purpose: string; maximumAmount: number; rawRequest: string; version: number; status: string; } | null;
    agent: { name: string } | null;
  };
  events: Array<{
    id: string; eventType: string; previousState?: string; newState?: string;
    source: string; reason?: string; createdAt: string; actor?: string;
  }>;
  attempts: Array<{
    id: string; attemptNumber: number; status: string; amount: number;
    failureReason?: string; failureCode?: string; createdAt: string;
  }>;
  recoveryActions: Array<{ id: string; action: string; reason: string; executedAt: string; }>;
}

const STATE_FLOW = [
  'ORDER_CREATED', 'PAYMENT_INITIATED', 'PAYMENT_CAPTURED', 'COMPLETED',
];

function stateCategory(s: string): 'success' | 'warn' | 'error' | 'neutral' {
  if (['COMPLETED','PAYMENT_CAPTURED'].includes(s)) return 'success';
  if (['PAYMENT_UNKNOWN','RECOVERY_REQUIRED','RECOVERY_IN_PROGRESS'].includes(s)) return 'warn';
  if (['PAYMENT_FAILED','BLOCKED','EXPIRED'].includes(s)) return 'error';
  return 'neutral';
}

function eventColor(eventType: string): string {
  if (eventType.includes('COMPLETED') || eventType.includes('CAPTURED')) return 'var(--accent-green)';
  if (eventType.includes('UNKNOWN') || eventType.includes('RETRY_BLOCKED') || eventType.includes('VERIFY')) return 'var(--accent-amber)';
  if (eventType.includes('BLOCK') || eventType.includes('PREVENTED') || eventType.includes('FAILED')) return 'var(--accent-red)';
  if (eventType.includes('AUTHOR') || eventType.includes('CREATED') || eventType.includes('ORDER')) return 'var(--accent-blue)';
  return 'var(--bg-border)';
}

export default function TransactionDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [data, setData] = useState<TxDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState<'CAPTURED' | 'FAILED' | 'STILL_UNKNOWN' | null>(null);
  const [verifyDone, setVerifyDone] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/transactions/' + id + '/events');
      const d = await res.json();
      if (d.success) setData(d.data);
    } catch {} finally { setLoading(false); }
  }, [id]);

  useEffect(() => { load(); const t = setInterval(load, 3000); return () => clearInterval(t); }, [load]);

  const handleVerify = async (simulate?: 'CAPTURED' | 'FAILED' | 'STILL_UNKNOWN') => {
    setVerifying(true);
    try {
      const res = await fetch('/api/transactions/' + id + '/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ simulateResult: simulate || 'CAPTURED' }),
      });
      const d = await res.json();
      if (d.success) {
        setVerifyResult(simulate || 'CAPTURED');
        setVerifyDone(true);
        await load();
      }
    } finally { setVerifying(false); }
  };

  if (loading) return (
    <div style={{ padding: 32 }}>
      {[120, 80, 200].map((h, i) => <div key={i} className="skeleton" style={{ height: h, marginBottom: 12 }} />)}
    </div>
  );

  if (!data) return (
    <div style={{ padding: 32, textAlign: 'center', color: 'var(--text-muted)' }}>
      Transaction not found.{' '}
      <Link href="/dashboard/transactions" style={{ color: 'var(--accent-blue)' }}>← Back</Link>
    </div>
  );

  const tx = data.transaction;
  const intent = tx.intent;
  const isUnknown = tx.currentState === 'PAYMENT_UNKNOWN';
  const isComplete = tx.currentState === 'COMPLETED';
  const isFailed = tx.currentState === 'PAYMENT_FAILED';
  const isBlocked = tx.currentState === 'BLOCKED';
  const cat = stateCategory(tx.currentState);

  return (
    <div style={{ padding: '28px 32px', maxWidth: 920 }}>

      {/* Back */}
      <Link href="/dashboard/transactions" style={{
        fontSize: 12, color: 'var(--text-muted)', textDecoration: 'none',
        display: 'inline-flex', alignItems: 'center', gap: 4, marginBottom: 16,
        transition: 'color 0.15s',
      }}
        onMouseEnter={e => (e.currentTarget.style.color = 'var(--text-secondary)')}
        onMouseLeave={e => (e.currentTarget.style.color = 'var(--text-muted)')}
      >
        ← Transactions
      </Link>

      {/* Header card */}
      <div style={{
        background: 'var(--bg-surface)', border: '1px solid var(--bg-border)',
        borderRadius: 'var(--r-lg)', padding: '22px 24px', marginBottom: 12,
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 20 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h1 style={{
              fontSize: 18, fontWeight: 700, color: 'var(--text-primary)',
              letterSpacing: '-0.02em', marginBottom: 4,
            }}>
              {intent?.purpose || 'Payment Transaction'}
            </h1>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--text-muted)', marginBottom: 12 }}>
              {tx.traceId}
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <span className="state-badge" style={{
                background: getStateBg(tx.currentState),
                color: getStateColor(tx.currentState),
                borderColor: `${getStateColor(tx.currentState)}28`,
                fontSize: 12,
                padding: '4px 12px',
              }}>
                {isUnknown && <span className="pulse-amber" />}
                {isComplete && <span className="pulse-green" />}
                {tx.currentState.replace(/_/g, ' ')}
              </span>
              {tx.isSimulated && (
                <span style={{
                  fontSize: 9, fontWeight: 700, letterSpacing: '0.07em',
                  color: 'var(--accent-amber)', padding: '3px 8px',
                  background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.18)',
                  borderRadius: 100,
                }}>SIMULATED</span>
              )}
              <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                {tx.agent?.name || 'Demo Agent'}
              </span>
            </div>
          </div>
          <div style={{ textAlign: 'right', flexShrink: 0 }}>
            <div style={{
              fontSize: 32, fontWeight: 700, color: 'var(--text-primary)',
              fontFamily: 'var(--font-mono)', letterSpacing: '-0.03em',
            }}>
              {formatCurrency(tx.amount)}
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>{tx.currency}</div>
            {intent && (
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                max {formatCurrency(intent.maximumAmount)}
              </div>
            )}
          </div>
        </div>

        {/* State progress bar */}
        <div style={{ marginTop: 20 }}>
          <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
            {STATE_FLOW.map((step, i) => {
              const idx = STATE_FLOW.indexOf(tx.currentState);
              const done = i < (idx === -1 ? 0 : idx);
              const active = step === tx.currentState;
              const stateC = active
                ? isUnknown ? 'var(--accent-amber)' : cat === 'error' ? 'var(--accent-red)' : 'var(--accent-blue)'
                : done ? 'var(--accent-green)' : 'var(--bg-border)';
              const label = { ORDER_CREATED: 'Order', PAYMENT_INITIATED: 'Initiated', PAYMENT_CAPTURED: 'Captured', COMPLETED: 'Complete' }[step] || step;
              return (
                <div key={step} style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <div style={{ flex: 1 }}>
                    <div style={{
                      height: 3, borderRadius: 2,
                      background: done || active ? stateC : 'var(--bg-border)',
                      transition: 'background 0.3s',
                    }} />
                    <div style={{ fontSize: 9, color: active ? stateC : done ? 'var(--text-muted)' : 'var(--text-muted)', marginTop: 4, fontWeight: active ? 700 : 400, letterSpacing: '0.04em' }}>
                      {label}
                    </div>
                  </div>
                  {i < STATE_FLOW.length - 1 && (
                    <div style={{ width: 1, height: 12, background: 'var(--bg-border)', flexShrink: 0 }} />
                  )}
                </div>
              );
            })}
          </div>
          {(isUnknown || isBlocked || isFailed) && (
            <div style={{ marginTop: 8, fontSize: 10, color: 'var(--text-muted)' }}>
              {isUnknown && '⚠ Off-flow: PAYMENT_UNKNOWN — verification required before any action'}
              {isBlocked && '✕ Blocked by authorization engine — intent contract violation'}
              {isFailed && '✕ Definitive failure — safe to retry via Recovery Center'}
            </div>
          )}
        </div>
      </div>

      {/* UNKNOWN STATE CALLOUT — the hero moment */}
      {isUnknown && !verifyDone && (
        <div className="unknown-alert" style={{ marginBottom: 12 }}>
          <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
            <div style={{
              width: 36, height: 36, borderRadius: 10,
              background: 'rgba(245,158,11,0.15)', border: '1px solid rgba(245,158,11,0.3)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 18, color: 'var(--accent-amber)', flexShrink: 0,
              fontWeight: 700,
            }}>?</div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--accent-amber)', marginBottom: 4, letterSpacing: '-0.01em' }}>
                Payment State Unknown — All Retries Suspended
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.6, marginBottom: 14 }}>
                The payment gateway timed out. We don&apos;t know if the charge succeeded.
                Retrying now risks a <strong style={{ color: 'var(--text-primary)' }}>duplicate debit of {formatCurrency(tx.amount)}</strong> to the customer.
              </div>
              <div style={{
                background: 'rgba(0,0,0,0.25)', borderRadius: 8,
                padding: '10px 14px', marginBottom: 14,
                border: '1px solid rgba(245,158,11,0.1)',
              }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent-amber)', marginBottom: 6, letterSpacing: '0.04em' }}>
                  CORE PRINCIPLE
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                  <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>UNKNOWN ≠ FAILED</span>
                  {' '}— The system must verify with the payment gateway before taking any action.
                  Blindly retrying an unknown state could debit the customer twice.
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  onClick={() => handleVerify('CAPTURED')}
                  disabled={verifying}
                  className="btn btn-amber"
                  style={{ fontSize: 12, padding: '9px 16px', display: 'flex', alignItems: 'center', gap: 6 }}
                >
                  {verifying ? <span className="spinner" /> : null}
                  {verifying ? 'Verifying with Razorpay...' : '✓ Verify → Payment Captured'}
                </button>
                <button
                  onClick={() => handleVerify('FAILED')}
                  disabled={verifying}
                  className="btn btn-ghost"
                  style={{ fontSize: 12, padding: '9px 14px' }}
                >
                  Verify → Confirmed Failed
                </button>
                <button
                  onClick={() => handleVerify('STILL_UNKNOWN')}
                  disabled={verifying}
                  className="btn btn-ghost"
                  style={{ fontSize: 12, padding: '9px 14px' }}
                >
                  Verify → Still Unknown
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Verify result success */}
      {verifyDone && verifyResult === 'CAPTURED' && (
        <div style={{
          background: 'rgba(34,197,94,0.06)', border: '1px solid rgba(34,197,94,0.2)',
          borderRadius: 'var(--r-lg)', padding: '16px 20px', marginBottom: 12,
          animation: 'fade-in 0.3s ease',
        }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--accent-green)', marginBottom: 4 }}>
            ✓ Original payment confirmed — duplicate debit prevented
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
            Verification confirmed the original payment was captured. Transaction marked COMPLETED.
            The retry that was suspended has been permanently blocked — no duplicate charge occurred.
          </div>
        </div>
      )}

      {/* Details grid */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
        <div style={{
          background: 'var(--bg-surface)', border: '1px solid var(--bg-border)',
          borderRadius: 'var(--r-lg)', padding: '16px 18px',
        }}>
          <div className="label" style={{ marginBottom: 12 }}>Intent Contract</div>
          {[
            { label: 'Purpose', value: intent?.purpose || '—' },
            { label: 'Maximum', value: intent ? formatCurrency(intent.maximumAmount) : '—', mono: true },
            { label: 'Status', value: intent?.status || '—' },
            { label: 'Request', value: intent?.rawRequest ? `"${intent.rawRequest}"` : '—', italic: true },
          ].map(row => (
            <div key={row.label} style={{
              display: 'flex', justifyContent: 'space-between', gap: 12,
              padding: '6px 0', borderBottom: '1px solid var(--bg-border)20',
            }}>
              <span style={{ fontSize: 12, color: 'var(--text-muted)', flexShrink: 0 }}>{row.label}</span>
              <span style={{
                fontSize: 11, color: 'var(--text-secondary)', textAlign: 'right',
                fontFamily: row.mono ? 'var(--font-mono)' : 'inherit',
                fontStyle: row.italic ? 'italic' : 'normal',
                maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
              }}>{row.value}</span>
            </div>
          ))}
        </div>

        <div style={{
          background: 'var(--bg-surface)', border: '1px solid var(--bg-border)',
          borderRadius: 'var(--r-lg)', padding: '16px 18px',
        }}>
          <div className="label" style={{ marginBottom: 12 }}>
            Razorpay {tx.isSimulated ? '(Demo)' : ''}
          </div>
          {[
            { label: 'Order ID', value: tx.razorpayOrderId || '—', mono: true },
            { label: 'Payment ID', value: tx.razorpayPaymentId || '—', mono: true },
            { label: 'Auth Status', value: tx.authorizationStatus },
            { label: 'Risk Status', value: tx.riskStatus },
            { label: 'Created', value: formatDateTime(tx.createdAt) },
            { label: 'Updated', value: timeAgo(tx.updatedAt) },
          ].map(row => (
            <div key={row.label} style={{
              display: 'flex', justifyContent: 'space-between', gap: 12,
              padding: '6px 0', borderBottom: '1px solid var(--bg-border)20',
            }}>
              <span style={{ fontSize: 12, color: 'var(--text-muted)', flexShrink: 0 }}>{row.label}</span>
              <span style={{
                fontSize: 11, color: 'var(--text-secondary)', textAlign: 'right',
                fontFamily: row.mono ? 'var(--font-mono)' : 'inherit',
                maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
              }}>{row.value}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Audit trail */}
      <div style={{
        background: 'var(--bg-surface)', border: '1px solid var(--bg-border)',
        borderRadius: 'var(--r-lg)', overflow: 'hidden', marginBottom: 12,
      }}>
        <div style={{ padding: '13px 18px', borderBottom: '1px solid var(--bg-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span className="label">Audit Trail</span>
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{data.events.length} events</span>
        </div>

        {data.events.length === 0 ? (
          <div style={{ padding: '32px 18px', textAlign: 'center', fontSize: 12, color: 'var(--text-muted)' }}>No audit events recorded</div>
        ) : (
          <div style={{ maxHeight: 340, overflowY: 'auto' }}>
            {data.events.map((event, i) => {
              const col = eventColor(event.eventType);
              const isKeyEvent = event.eventType.includes('UNKNOWN') || event.eventType.includes('RETRY_BLOCKED') ||
                                  event.eventType.includes('VERIFY') || event.eventType.includes('DUPLICATE_PREV') ||
                                  event.eventType.includes('COMPLETED');
              return (
                <div key={event.id} style={{
                  display: 'flex', gap: 12, padding: '9px 18px',
                  borderBottom: i < data.events.length - 1 ? '1px solid var(--bg-border)18' : 'none',
                  alignItems: 'flex-start',
                  background: isKeyEvent ? `${col}08` : 'transparent',
                  transition: 'background 0.15s',
                }}>
                  {/* Time */}
                  <div style={{
                    fontSize: 10, color: 'var(--text-muted)',
                    fontFamily: 'var(--font-mono)', whiteSpace: 'nowrap',
                    width: 70, flexShrink: 0, paddingTop: 1,
                  }}>
                    {new Date(event.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })}
                  </div>

                  {/* Dot */}
                  <div style={{
                    width: 7, height: 7, borderRadius: '50%',
                    background: col, flexShrink: 0, marginTop: 4,
                    boxShadow: isKeyEvent ? `0 0 6px ${col}60` : 'none',
                  }} />

                  {/* Content */}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 1 }}>
                      <span style={{
                        fontSize: 11, fontWeight: isKeyEvent ? 700 : 600,
                        color: col, letterSpacing: '0.03em', fontFamily: 'var(--font-mono)',
                      }}>
                        {event.eventType.replace(/_/g, '_')}
                      </span>
                      {event.previousState && event.newState && (
                        <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                          {event.previousState} → {event.newState}
                        </span>
                      )}
                      <span style={{ fontSize: 10, color: 'var(--text-muted)', marginLeft: 'auto', flexShrink: 0 }}>
                        {event.source}
                      </span>
                    </div>
                    {event.reason && (
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.4 }}>
                        {event.reason}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Payment attempts */}
      {data.attempts.length > 0 && (
        <div style={{
          background: 'var(--bg-surface)', border: '1px solid var(--bg-border)',
          borderRadius: 'var(--r-lg)', overflow: 'hidden', marginBottom: 12,
        }}>
          <div style={{ padding: '13px 18px', borderBottom: '1px solid var(--bg-border)' }}>
            <span className="label">Payment Attempts ({data.attempts.length})</span>
          </div>
          {data.attempts.map(a => (
            <div key={a.id} style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              padding: '11px 18px', borderBottom: '1px solid var(--bg-border)15',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{
                  width: 26, height: 26, borderRadius: '50%',
                  background: 'var(--bg-elevated)', border: '1px solid var(--bg-border)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: 10, color: 'var(--text-muted)', fontWeight: 700, fontFamily: 'var(--font-mono)',
                }}>#{a.attemptNumber}</div>
                <div>
                  <div style={{ fontSize: 12, color: 'var(--text-primary)', fontWeight: 600 }}>{a.status}</div>
                  {a.failureReason && (
                    <div style={{ fontSize: 11, color: 'var(--accent-red)', marginTop: 1 }}>{a.failureReason}</div>
                  )}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)', fontFamily: 'var(--font-mono)' }}>
                  {formatCurrency(a.amount)}
                </div>
                <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 1 }}>
                  {new Date(a.createdAt).toLocaleTimeString()}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Recovery actions */}
      {data.recoveryActions.length > 0 && (
        <div style={{
          background: 'var(--bg-surface)', border: '1px solid var(--bg-border)',
          borderRadius: 'var(--r-lg)', overflow: 'hidden',
        }}>
          <div style={{ padding: '13px 18px', borderBottom: '1px solid var(--bg-border)' }}>
            <span className="label">Recovery Actions ({data.recoveryActions.length})</span>
          </div>
          {data.recoveryActions.map(ra => (
            <div key={ra.id} style={{ padding: '11px 18px', borderBottom: '1px solid var(--bg-border)15' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 2 }}>
                <span style={{
                  fontSize: 11, fontWeight: 700, color: 'var(--accent-blue)',
                  fontFamily: 'var(--font-mono)', letterSpacing: '0.04em',
                }}>{ra.action}</span>
                <span style={{ fontSize: 10, color: 'var(--text-muted)', marginLeft: 'auto' }}>
                  {timeAgo(ra.executedAt)}
                </span>
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{ra.reason}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
