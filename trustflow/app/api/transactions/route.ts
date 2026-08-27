import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import db from '@/lib/database';
import { authorizationEngine } from '@/lib/authorization';
import { generateIdempotencyKey, generateTraceId } from '@/lib/idempotency';
import { razorpay } from '@/lib/razorpay';

const CreateTransactionSchema = z.object({
  intentId: z.string(),
  amount: z.number().positive(),
  currency: z.string().default('INR'),
  merchantId: z.string().optional(),
  merchantName: z.string().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const validated = CreateTransactionSchema.parse(body);

    const intent = await db.intentContract.findUnique({ id: validated.intentId });
    if (!intent) {
      return NextResponse.json(
        { success: false, error: { code: 'NOT_FOUND', message: 'Intent contract not found' } },
        { status: 404 }
      );
    }

    const existingCount = await db.intentContract.count({ where: { intentId: validated.intentId } });

    const authResult = authorizationEngine.authorize(
      {
        intentId: intent.id as string,
        amount: validated.amount,
        currency: validated.currency,
        merchantId: validated.merchantId,
        merchantName: validated.merchantName,
        purpose: intent.purpose as string,
        agentId: intent.agentId as string,
        executionVersion: existingCount + 1,
      },
      {
        id: intent.id as string,
        maximumAmount: intent.maximumAmount as number,
        currency: intent.currency as string,
        purpose: intent.purpose as string,
        merchantId: intent.merchantId as string | undefined,
        quantityLimit: intent.quantityLimit as number,
        expiresAt: intent.expiresAt as Date,
        version: intent.version as number,
        status: intent.status as string,
      },
      existingCount
    );

    const idempotencyKey = generateIdempotencyKey(intent.id as string, existingCount + 1);

    const existingTransaction = await db.transaction.findUnique({ idempotencyKey });
    if (existingTransaction) {
      await db.auditEvent.create({
        transactionId: (existingTransaction as Record<string,unknown>).id,
        intentId: intent.id,
        eventType: 'DUPLICATE_PREVENTED',
        source: 'IDEMPOTENCY_ENGINE',
        actor: 'SYSTEM',
        reason: 'Duplicate transaction attempt detected and blocked',
        metadata: { idempotencyKey, existingState: (existingTransaction as Record<string,unknown>).currentState },
      });
      await db.demoMetrics.upsert({
        where: { id: 'global' },
        update: { duplicatesPrevented: { increment: 1 } },
        create: { id: 'global', duplicatesPrevented: 1 },
      });
      return NextResponse.json({
        success: false,
        error: {
          code: 'DUPLICATE_PREVENTED',
          message: 'DUPLICATE PAYMENT PREVENTED: A transaction with this idempotency key already exists.',
          retryable: false,
          action: 'CHECK_EXISTING',
          existingTransactionId: (existingTransaction as Record<string,unknown>).id,
          existingState: (existingTransaction as Record<string,unknown>).currentState,
        },
      }, { status: 409 });
    }

    if (!authResult.allowed) {
      const traceId = generateTraceId();
      const blockedTx = await db.transaction.create({
        traceId,
        intentId: intent.id,
        agentId: intent.agentId,
        merchantId: validated.merchantId,
        amount: validated.amount,
        currency: validated.currency,
        currentState: 'BLOCKED',
        riskStatus: 'HIGH',
        authorizationStatus: 'BLOCKED',
        executionVersion: existingCount + 1,
        idempotencyKey,
      });
      await db.auditEvent.create({
        transactionId: (blockedTx as Record<string,unknown>).id,
        intentId: intent.id,
        eventType: 'TRANSACTION_BLOCKED',
        previousState: 'INTENT_CREATED',
        newState: 'BLOCKED',
        source: 'AUTHORIZATION_ENGINE',
        actor: 'SYSTEM',
        reason: authResult.reason,
        metadata: { violation: authResult.details, authResult },
      });
      return NextResponse.json({
        success: false,
        error: {
          code: 'AUTHORIZATION_BLOCKED',
          message: authResult.reason,
          retryable: authResult.action === 'REAUTHORIZE',
          action: authResult.action,
          violation: authResult.details,
          transactionId: (blockedTx as Record<string,unknown>).id,
        },
      }, { status: 403 });
    }

    const receipt = `trust_${Date.now().toString(36)}`;
    const order = await razorpay.createOrder({
      amount: validated.amount,
      currency: validated.currency,
      receipt,
      notes: { intentId: intent.id as string, purpose: intent.purpose as string, agentId: intent.agentId as string },
    });

    const traceId = generateTraceId();
    const transaction = await db.transaction.create({
      traceId,
      intentId: intent.id as string,
      agentId: intent.agentId as string,
      merchantId: validated.merchantId,
      razorpayOrderId: order.id,
      amount: validated.amount,
      currency: validated.currency,
      currentState: 'ORDER_CREATED',
      riskStatus: 'LOW',
      authorizationStatus: 'AUTHORIZED',
      executionVersion: existingCount + 1,
      idempotencyKey,
      isSimulated: order.id.includes('DEMO'),
    });

    await db.intentContract.update({ where: { id: intent.id as string }, data: { status: 'ACTIVE' } });

    await db.auditEvent.createMany({ data: [
      {
        transactionId: (transaction as Record<string,unknown>).id,
        intentId: intent.id,
        eventType: 'TRANSACTION_CREATED',
        previousState: 'INTENT_CREATED',
        newState: 'ORDER_CREATED',
        source: 'API',
        actor: 'SYSTEM',
        reason: 'Transaction created and Razorpay order placed',
        metadata: { orderId: order.id, traceId },
      },
      {
        transactionId: (transaction as Record<string,unknown>).id,
        intentId: intent.id,
        eventType: 'AUTHORIZATION_VALIDATED',
        source: 'AUTHORIZATION_ENGINE',
        actor: 'SYSTEM',
        reason: authResult.reason,
      },
      {
        transactionId: (transaction as Record<string,unknown>).id,
        intentId: intent.id,
        eventType: 'ORDER_CREATED',
        source: 'RAZORPAY',
        actor: 'SYSTEM',
        reason: `Razorpay order ${order.id} created`,
        metadata: { order },
      },
    ]});

    return NextResponse.json({
      success: true,
      data: {
        transaction,
        order: { id: order.id, amount: order.amount, currency: order.currency, status: order.status, isDemo: order.id.includes('DEMO') },
        razorpayKeyId: razorpay.getPublicKey(),
      },
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ success: false, error: { code: 'VALIDATION_ERROR', message: error.message } }, { status: 400 });
    }
    console.error('Transaction creation error:', error);
    return NextResponse.json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Failed to create transaction' } }, { status: 500 });
  }
}

export async function GET() {
  try {
    const transactions = await db.transaction.findMany({ take: 50 });
    return NextResponse.json({ success: true, data: transactions });
  } catch (error) {
    console.error('Transaction fetch error:', error);
    return NextResponse.json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Failed to fetch transactions' } }, { status: 500 });
  }
}
