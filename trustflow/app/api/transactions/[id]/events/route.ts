import { NextRequest, NextResponse } from 'next/server';
import db from '@/lib/database';

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;

    const transaction = await db.transaction.findUnique({ id });
    if (!transaction) {
      return NextResponse.json({ success: false, error: { code: 'NOT_FOUND', message: 'Transaction not found' } }, { status: 404 });
    }

    const events = await db.auditEvent.findMany({ where: { transactionId: id }, take: 200 });
    const tx = transaction as Record<string, unknown>;
    const attempts = (tx.paymentAttempts as unknown[]) ?? [];
    const recoveryActions = (tx.recoveryActions as unknown[]) ?? [];

    return NextResponse.json({
      success: true,
      data: { transaction, events, attempts, recoveryActions },
    });
  } catch (error) {
    console.error('Events fetch error:', error);
    return NextResponse.json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Failed to fetch events' } }, { status: 500 });
  }
}
