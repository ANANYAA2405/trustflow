import { NextRequest, NextResponse } from 'next/server';
import db from '@/lib/database';
import { razorpay } from '@/lib/razorpay';
import { recoveryEngine } from '@/lib/recovery';
import { TransactionState } from '@/lib/state-machine';

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const simulateResult = body.simulateResult as 'CAPTURED' | 'FAILED' | 'STILL_UNKNOWN' | undefined;

    const transaction = await db.transaction.findUnique({ id });
    if (!transaction) {
      return NextResponse.json({ success: false, error: { code: 'NOT_FOUND', message: 'Transaction not found' } }, { status: 404 });
    }

    const tx = transaction as Record<string, unknown>;
    const intent = tx.intent as Record<string, unknown> | null;
    const paymentAttempts = tx.paymentAttempts as unknown[] || [];

    if (tx.currentState !== 'PAYMENT_UNKNOWN') {
      return NextResponse.json({
        success: false,
        error: { code: 'INVALID_STATE', message: `Verification only applicable for PAYMENT_UNKNOWN state. Current: ${tx.currentState}` },
      }, { status: 400 });
    }

    await db.auditEvent.create({
      transactionId: id,
      intentId: tx.intentId,
      eventType: 'VERIFICATION_STARTED',
      source: 'RECOVERY_ENGINE',
      actor: 'SYSTEM',
      reason: 'Verifying payment state with Razorpay before any retry',
      metadata: { principle: 'UNKNOWN ≠ FAILED — must verify before acting' },
    });

    let verificationResult: 'CAPTURED' | 'FAILED' | 'STILL_UNKNOWN';
    let razorpayStatus: string | null = null;

    if (simulateResult) {
      verificationResult = simulateResult;
    } else if (tx.razorpayOrderId) {
      try {
        const orderPayments = await razorpay.fetchOrderPayments(tx.razorpayOrderId as string);
        if (orderPayments.items.length > 0) {
          const latestPayment = orderPayments.items[0];
          razorpayStatus = latestPayment.status;
          verificationResult = latestPayment.status === 'captured' ? 'CAPTURED' : latestPayment.status === 'failed' ? 'FAILED' : 'STILL_UNKNOWN';
        } else {
          verificationResult = 'STILL_UNKNOWN';
        }
      } catch {
        verificationResult = 'STILL_UNKNOWN';
      }
    } else {
      verificationResult = 'CAPTURED';
    }

    const context = {
      state: tx.currentState as TransactionState,
      amount: tx.amount as number,
      intentMaximum: (intent?.maximumAmount as number) ?? 0,
      intentExpiresAt: (intent?.expiresAt as Date) ?? new Date(),
      attemptCount: paymentAttempts.length,
      isUnresolved: true,
      razorpayPaymentId: tx.razorpayPaymentId as string | undefined,
    };

    const decision = recoveryEngine.afterVerification(verificationResult, context);

    let newState: TransactionState;
    let paymentId = tx.razorpayPaymentId as string | null;

    switch (verificationResult) {
      case 'CAPTURED':
        newState = 'PAYMENT_CAPTURED';
        if (!paymentId) paymentId = `pay_DEMO${Date.now().toString(36).toUpperCase()}CAP`;
        break;
      case 'FAILED':
        newState = 'PAYMENT_FAILED';
        break;
      case 'STILL_UNKNOWN':
        newState = 'RECOVERY_REQUIRED';
        break;
    }

    await db.transaction.update({ where: { id }, data: { currentState: newState, razorpayPaymentId: paymentId ?? undefined, updatedAt: new Date() } });

    await db.auditEvent.create({
      transactionId: id,
      intentId: tx.intentId,
      eventType: 'VERIFICATION_COMPLETE',
      previousState: 'PAYMENT_UNKNOWN',
      newState,
      source: razorpayStatus ? 'RAZORPAY' : 'SIMULATION',
      actor: 'SYSTEM',
      reason: `Verification result: ${verificationResult}. ${decision.reason}`,
      metadata: { verificationResult, decision, razorpayStatus, paymentId },
    });

    if (verificationResult === 'CAPTURED') {
      await db.transaction.update({ where: { id }, data: { currentState: 'COMPLETED', completedAt: new Date() } });
      await db.intentContract.update({ where: { id: tx.intentId as string }, data: { status: 'COMPLETED' } });
      await db.auditEvent.create({
        transactionId: id,
        intentId: tx.intentId,
        eventType: 'INTENT_COMPLETED',
        previousState: 'PAYMENT_CAPTURED',
        newState: 'COMPLETED',
        source: 'SYSTEM',
        actor: 'SYSTEM',
        reason: 'Original payment confirmed. Duplicate payment prevented. Intent completed.',
      });
      await db.demoMetrics.upsert({
        where: { id: 'global' },
        update: { completedIntents: { increment: 1 }, unknownStatesResolved: { increment: 1 }, recoveredTransactions: { increment: 1 }, totalRecoveredRevenue: { increment: tx.amount as number }, duplicatesPrevented: { increment: 1 } },
        create: { id: 'global', completedIntents: 1, unknownStatesResolved: 1, recoveredTransactions: 1, totalRecoveredRevenue: tx.amount, duplicatesPrevented: 1 },
      });
    }

    return NextResponse.json({
      success: true,
      data: {
        verificationResult,
        newState: verificationResult === 'CAPTURED' ? 'COMPLETED' : newState,
        decision,
        razorpayPaymentId: paymentId,
        message: decision.reason,
        duplicatePrevented: verificationResult === 'CAPTURED',
      },
    });
  } catch (error) {
    console.error('Verification error:', error);
    return NextResponse.json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Verification failed' } }, { status: 500 });
  }
}
