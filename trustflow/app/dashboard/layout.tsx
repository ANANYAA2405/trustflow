'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const NAV = [
  { href: '/dashboard',              icon: '◈', label: 'Overview' },
  { href: '/dashboard/agent',        icon: '◎', label: 'Agent Console' },
  { href: '/dashboard/transactions', icon: '≡', label: 'Transactions' },
  { href: '/dashboard/intents',      icon: '◇', label: 'Intent Contracts' },
  { href: '/dashboard/recovery',     icon: '↻', label: 'Recovery Center' },
  { href: '/dashboard/simulator',    icon: '⚡', label: 'Failure Simulator' },
  { href: '/dashboard/audit',        icon: '◉', label: 'Audit Ledger' },
  { href: '/dashboard/analytics',    icon: '▦', label: 'Analytics' },
];

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const path = usePathname();

  return (
    <div style={{ display: 'flex', height: '100vh', overflow: 'hidden', background: 'var(--bg-base)' }}>
      {/* Sidebar */}
      <aside style={{
        width: 220,
        flexShrink: 0,
        display: 'flex',
        flexDirection: 'column',
        borderRight: '1px solid var(--bg-border)',
        background: 'var(--bg-surface)',
        overflow: 'hidden',
      }}>
        {/* Logo */}
        <div style={{ padding: '20px 18px 16px', borderBottom: '1px solid var(--bg-border)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '6px' }}>
            <div style={{
              width: 28, height: 28,
              background: 'linear-gradient(135deg, #3b7fff 0%, #6b9fff 100%)',
              borderRadius: 7,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 14, fontWeight: 800, color: '#fff',
              flexShrink: 0,
            }}>T</div>
            <div>
              <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)', letterSpacing: '-0.02em' }}>TRUSTFLOW</div>
            </div>
          </div>
          <div style={{
            display: 'inline-flex', alignItems: 'center', gap: 5,
            padding: '2px 8px', borderRadius: 100,
            background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.2)',
            fontSize: 9, fontWeight: 700, letterSpacing: '0.08em', color: 'var(--accent-amber)',
          }}>
            <span className="pulse-amber" style={{ width: 5, height: 5 }} />
            DEMO MODE
          </div>
        </div>

        {/* Navigation */}
        <nav style={{ padding: '10px 10px', flex: 1, overflowY: 'auto' }}>
          <div className="label" style={{ padding: '6px 8px 4px', marginBottom: 4 }}>Navigation</div>
          {NAV.map(({ href, icon, label }) => {
            const active = href === '/dashboard' ? path === href : path.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                className={`nav-link ${active ? 'active' : ''}`}
                style={{ marginBottom: 2 }}
              >
                <span style={{ fontSize: 13, opacity: 0.8, width: 16, textAlign: 'center' }}>{icon}</span>
                {label}
              </Link>
            );
          })}
        </nav>

        {/* Principle footer */}
        <div style={{
          padding: '12px 14px',
          borderTop: '1px solid var(--bg-border)',
          fontSize: 10,
          color: 'var(--text-muted)',
          lineHeight: 1.6,
          letterSpacing: '0.01em',
        }}>
          <div style={{ fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 4, fontSize: 10 }}>Core Principle</div>
          <div style={{ fontStyle: 'italic' }}>UNKNOWN ≠ FAILED</div>
          <div>Never retry blindly.</div>
          <div>Verify first.</div>
        </div>
      </aside>

      {/* Main content */}
      <main style={{ flex: 1, overflow: 'auto', display: 'flex', flexDirection: 'column' }}>
        <div style={{
          background: 'rgba(245,158,11,0.07)',
          borderBottom: '1px solid rgba(245,158,11,0.1)',
          padding: '5px 20px',
          fontSize: 10,
          fontWeight: 700,
          letterSpacing: '0.07em',
          color: '#c07a08',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          flexShrink: 0,
        }}>
          <span style={{ fontSize: 8 }}>◆</span>
          SIMULATED DEMO — NO REAL MONEY MOVES — TEST MODE ONLY
        </div>
        <div style={{ flex: 1, overflow: 'auto' }}>
          {children}
        </div>
      </main>
    </div>
  );
}
