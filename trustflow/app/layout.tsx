import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'TRUSTFLOW — Trusted Agentic Payment Execution',
  description: 'AI can decide. Users can authorize. Razorpay can execute. TRUSTFLOW makes sure the transaction actually completes — safely.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body style={{ background: 'var(--bg-base)', minHeight: '100vh' }}>
        {children}
      </body>
    </html>
  );
}
