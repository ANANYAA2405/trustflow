'use client';

import { useState, useRef, useEffect } from 'react';
import { formatCurrency, getStateColor } from '@/lib/utils';

interface Message {
  role: 'user' | 'agent' | 'system';
  content: string;
  timestamp: Date;
  type?: 'text' | 'intent-preview' | 'auth-result' | 'payment-result' | 'blocked';
  data?: Record<string, unknown>;
}

interface IntentData {
  id: string;
  purpose: string;
  maximumAmount: number;
  currency: string;
  quantityLimit: number;
  validityMinutes: number;
  expiresAt: string;
  aiInterpretation: {
    category: string;
    merchant: string;
    provider: string;
    confidence: string;
  };
}

interface TransactionData {
  id: string;
  traceId: string;
  currentState: string;
  amount: number;
  razorpayOrderId: string;
}

const DEMO_SUGGESTIONS = [
  'Buy groceries under ₹2,000',
  'Purchase headphones under ₹5,000',
  'Order food under ₹800',
  'Book a cab under ₹400',
  'Buy books under ₹1,500',
];

function IntentPreview({ intent, onApprove, onReject, onEdit }: {
  intent: IntentData;
  onApprove: () => void;
  onReject: () => void;
  onEdit: () => void;
}) {
  const expiresIn = Math.max(0, Math.round((new Date(intent.expiresAt).getTime() - Date.now()) / 60000));

  return (
    <div style={{
      background: 'var(--bg-elevated)',
      border: '1px solid var(--bg-border)',
      borderRadius: '12px',
      overflow: 'hidden',
      maxWidth: '440px',
    }}>
      <div style={{
        padding: '12px 16px',
        background: 'rgba(59,127,255,0.06)',
        borderBottom: '1px solid var(--bg-border)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
      }}>
        <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--accent-blue)', letterSpacing: '0.06em' }}>
          INTENT CONTRACT v1
        </span>
        <span style={{
          fontSize: '10px', color: 'var(--text-muted)',
          background: 'var(--bg-surface)', padding: '2px 8px', borderRadius: '4px',
        }}>
          #{intent.id.slice(-6).toUpperCase()}
        </span>
      </div>

      <div style={{ padding: '16px' }}>
        {[
          { label: 'Purpose', value: intent.purpose },
          { label: 'Maximum', value: formatCurrency(intent.maximumAmount, intent.currency), highlight: true },
          { label: 'Currency', value: intent.currency },
          { label: 'Quantity', value: intent.quantityLimit.toString() },
          { label: 'Merchant', value: (intent.aiInterpretation?.merchant) || 'Demo Merchant' },
          { label: 'Valid For', value: `${expiresIn} min` },
          { label: 'Recovery', value: 'Safe recovery allowed', positive: true },
          { label: 'Interpreted by', value: intent.aiInterpretation?.provider || 'AI Parser', muted: true },
        ].map(row => (
          <div key={row.label} style={{
            display: 'flex', justifyContent: 'space-between', alignItems: 'center',
            padding: '6px 0',
            borderBottom: '1px solid var(--bg-border)20',
          }}>
            <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{row.label}</span>
            <span style={{
              fontSize: '12px',
              fontWeight: row.highlight ? 700 : 500,
              color: row.highlight ? 'var(--text-primary)' :
                     row.positive ? 'var(--accent-green)' :
                     row.muted ? 'var(--text-muted)' : 'var(--text-secondary)',
              fontFamily: row.highlight ? 'var(--font-mono)' : 'inherit',
            }}>
              {row.value}
            </span>
          </div>
        ))}
      </div>

      <div style={{ padding: '12px 16px', display: 'flex', gap: '8px', borderTop: '1px solid var(--bg-border)' }}>
        <button onClick={onApprove} style={{
          flex: 1, padding: '8px', background: 'var(--accent-blue)',
          color: '#fff', border: 'none', borderRadius: '8px',
          fontSize: '12px', fontWeight: 600, cursor: 'pointer',
        }}>
          ✓ Authorize
        </button>
        <button onClick={onEdit} style={{
          padding: '8px 12px', background: 'var(--bg-surface)',
          color: 'var(--text-secondary)', border: '1px solid var(--bg-border)',
          borderRadius: '8px', fontSize: '12px', cursor: 'pointer',
        }}>
          Edit
        </button>
        <button onClick={onReject} style={{
          padding: '8px 12px', background: 'rgba(239,68,68,0.1)',
          color: 'var(--accent-red)', border: '1px solid rgba(239,68,68,0.2)',
          borderRadius: '8px', fontSize: '12px', cursor: 'pointer',
        }}>
          Reject
        </button>
      </div>
    </div>
  );
}

export default function AgentConsolePage() {
  const [messages, setMessages] = useState<Message[]>([
    {
      role: 'agent',
      content: "I'm your AI purchasing agent. Tell me what you'd like to buy, and I'll create an intent contract for your authorization.",
      timestamp: new Date(),
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [activeIntent, setActiveIntent] = useState<IntentData | null>(null);
  const [activeTransaction, setActiveTransaction] = useState<TransactionData | null>(null);
  const [simulateFailure, setSimulateFailure] = useState<string>('none');
  const messagesEnd = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEnd.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const addMessage = (msg: Partial<Message>) => {
    setMessages(prev => [...prev, {
      role: 'agent',
      content: '',
      timestamp: new Date(),
      ...msg,
    }]);
  };

  const handleSubmit = async (text?: string) => {
    const request = text || input;
    if (!request.trim() || loading) return;

    setInput('');
    setLoading(true);

    addMessage({ role: 'user', content: request });

    try {
      // Create intent
      addMessage({ role: 'agent', content: 'Interpreting your request...', type: 'text' });

      const intentRes = await fetch('/api/intents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rawRequest: request }),
      });

      const intentData = await intentRes.json();
      if (!intentData.success) throw new Error(intentData.error?.message);

      const intent = intentData.data;
      setActiveIntent(intent);

      // Remove "interpreting" message, add intent preview
      setMessages(prev => {
        const filtered = prev.filter(m => m.content !== 'Interpreting your request...');
        return [...filtered, {
          role: 'agent' as const,
          content: `I've created an intent contract for: "${intent.purpose}" with a maximum of ${formatCurrency(intent.maximumAmount)}. Please review and authorize:`,
          timestamp: new Date(),
          type: 'intent-preview' as const,
          data: intent,
        }];
      });
    } catch (err: unknown) {
      const error = err as Error;
      addMessage({ role: 'agent', content: `Error: ${error.message}. Please try again.` });
    } finally {
      setLoading(false);
    }
  };

  const handleAuthorize = async () => {
    if (!activeIntent) return;
    setLoading(true);

    try {
      const authRes = await fetch(`/api/intents/${activeIntent.id}/authorize`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'APPROVE' }),
      });

      const authData = await authRes.json();
      if (!authData.success) throw new Error(authData.error?.message);

      addMessage({
        role: 'system',
        content: `✓ Intent authorized. Creating transaction and Razorpay order...`,
        type: 'text',
      });

      // Determine amount based on scenario
      // Scenario B: blocked = intentionally exceed max
      // Scenario A/C: realistic amount under max
      const isBlockScenario = simulateFailure === 'blocked';
      let txAmount: number;
      if (isBlockScenario) {
        txAmount = Math.round(activeIntent.maximumAmount * 1.25);
      } else {
        const pct = Math.floor(activeIntent.maximumAmount * 0.693);
        txAmount = Math.max(pct, 100);
      }
      const roundedAmount = Math.round(txAmount / 10) * 10;

      const txRes = await fetch('/api/transactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          intentId: activeIntent.id,
          amount: roundedAmount,
          currency: 'INR',
          merchantName: activeIntent.aiInterpretation?.merchant || 'Demo Merchant',
        }),
      });

      const txData = await txRes.json();

      if (!txData.success) {
        // Could be blocked
        addMessage({
          role: 'system',
          content: '',
          type: 'blocked',
          data: txData.error,
        });
        return;
      }

      const tx = txData.data.transaction;
      setActiveTransaction(tx);

      addMessage({
        role: 'agent',
        content: '',
        type: 'auth-result',
        data: {
          transaction: tx,
          order: txData.data.order,
          amount: roundedAmount,
          simulateFailure,
        },
      });
    } catch (err: unknown) {
      const error = err as Error;
      addMessage({ role: 'agent', content: `Authorization failed: ${error.message}` });
    } finally {
      setLoading(false);
    }
  };

  const handleExecutePayment = async (txId: string, simFailure: string) => {
    setLoading(true);

    try {
      // 'blocked' is a transaction-creation scenario, not execution
      const failure = (simFailure === 'none' || simFailure === 'blocked') ? undefined : simFailure;

      const execRes = await fetch(`/api/transactions/${txId}/execute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          simulateFailure: failure || undefined,
          razorpayPaymentId: !failure ? `pay_DEMO${Date.now().toString(36).toUpperCase()}CAP` : undefined,
        }),
      });

      const execData = await execRes.json();

      if (execData.error?.code === 'PAYMENT_STATE_UNKNOWN') {
        addMessage({
          role: 'system',
          content: '',
          type: 'payment-result',
          data: {
            state: 'PAYMENT_UNKNOWN',
            transactionId: txId,
            explanation: execData.error.explanation,
          },
        });
      } else if (execData.success && execData.data?.state === 'COMPLETED') {
        addMessage({
          role: 'system',
          content: '',
          type: 'payment-result',
          data: { state: 'COMPLETED', transactionId: txId },
        });
      } else if (execData.error?.code === 'PAYMENT_FAILED') {
        addMessage({
          role: 'system',
          content: '',
          type: 'payment-result',
          data: { state: 'PAYMENT_FAILED', transactionId: txId },
        });
      } else {
        addMessage({
          role: 'agent',
          content: execData.data?.message || 'Payment processing...',
        });
      }
    } catch (err: unknown) {
      const error = err as Error;
      addMessage({ role: 'agent', content: `Payment error: ${error.message}` });
    } finally {
      setLoading(false);
    }
  };

  const handleVerify = async (txId: string) => {
    setLoading(true);
    try {
      const verRes = await fetch(`/api/transactions/${txId}/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ simulateResult: 'CAPTURED' }),
      });
      const verData = await verRes.json();

      addMessage({
        role: 'system',
        content: '',
        type: 'payment-result',
        data: {
          state: 'COMPLETED',
          transactionId: txId,
          verified: true,
          duplicatePrevented: verData.data?.duplicatePrevented,
          paymentId: verData.data?.razorpayPaymentId,
        },
      });
    } catch (err: unknown) {
      const error = err as Error;
      addMessage({ role: 'agent', content: `Verification failed: ${error.message}` });
    } finally {
      setLoading(false);
    }
  };

  const renderMessage = (msg: Message, i: number) => {
    if (msg.type === 'intent-preview' && msg.data && activeIntent?.id === (msg.data as unknown as IntentData).id) {
      return (
        <div key={i} style={{ marginBottom: '16px' }}>
          <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginBottom: '8px' }}>
            {msg.content}
          </div>
          <IntentPreview
            intent={msg.data as unknown as IntentData}
            onApprove={handleAuthorize}
            onReject={() => {
              setActiveIntent(null);
              addMessage({ role: 'agent', content: 'Intent rejected. What else can I help you with?' });
            }}
            onEdit={() => {
              addMessage({ role: 'agent', content: 'To edit, type a new amount or change the request.' });
            }}
          />
        </div>
      );
    }

    if (msg.type === 'blocked' && msg.data) {
      const err = msg.data as { message: string; violation: { field: string; expected: number; actual: number; difference: number } };
      return (
        <div key={i} style={{ marginBottom: '16px' }}>
          <div style={{
            background: 'rgba(239,68,68,0.08)',
            border: '1px solid rgba(239,68,68,0.2)',
            borderRadius: '10px',
            padding: '16px',
            maxWidth: '400px',
          }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--accent-red)', letterSpacing: '0.06em', marginBottom: '8px' }}>
              ✕ PAYMENT BLOCKED
            </div>
            <div style={{ fontSize: '13px', color: 'var(--text-primary)', marginBottom: '12px' }}>{err.message}</div>
            {err.violation && (
              <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                <div>Original authorization: <strong style={{ color: 'var(--text-primary)' }}>{formatCurrency(err.violation.expected)}</strong></div>
                <div>Requested: <strong style={{ color: 'var(--accent-red)' }}>{formatCurrency(err.violation.actual)}</strong></div>
                <div>Difference: <strong style={{ color: 'var(--accent-red)' }}>+{formatCurrency(err.violation.difference)}</strong></div>
              </div>
            )}
          </div>
        </div>
      );
    }

    if (msg.type === 'auth-result' && msg.data) {
      const d = msg.data as { transaction: TransactionData; order: { id: string; isDemo: boolean }; amount: number; simulateFailure: string };
      return (
        <div key={i} style={{ marginBottom: '16px' }}>
          <div style={{
            background: 'var(--bg-elevated)',
            border: '1px solid var(--bg-border)',
            borderRadius: '12px',
            padding: '16px',
            maxWidth: '440px',
          }}>
            <div style={{
              display: 'grid', gridTemplateColumns: '1fr 1fr',
              gap: '6px', marginBottom: '14px',
            }}>
              {[
                { label: 'Trace ID', value: d.transaction.traceId, mono: true },
                { label: 'Amount', value: formatCurrency(d.amount), highlight: true },
                { label: 'Authorization', value: '✓ VALID', color: 'var(--accent-green)' },
                { label: 'Razorpay Order', value: d.order.id.slice(0, 20), mono: true, small: true },
              ].map(row => (
                <div key={row.label} style={{ padding: '8px', background: 'var(--bg-surface)', borderRadius: '6px' }}>
                  <div style={{ fontSize: '9px', color: 'var(--text-muted)', letterSpacing: '0.05em', fontWeight: 600 }}>
                    {row.label}
                  </div>
                  <div style={{
                    fontSize: row.small ? '9px' : '12px',
                    fontWeight: row.highlight ? 700 : 500,
                    color: row.color || 'var(--text-primary)',
                    fontFamily: row.mono ? 'var(--font-mono)' : 'inherit',
                    marginTop: '2px',
                    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                  }}>
                    {row.value}
                  </div>
                </div>
              ))}
            </div>

            {d.order.isDemo && (
              <div style={{
                padding: '6px 10px',
                background: 'rgba(245,158,11,0.08)',
                border: '1px solid rgba(245,158,11,0.2)',
                borderRadius: '6px',
                fontSize: '10px', color: 'var(--accent-amber)',
                fontWeight: 600, letterSpacing: '0.04em',
                marginBottom: '12px',
              }}>
                ⚡ SIMULATED DEMO — No real money moves
              </div>
            )}

            <div style={{ marginBottom: '12px' }}>
              <label style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'block', marginBottom: '6px' }}>
                Simulate payment scenario:
              </label>
              <select
                value={simulateFailure}
                onChange={e => setSimulateFailure(e.target.value)}
                style={{
                  width: '100%', padding: '8px',
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--bg-border)',
                  borderRadius: '6px', color: 'var(--text-primary)',
                  fontSize: '12px', cursor: 'pointer',
                }}
              >
                <option value="none">✓ Scenario A — Normal success</option>
                <option value="blocked">✕ Scenario B — Attempt over-amount → BLOCKED</option>
                <option value="timeout">⚠ Scenario C — Timeout → UNKNOWN → Verify</option>
                <option value="failed">✕ Payment failed (definitive)</option>
              </select>
            </div>

            <button
              onClick={() => handleExecutePayment(d.transaction.id, simulateFailure)}
              disabled={loading}
              style={{
                width: '100%', padding: '10px',
                background: loading ? 'var(--bg-surface)' : 'var(--accent-blue)',
                color: loading ? 'var(--text-muted)' : '#fff',
                border: 'none', borderRadius: '8px',
                fontSize: '13px', fontWeight: 700, cursor: loading ? 'not-allowed' : 'pointer',
                letterSpacing: '0.04em',
              }}
            >
              {loading ? 'Processing...' : 'EXECUTE PAYMENT'}
            </button>
          </div>
        </div>
      );
    }

    if (msg.type === 'payment-result' && msg.data) {
      const d = msg.data as {
        state: string;
        transactionId: string;
        explanation?: { decision: string; why: string; whyNotRetry: string; riskPrevented: string; nextAction: string };
        verified?: boolean;
        duplicatePrevented?: boolean;
        paymentId?: string;
      };

      if (d.state === 'PAYMENT_UNKNOWN') {
        return (
          <div key={i} style={{ marginBottom: '16px' }}>
            <div style={{
              background: 'rgba(245,158,11,0.06)',
              border: '1px solid rgba(245,158,11,0.25)',
              borderRadius: '12px',
              padding: '16px',
              maxWidth: '440px',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
                <div className="pulse-amber" style={{ fontSize: '18px' }}>?</div>
                <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--accent-amber)', letterSpacing: '0.06em' }}>
                  PAYMENT STATE UNKNOWN
                </span>
              </div>

              <div style={{ fontSize: '13px', color: 'var(--text-primary)', marginBottom: '12px' }}>
                Payment timeout — state is unresolved.
              </div>

              <div style={{
                background: 'rgba(245,158,11,0.08)', borderRadius: '8px', padding: '10px 12px',
                marginBottom: '12px', fontSize: '12px', color: 'var(--text-secondary)',
              }}>
                <div style={{ fontWeight: 600, color: 'var(--accent-amber)', marginBottom: '4px' }}>
                  DECISION: {d.explanation?.decision || 'WAIT'}
                </div>
                <div><strong>Why not retry:</strong> {d.explanation?.whyNotRetry || 'Original payment may have succeeded.'}</div>
                <div style={{ marginTop: '4px' }}><strong>Risk prevented:</strong> {d.explanation?.riskPrevented}</div>
              </div>

              <button
                onClick={() => handleVerify(d.transactionId)}
                disabled={loading}
                style={{
                  width: '100%', padding: '10px',
                  background: 'rgba(245,158,11,0.15)',
                  color: 'var(--accent-amber)',
                  border: '1px solid rgba(245,158,11,0.3)',
                  borderRadius: '8px',
                  fontSize: '12px', fontWeight: 700, cursor: 'pointer',
                  letterSpacing: '0.04em',
                }}
              >
                VERIFY PAYMENT STATE
              </button>
            </div>
          </div>
        );
      }

      if (d.state === 'COMPLETED') {
        return (
          <div key={i} style={{ marginBottom: '16px' }}>
            <div style={{
              background: 'rgba(34,197,94,0.06)',
              border: '1px solid rgba(34,197,94,0.25)',
              borderRadius: '12px',
              padding: '16px',
              maxWidth: '440px',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
                <div style={{ fontSize: '20px', color: 'var(--accent-green)' }}>✓</div>
                <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--accent-green)', letterSpacing: '0.06em' }}>
                  TRANSACTION COMPLETED
                </span>
              </div>
              {d.verified && (
                <div style={{
                  padding: '8px 12px',
                  background: 'rgba(34,197,94,0.08)',
                  borderRadius: '6px',
                  fontSize: '12px', color: 'var(--text-secondary)',
                  marginBottom: '8px',
                }}>
                  {d.duplicatePrevented
                    ? '✓ Verification confirmed original payment. DUPLICATE PAYMENT PREVENTED.'
                    : '✓ Payment verified and confirmed.'}
                </div>
              )}
              {d.paymentId && (
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                  Payment ID: {d.paymentId}
                </div>
              )}
              <div style={{ marginTop: '10px', fontSize: '12px', color: 'var(--text-muted)' }}>
                Intent successfully completed. What else can I help with?
              </div>
            </div>
          </div>
        );
      }

      if (d.state === 'PAYMENT_FAILED') {
        return (
          <div key={i} style={{ marginBottom: '16px' }}>
            <div style={{
              background: 'rgba(239,68,68,0.06)',
              border: '1px solid rgba(239,68,68,0.25)',
              borderRadius: '12px',
              padding: '16px',
              maxWidth: '440px',
            }}>
              <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--accent-red)', letterSpacing: '0.06em', marginBottom: '8px' }}>
                ✕ PAYMENT FAILED
              </div>
              <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                Payment definitively failed. This was confirmed — safe to retry with a new attempt.
              </div>
            </div>
          </div>
        );
      }
    }

    // Default text message
    const isUser = msg.role === 'user';
    const isSystem = msg.role === 'system';

    return (
      <div key={i} style={{
        marginBottom: '12px',
        display: 'flex',
        justifyContent: isUser ? 'flex-end' : 'flex-start',
      }}>
        {!isUser && (
          <div style={{
            width: '28px', height: '28px',
            background: 'linear-gradient(135deg, #3b7fff, #a855f7)',
            borderRadius: '50%',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: '11px', fontWeight: 700, color: '#fff',
            flexShrink: 0, marginRight: '8px', marginTop: '2px',
          }}>T</div>
        )}
        <div style={{
          maxWidth: '380px',
          padding: '10px 14px',
          background: isUser ? 'var(--accent-blue)' : isSystem ? 'rgba(59,127,255,0.06)' : 'var(--bg-elevated)',
          border: isUser ? 'none' : isSystem ? '1px solid rgba(59,127,255,0.15)' : '1px solid var(--bg-border)',
          borderRadius: isUser ? '12px 12px 2px 12px' : '2px 12px 12px 12px',
          fontSize: '13px',
          color: isUser ? '#fff' : 'var(--text-primary)',
          lineHeight: 1.5,
        }}>
          {msg.content}
        </div>
      </div>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: 'calc(100vh - 30px)', padding: '20px 24px', gap: '14px' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 12 }}>
        <h1 style={{ fontSize: '18px', fontWeight: 700, color: 'var(--text-primary)', letterSpacing: '-0.02em' }}>
          Agent Console
        </h1>
        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          AI purchasing agent — natural language → intent → authorize → execute
        </span>
      </div>

      {/* Suggestions */}
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
        {DEMO_SUGGESTIONS.map(s => (
          <button key={s} onClick={() => handleSubmit(s)} style={{
            padding: '5px 12px',
            background: 'var(--bg-surface)',
            border: '1px solid var(--bg-border)',
            borderRadius: '100px',
            fontSize: '12px', color: 'var(--text-secondary)',
            cursor: 'pointer', transition: 'all 0.12s',
          }}
            onMouseEnter={e => {
              (e.target as HTMLElement).style.borderColor = 'var(--accent-blue)40';
              (e.target as HTMLElement).style.color = 'var(--text-primary)';
            }}
            onMouseLeave={e => {
              (e.target as HTMLElement).style.borderColor = 'var(--bg-border)';
              (e.target as HTMLElement).style.color = 'var(--text-secondary)';
            }}
          >
            {s}
          </button>
        ))}
      </div>

      {/* Messages */}
      <div style={{
        flex: 1,
        background: 'var(--bg-surface)',
        border: '1px solid var(--bg-border)',
        borderRadius: '12px',
        padding: '20px',
        overflow: 'auto',
        minHeight: 0,
      }}>
        {messages.map((msg, i) => renderMessage(msg, i))}
        {loading && (
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', marginBottom: '12px' }}>
            <div style={{
              width: '28px', height: '28px',
              background: 'linear-gradient(135deg, #3b7fff, #a855f7)',
              borderRadius: '50%',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: '11px', fontWeight: 700, color: '#fff',
            }}>T</div>
            <div style={{ display: 'flex', gap: '4px' }}>
              {[0, 1, 2].map(j => (
                <div key={j} style={{
                  width: '6px', height: '6px', borderRadius: '50%',
                  background: 'var(--accent-blue)',
                  animation: `pulse-amber 1s ease-in-out ${j * 0.2}s infinite`,
                  opacity: 0.6,
                }} />
              ))}
            </div>
          </div>
        )}
        <div ref={messagesEnd} />
      </div>

      {/* Input */}
      <div style={{ display: 'flex', gap: '10px' }}>
        <input
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && !e.shiftKey && handleSubmit()}
          placeholder="Tell me what to buy... e.g. 'Buy groceries under ₹2,000'"
          disabled={loading}
          style={{
            flex: 1, padding: '12px 16px',
            background: 'var(--bg-surface)',
            border: '1px solid var(--bg-border)',
            borderRadius: '10px', color: 'var(--text-primary)',
            fontSize: '14px', outline: 'none',
          }}
          onFocus={e => (e.target.style.borderColor = 'rgba(59,127,255,0.5)')}
          onBlur={e => (e.target.style.borderColor = 'var(--bg-border)')}
        />
        <button
          onClick={() => handleSubmit()}
          disabled={loading || !input.trim()}
          style={{
            padding: '12px 20px',
            background: 'var(--accent-blue)',
            color: '#fff', border: 'none',
            borderRadius: '10px', fontSize: '13px',
            fontWeight: 700, cursor: loading || !input.trim() ? 'not-allowed' : 'pointer',
            opacity: loading || !input.trim() ? 0.5 : 1,
            letterSpacing: '0.04em',
          }}
        >
          SEND
        </button>
      </div>
    </div>
  );
}
