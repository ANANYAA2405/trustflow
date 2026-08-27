'use client';

import { useEffect, useState, useCallback } from 'react';
import { timeAgo } from '@/lib/utils';

interface AuditEvent {
  id: string; eventType: string; previousState?: string; newState?: string;
  source: string; actor: string; reason?: string; metadata?: unknown;
  transactionId?: string; intentId?: string; createdAt: string;
  transaction?: { traceId: string; amount: number };
  intent?: { purpose: string };
}

const EVENT_COLORS: Record<string, string> = {
  COMPLETED: 'var(--accent-green)', INTENT_COMPLETED: 'var(--accent-green)',
  PAYMENT_CAPTURED: 'var(--accent-green)', VERIFICATION_COMPLETE: 'var(--accent-green)',
  PAYMENT_UNKNOWN: 'var(--accent-amber)', RETRY_BLOCKED: 'var(--accent-amber)',
  VERIFICATION_STARTED: 'var(--accent-amber)', PAYMENT_TIMEOUT: 'var(--accent-amber)',
  TRANSACTION_BLOCKED: 'var(--accent-red)', PAYMENT_FAILED: 'var(--accent-red)',
  DUPLICATE_PREVENTED: 'var(--accent-red)', WEBHOOK_STATE_TRANSITION_REJECTED: 'var(--accent-red)',
  INTENT_AUTHORIZED: 'var(--accent-blue)', TRANSACTION_CREATED: 'var(--accent-blue)',
  ORDER_CREATED: 'var(--accent-blue)', PAYMENT_INITIATED: 'var(--accent-blue)',
};

function eventColor(eventType: string): string {
  for (const [k, v] of Object.entries(EVENT_COLORS)) {
    if (eventType.includes(k)) return v;
  }
  return 'var(--bg-border)';
}

const SOURCE_OPTS = ['', 'API', 'SYSTEM', 'RAZORPAY', 'WEBHOOK', 'SIMULATION', 'AUTHORIZATION_ENGINE', 'RECOVERY_ENGINE', 'IDEMPOTENCY_ENGINE'];

export default function AuditPage() {
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [source, setSource] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const params = new URLSearchParams({ limit: '200' });
      if (source) params.set('source', source);
      const res = await fetch('/api/audit?' + params);
      const data = await res.json();
      if (data.success) setEvents(data.data);
    } catch {} finally { setLoading(false); }
  }, [source]);

  useEffect(() => { load(); const t = setInterval(load, 5000); return () => clearInterval(t); }, [load]);

  const filtered = events.filter(e =>
    !search || e.eventType.toLowerCase().includes(search.toLowerCase()) ||
    e.reason?.toLowerCase().includes(search.toLowerCase()) ||
    e.source.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div style={{ padding: '28px 32px', maxWidth: 1000 }}>
      <div style={{ marginBottom: 20 }}>
        <h1 style={{ fontSize: 20, fontWeight: 700, color: 'var(--text-primary)', letterSpacing: '-0.03em', marginBottom: 4 }}>
          Audit Ledger
        </h1>
        <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>
          Immutable event log — every state change, authorization decision, and recovery action.
        </p>
      </div>

      {/* Filters */}
      <div style={{ display: 'flex', gap: 10, marginBottom: 16 }}>
        <input
          type="text"
          placeholder="Search events, reasons..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          style={{
            flex: 1, padding: '8px 12px',
            background: 'var(--bg-surface)', border: '1px solid var(--bg-border)',
            borderRadius: 'var(--r-sm)', color: 'var(--text-primary)', fontSize: 13,
          }}
        />
        <select
          value={source}
          onChange={e => setSource(e.target.value)}
          style={{
            padding: '8px 10px',
            background: 'var(--bg-surface)', border: '1px solid var(--bg-border)',
            borderRadius: 'var(--r-sm)', color: 'var(--text-secondary)', fontSize: 12,
            cursor: 'pointer',
          }}
        >
          {SOURCE_OPTS.map(s => <option key={s} value={s}>{s || 'All sources'}</option>)}
        </select>
        <div style={{
          padding: '8px 14px',
          background: 'var(--bg-surface)', border: '1px solid var(--bg-border)',
          borderRadius: 'var(--r-sm)', fontSize: 12, color: 'var(--text-muted)',
          display: 'flex', alignItems: 'center',
        }}>
          <span className="pulse-green" style={{ marginRight: 6 }} />
          {filtered.length} events
        </div>
      </div>

      {/* Events list */}
      <div style={{
        background: 'var(--bg-surface)', border: '1px solid var(--bg-border)',
        borderRadius: 'var(--r-lg)', overflow: 'hidden',
      }}>
        {loading ? (
          <div style={{ padding: 16 }}>
            {[1,2,3,4,5].map(i => <div key={i} className="skeleton" style={{ height: 48, marginBottom: 6 }} />)}
          </div>
        ) : filtered.length === 0 ? (
          <div style={{ padding: '48px 24px', textAlign: 'center' }}>
            <div style={{ fontSize: 28, marginBottom: 10, opacity: 0.3 }}>◉</div>
            <div style={{ fontSize: 14, color: 'var(--text-secondary)', marginBottom: 4 }}>No audit events yet</div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Events will appear as transactions are created and processed</div>
          </div>
        ) : (
          filtered.map((event, i) => {
            const col = eventColor(event.eventType);
            const isExpanded = expandedId === event.id;
            const hasMetadata = !!(event.metadata && Object.keys(event.metadata as object).length > 0);
            const isKey = ['UNKNOWN','RETRY_BLOCKED','DUPLICATE_PREVENTED','VERIFICATION','BLOCKED','COMPLETED'].some(k => event.eventType.includes(k));

            return (
              <div key={event.id} style={{ borderBottom: i < filtered.length - 1 ? '1px solid var(--bg-border)12' : 'none' }}>
                <div
                  style={{
                    display: 'flex', gap: 12, padding: '10px 16px', alignItems: 'flex-start',
                    background: isKey ? `${col}06` : 'transparent',
                    cursor: hasMetadata ? 'pointer' : 'default',
                    transition: 'background 0.1s',
                  }}
                  onClick={() => hasMetadata && setExpandedId(isExpanded ? null : event.id)}
                >
                  {/* Time */}
                  <div style={{
                    fontSize: 10, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)',
                    whiteSpace: 'nowrap', width: 64, flexShrink: 0, paddingTop: 2,
                  }}>
                    {new Date(event.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })}
                  </div>

                  {/* Dot */}
                  <div style={{
                    width: 6, height: 6, borderRadius: '50%', background: col,
                    flexShrink: 0, marginTop: 5,
                    boxShadow: isKey ? `0 0 5px ${col}50` : 'none',
                  }} />

                  {/* Body */}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 1 }}>
                      <span style={{
                        fontSize: 11, fontWeight: isKey ? 700 : 600,
                        color: col, letterSpacing: '0.03em', fontFamily: 'var(--font-mono)',
                      }}>{event.eventType}</span>
                      {event.previousState && event.newState && (
                        <span style={{ fontSize: 9, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                          {event.previousState} → {event.newState}
                        </span>
                      )}
                    </div>
                    {event.reason && (
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.4 }}>{event.reason}</div>
                    )}
                  </div>

                  {/* Source / actor */}
                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 2 }}>{event.source}</div>
                    <div style={{ fontSize: 9, color: 'var(--text-muted)', opacity: 0.6 }}>{timeAgo(event.createdAt)}</div>
                  </div>
                </div>

                {isExpanded && hasMetadata && (
                  <div style={{
                    padding: '0 16px 12px 92px',
                    fontSize: 10, fontFamily: 'var(--font-mono)',
                    color: 'var(--text-muted)', lineHeight: 1.6,
                    background: `${col}04`,
                  }}>
                    <pre style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>
                      {String(JSON.stringify(event.metadata, null, 2))}
                    </pre>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
