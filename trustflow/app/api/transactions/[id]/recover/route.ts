import { NextRequest, NextResponse } from 'next/server';
import db from '@/lib/database';
import { recoveryEngine } from '@/lib/recovery';
import { TransactionState } from '@/lib/state-machine';

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;

    const transaction = await db.transaction.findUnique({ id });
    if (!transaction) {
      return NextResponse.json({ success: false, error: { code: 'NOT_FOUND', message: 'Transaction not found' } }, { status: 404 });
    }

    const tx = transaction as Record<string, unknown>;
    const intent = tx.intent as Record<string, unknown> | null;
    const paymentAttempts = tx.paymentAttempts as Record<string, unknown>[] || [];
    const lastAttempt = paymentAttempts[0];

    const decision = recoveryEngine.decide({
      state: tx.currentState as TransactionState,
      failureCode: lastAttempt?.failureCode as string | undefined,
      failureReason: lastAttempt?.failureReason as string | undefined,
      amount: tx.amount as number,
      intentMaximum: (intent?.maximumAmount as number) ?? 0,
      intentExpiresAt: (intent?.expiresAt as Date) ?? new Date(),
      attemptCount: paymentAttempts.length,
      isUnresolved: tx.currentState === 'PAYMENT_UNKNOWN',
      razorpayPaymentId: tx.razorpayPaymentId as string | undefined,
    });

    await db.recoveryAction.create({
      transactionId: id,
      action: decision.action,
      reason: decision.reason,
      metadata: decision,
    });

    if (decision.action !== 'STOP' && tx.currentState !== 'RECOVERY_IN_PROGRESS') {
      await db.transaction.update({ where: { id }, data: { currentState: 'RECOVERY_IN_PROGRESS', updatedAt: new Date() } });
    }

    await db.auditEvent.create({
      transactionId: id,
      intentId: tx.intentId,
      eventType: 'RECOVERY_DECISION',
      previousState: tx.currentState,
      newState: 'RECOVERY_IN_PROGRESS',
      source: 'RECOVERY_ENGINE',
      actor: 'SYSTEM',
      reason: decision.reason,
      metadata: { decision },
    });

    return NextResponse.json({ success: true, data: { decision, transactionId: id } });
  } catch (error) {
    console.error('Recovery error:', error);
    return NextResponse.json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Recovery failed' } }, { status: 500 });
  }
}
