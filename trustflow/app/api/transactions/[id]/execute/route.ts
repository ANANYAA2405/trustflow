import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import db from '@/lib/database';
import { validateTransition, TransactionState } from '@/lib/state-machine';
import { buildAttemptKey } from '@/lib/idempotency';

const ExecuteSchema = z.object({
  razorpayPaymentId: z.string().optional(),
  razorpaySignature: z.string().optional(),
  simulateFailure: z.enum(['timeout', 'failed', 'unknown', 'success']).optional(),
});

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const validated = ExecuteSchema.parse(body);

    const transaction = await db.transaction.findUnique({ id });
    if (!transaction) {
      return NextResponse.json({ success: false, error: { code: 'NOT_FOUND', message: 'Transaction not found' } }, { status: 404 });
    }

    const tx = transaction as Record<string, unknown>;

    try {
      validateTransition(tx.currentState as TransactionState, 'PAYMENT_INITIATED');
    } catch {
      return NextResponse.json({
        success: false,
        error: { code: 'INVALID_STATE_TRANSITION', message: `Cannot initiate payment from state: ${tx.currentState}`, retryable: false, action: 'CHECK_STATE' },
      }, { status: 400 });
    }

    const attemptCount = await db.paymentAttempt.count({ where: { transactionId: id } });
    const attemptKey = buildAttemptKey(id, attemptCount + 1);

    const attempt = await db.paymentAttempt.create({
      transactionId: id,
      amount: tx.amount,
      currency: tx.currency,
      status: 'INITIATED',
      attemptNumber: attemptCount + 1,
      idempotencyKey: attemptKey,
      razorpayOrderId: tx.razorpayOrderId,
    });

    const attemptRecord = attempt as Record<string, unknown>;

    await db.transaction.update({ where: { id }, data: { currentState: 'PAYMENT_INITIATED', updatedAt: new Date() } });

    await db.auditEvent.create({
      transactionId: id,
      intentId: tx.intentId,
      eventType: 'PAYMENT_INITIATED',
      previousState: tx.currentState,
      newState: 'PAYMENT_INITIATED',
      source: 'API',
      actor: 'SYSTEM',
      reason: `Payment attempt #${attemptCount + 1} initiated`,
      metadata: { attemptId: attemptRecord.id, attemptNumber: attemptCount + 1 },
    });

    if (validated.simulateFailure === 'timeout' || validated.simulateFailure === 'unknown') {
      await new Promise(resolve => setTimeout(resolve, 500));

      await db.transaction.update({ where: { id }, data: { currentState: 'PAYMENT_UNKNOWN' } });
      await db.paymentAttempt.update({ where: { id: attemptRecord.id as string }, data: { status: 'UNKNOWN', failureReason: 'Gateway response timeout' } });
      await db.auditEvent.createMany({ data: [
        {
          transactionId: id,
          intentId: tx.intentId,
          eventType: 'PAYMENT_TIMEOUT',
          previousState: 'PAYMENT_INITIATED',
          newState: 'PAYMENT_UNKNOWN',
          source: 'SYSTEM',
          actor: 'SYSTEM',
          reason: 'Payment gateway response timeout — state is UNKNOWN',
          metadata: { attemptId: attemptRecord.id, simulationType: 'timeout' },
        },
        {
          transactionId: id,
          intentId: tx.intentId,
          eventType: 'RETRY_BLOCKED',
          source: 'RECOVERY_ENGINE',
          actor: 'SYSTEM',
          reason: 'Retry suspended: original payment may have succeeded. Verifying before any retry.',
          metadata: { principle: 'UNKNOWN ≠ FAILED' },
        },
      ]});
      await db.demoMetrics.upsert({
        where: { id: 'global' },
        update: { unknownStates: { increment: 1 } },
        create: { id: 'global', unknownStates: 1 },
      });

      return NextResponse.json({
        success: false,
        error: {
          code: 'PAYMENT_STATE_UNKNOWN',
          message: 'Payment status could not be confirmed. Gateway response timeout.',
          retryable: false,
          action: 'VERIFY',
          transactionId: id,
          state: 'PAYMENT_UNKNOWN',
          explanation: {
            decision: 'WAIT',
            why: 'Payment state is unresolved.',
            whyNotRetry: 'Original payment may have succeeded.',
            riskPrevented: `Potential duplicate debit of ₹${tx.amount}`,
            nextAction: 'Verify payment state with Razorpay',
          },
        },
      }, { status: 202 });
    }

    if (validated.simulateFailure === 'failed') {
      await db.transaction.update({ where: { id }, data: { currentState: 'PAYMENT_FAILED' } });
      await db.paymentAttempt.update({ where: { id: attemptRecord.id as string }, data: { status: 'FAILED', failureCode: 'GATEWAY_ERROR', failureReason: 'Simulated payment failure' } });
      await db.auditEvent.create({
        transactionId: id,
        intentId: tx.intentId,
        eventType: 'PAYMENT_FAILED',
        previousState: 'PAYMENT_INITIATED',
        newState: 'PAYMENT_FAILED',
        source: 'SIMULATION',
        actor: 'SYSTEM',
        reason: 'Simulated payment failure',
        metadata: { simulationType: 'failed' },
      });

      return NextResponse.json({
        success: false,
        error: { code: 'PAYMENT_FAILED', message: 'Payment definitively failed.', retryable: true, action: 'RETRY', transactionId: id, state: 'PAYMENT_FAILED' },
      }, { status: 402 });
    }

    if (validated.razorpayPaymentId) {
      const paymentId = validated.razorpayPaymentId;
      const isDemo = paymentId.includes('DEMO') || !paymentId.startsWith('pay_');

      await db.transaction.update({ where: { id }, data: { currentState: 'PAYMENT_CAPTURED', razorpayPaymentId: paymentId, updatedAt: new Date() } });
      await db.paymentAttempt.update({ where: { id: attemptRecord.id as string }, data: { status: 'CAPTURED', razorpayPaymentId: paymentId } });
      await db.auditEvent.createMany({ data: [{
        transactionId: id,
        intentId: tx.intentId,
        eventType: 'PAYMENT_CAPTURED',
        previousState: 'PAYMENT_INITIATED',
        newState: 'PAYMENT_CAPTURED',
        source: isDemo ? 'SIMULATION' : 'RAZORPAY',
        actor: 'SYSTEM',
        reason: 'Payment captured successfully',
        metadata: { paymentId, isDemo },
      }]});
      await db.intentContract.update({ where: { id: tx.intentId as string }, data: { status: 'COMPLETED' } });
      await db.transaction.update({ where: { id }, data: { currentState: 'COMPLETED', completedAt: new Date() } });
      await db.auditEvent.create({
        transactionId: id,
        intentId: tx.intentId,
        eventType: 'INTENT_COMPLETED',
        previousState: 'PAYMENT_CAPTURED',
        newState: 'COMPLETED',
        source: 'SYSTEM',
        actor: 'SYSTEM',
        reason: 'Intent completed successfully',
      });
      await db.demoMetrics.upsert({
        where: { id: 'global' },
        update: { completedIntents: { increment: 1 } },
        create: { id: 'global', completedIntents: 1 },
      });

      return NextResponse.json({
        success: true,
        data: { state: 'COMPLETED', transactionId: id, razorpayPaymentId: paymentId, isDemo, message: 'Transaction completed successfully' },
      });
    }

    return NextResponse.json({
      success: true,
      data: { state: 'PAYMENT_INITIATED', transactionId: id, attemptId: attemptRecord.id, message: 'Payment initiated. Proceed with Razorpay checkout.' },
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ success: false, error: { code: 'VALIDATION_ERROR', message: error.message } }, { status: 400 });
    }
    console.error('Execution error:', error);
    return NextResponse.json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Execution failed' } }, { status: 500 });
  }
}
