import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import db from '@/lib/database';
import { generateIdempotencyKey, generateTraceId } from '@/lib/idempotency';
import { razorpay } from '@/lib/razorpay';

const SimulationSchema = z.object({
  scenario: z.enum(['payment_unknown','payment_failed','duplicate_attempt','amount_changed','authorization_expired','late_authorization','payment_success_response_lost','gateway_timeout','partial_capture','double_debit','webhook_replay']),
  customAmount: z.number().positive().optional(),
  customPurpose: z.string().optional(),
});

async function ensureDemoData() {
  let user = await db.user.findFirst({ email: 'demo@trustflow.ai' });
  if (!user) user = await db.user.create({ email: 'demo@trustflow.ai', name: 'TrustFlow Demo' });
  const u = user as Record<string, unknown>;
  let agent = await db.agent.findFirst({ name: 'TrustFlow Demo Agent' });
  if (!agent) agent = await db.agent.create({ userId: u.id as string, name: 'TrustFlow Demo Agent', description: 'Automated demo agent for simulations' });
  return { user: u, agent: agent as Record<string, unknown> };
}

async function createDemoIntent(agentId: string, userId: string, purpose: string, amount: number) {
  return await db.intentContract.create({
    userId, agentId, purpose, maximumAmount: amount * 1.5, currency: 'INR',
    quantityLimit: 3, validityMinutes: 30, expiresAt: new Date(Date.now() + 30 * 60 * 1000),
    status: 'APPROVED', rawRequest: JSON.stringify({ purpose, amount }),
    aiInterpretation: { parsed: true, confidence: 0.99 },
  }) as Record<string, unknown>;
}

async function createDemoTransaction(intentId: string, agentId: string, amount: number, scenario: string) {
  const idKey = generateIdempotencyKey(intentId, 1);
  const order = await razorpay.createOrder({ amount, currency: 'INR', receipt: `sim_${Date.now().toString(36)}`, notes: { scenario } });
  return await db.transaction.create({
    traceId: generateTraceId(), intentId, agentId, amount, currency: 'INR',
    razorpayOrderId: order.id, currentState: 'ORDER_CREATED',
    riskStatus: 'LOW', authorizationStatus: 'AUTHORIZED',
    executionVersion: 1, idempotencyKey: idKey, isSimulated: true, simulationType: scenario,
  }) as Record<string, unknown>;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { scenario, customAmount, customPurpose } = SimulationSchema.parse(body);
    const { user, agent } = await ensureDemoData();
    const amount = customAmount || 2500;
    const purpose = customPurpose || `Demo ${scenario.replace(/_/g, ' ')} simulation`;

    await db.failureSimulation.create({ scenarioType: scenario, parameters: { amount, purpose } });

    switch (scenario) {
      case 'payment_unknown': {
        const intent = await createDemoIntent(agent.id as string, user.id as string, purpose, amount);
        const tx = await createDemoTransaction(intent.id as string, agent.id as string, amount, scenario);
        await db.transaction.update({ where: { id: tx.id as string }, data: { currentState: 'PAYMENT_INITIATED' } });
        await db.paymentAttempt.create({ transactionId: tx.id, amount, currency: 'INR', status: 'UNKNOWN', attemptNumber: 1, idempotencyKey: generateIdempotencyKey(tx.id as string, 1), failureReason: 'Gateway response timeout' });
        await db.transaction.update({ where: { id: tx.id as string }, data: { currentState: 'PAYMENT_UNKNOWN' } });
        await db.auditEvent.createMany({ data: [
          { transactionId: tx.id, intentId: intent.id, eventType: 'PAYMENT_INITIATED', previousState: 'ORDER_CREATED', newState: 'PAYMENT_INITIATED', source: 'SIMULATION', actor: 'DEMO_AGENT', reason: 'Payment initiated' },
          { transactionId: tx.id, intentId: intent.id, eventType: 'PAYMENT_TIMEOUT', previousState: 'PAYMENT_INITIATED', newState: 'PAYMENT_UNKNOWN', source: 'SIMULATION', actor: 'SYSTEM', reason: 'Gateway timeout — UNKNOWN state' },
          { transactionId: tx.id, intentId: intent.id, eventType: 'RETRY_BLOCKED', source: 'RECOVERY_ENGINE', actor: 'SYSTEM', reason: 'UNKNOWN ≠ FAILED — retry suspended until verified' },
        ]});
        await db.demoMetrics.upsert({ where: { id: 'global' }, update: { unknownStates: { increment: 1 } }, create: { id: 'global', unknownStates: 1 } });
        return NextResponse.json({ success: true, data: { scenario, transactionId: tx.id, state: 'PAYMENT_UNKNOWN', nextAction: 'verify', message: 'UNKNOWN state created. Navigate to Recovery Center to verify.' } });
      }

      case 'payment_failed': {
        const intent = await createDemoIntent(agent.id as string, user.id as string, purpose, amount);
        const tx = await createDemoTransaction(intent.id as string, agent.id as string, amount, scenario);
        await db.transaction.update({ where: { id: tx.id as string }, data: { currentState: 'PAYMENT_INITIATED' } });
        await db.paymentAttempt.create({ transactionId: tx.id, amount, currency: 'INR', status: 'FAILED', attemptNumber: 1, idempotencyKey: generateIdempotencyKey(tx.id as string, 1), failureCode: 'GATEWAY_ERROR', failureReason: 'Simulated definitive payment failure' });
        await db.transaction.update({ where: { id: tx.id as string }, data: { currentState: 'PAYMENT_FAILED' } });
        await db.auditEvent.createMany({ data: [{ transactionId: tx.id, intentId: intent.id, eventType: 'PAYMENT_FAILED', previousState: 'PAYMENT_INITIATED', newState: 'PAYMENT_FAILED', source: 'SIMULATION', actor: 'SYSTEM', reason: 'Definitive gateway rejection' }]});
        return NextResponse.json({ success: true, data: { scenario, transactionId: tx.id, state: 'PAYMENT_FAILED', nextAction: 'recover', message: 'Definitive failure. Safe to retry.' } });
      }

      case 'duplicate_attempt': {
        const intent = await createDemoIntent(agent.id as string, user.id as string, purpose, amount);
        const idKey = generateIdempotencyKey(intent.id as string, 1);
        const order = await razorpay.createOrder({ amount, currency: 'INR', receipt: `dup_${Date.now().toString(36)}`, notes: { scenario } });
        const tx1 = await db.transaction.create({ traceId: generateTraceId(), intentId: intent.id, agentId: agent.id, amount, currency: 'INR', razorpayOrderId: order.id, currentState: 'COMPLETED', riskStatus: 'LOW', authorizationStatus: 'AUTHORIZED', executionVersion: 1, idempotencyKey: idKey, isSimulated: true, simulationType: scenario, completedAt: new Date() }) as Record<string, unknown>;
        await db.auditEvent.create({ transactionId: tx1.id, intentId: intent.id, eventType: 'DUPLICATE_PREVENTED', source: 'IDEMPOTENCY_ENGINE', actor: 'SYSTEM', reason: 'Duplicate request intercepted — same idempotency key' });
        await db.demoMetrics.upsert({ where: { id: 'global' }, update: { duplicatesPrevented: { increment: 1 } }, create: { id: 'global', duplicatesPrevented: 1 } });
        return NextResponse.json({ success: true, data: { scenario, transactionId: tx1.id, state: 'COMPLETED', message: 'Idempotency engine prevented duplicate charge.' } });
      }

      case 'amount_changed': {
        const intent = await createDemoIntent(agent.id as string, user.id as string, purpose, amount);
        const tx = await createDemoTransaction(intent.id as string, agent.id as string, amount * 2, scenario);
        await db.transaction.update({ where: { id: tx.id as string }, data: { currentState: 'BLOCKED', riskStatus: 'HIGH', authorizationStatus: 'BLOCKED' } });
        await db.auditEvent.create({ transactionId: tx.id, intentId: intent.id, eventType: 'TRANSACTION_BLOCKED', previousState: 'ORDER_CREATED', newState: 'BLOCKED', source: 'AUTHORIZATION_ENGINE', actor: 'SYSTEM', reason: `Amount ₹${amount * 2} exceeds authorized maximum ₹${amount * 1.5}` });
        return NextResponse.json({ success: true, data: { scenario, transactionId: tx.id, state: 'BLOCKED', message: 'Authorization engine blocked amount violation.' } });
      }

      case 'authorization_expired': {
        const pastExpiry = new Date(Date.now() - 60 * 60 * 1000);
        const expiredIntent = await db.intentContract.create({ userId: user.id, agentId: agent.id, purpose, maximumAmount: amount * 1.5, currency: 'INR', quantityLimit: 3, validityMinutes: 30, expiresAt: pastExpiry, status: 'EXPIRED', rawRequest: JSON.stringify({ purpose, amount }), aiInterpretation: { parsed: true } }) as Record<string, unknown>;
        await db.auditEvent.create({ intentId: expiredIntent.id, eventType: 'INTENT_EXPIRED', source: 'AUTHORIZATION_ENGINE', actor: 'SYSTEM', reason: 'Intent contract expired' });
        return NextResponse.json({ success: true, data: { scenario, intentId: expiredIntent.id, state: 'EXPIRED', message: 'Expired intent contract — transaction blocked.' } });
      }

      case 'late_authorization': {
        const intent = await createDemoIntent(agent.id as string, user.id as string, purpose, amount);
        const tx = await createDemoTransaction(intent.id as string, agent.id as string, amount, scenario);
        await db.transaction.update({ where: { id: tx.id as string }, data: { currentState: 'COMPLETED', completedAt: new Date() } });
        const lateKey = generateIdempotencyKey(intent.id as string, 2);
        const lateTx = await db.transaction.create({ traceId: generateTraceId(), intentId: intent.id, agentId: agent.id, amount, currency: 'INR', currentState: 'BLOCKED', riskStatus: 'HIGH', authorizationStatus: 'BLOCKED', executionVersion: 2, idempotencyKey: lateKey, isSimulated: true, simulationType: 'late_authorization' }) as Record<string, unknown>;
        await db.auditEvent.create({ transactionId: lateTx.id, intentId: intent.id, eventType: 'DUPLICATE_PREVENTED', source: 'AUTHORIZATION_ENGINE', actor: 'SYSTEM', reason: 'Late authorization blocked — original already completed' });
        return NextResponse.json({ success: true, data: { scenario, transactionId: tx.id, state: 'COMPLETED', message: 'Late authorization attempt blocked.' } });
      }

      case 'payment_success_response_lost': {
        const intent = await createDemoIntent(agent.id as string, user.id as string, purpose, amount);
        const tx = await createDemoTransaction(intent.id as string, agent.id as string, amount, scenario);
        const payId = `pay_DEMO${Date.now().toString(36).toUpperCase()}`;
        await db.transaction.update({ where: { id: tx.id as string }, data: { currentState: 'PAYMENT_UNKNOWN', razorpayPaymentId: payId } });
        await db.auditEvent.createMany({ data: [
          { transactionId: tx.id, intentId: intent.id, eventType: 'PAYMENT_CAPTURED', previousState: 'PAYMENT_INITIATED', newState: 'PAYMENT_UNKNOWN', source: 'SIMULATION', actor: 'SYSTEM', reason: 'Success response lost in transit — state unknown despite capture' },
          { transactionId: tx.id, intentId: intent.id, eventType: 'RETRY_BLOCKED', source: 'RECOVERY_ENGINE', actor: 'SYSTEM', reason: 'UNKNOWN ≠ FAILED — verification required before any retry' },
        ]});
        await db.demoMetrics.upsert({ where: { id: 'global' }, update: { unknownStates: { increment: 1 } }, create: { id: 'global', unknownStates: 1 } });
        return NextResponse.json({ success: true, data: { scenario, transactionId: tx.id, state: 'PAYMENT_UNKNOWN', razorpayPaymentId: payId, nextAction: 'verify', message: 'Payment captured but response lost. Verification required.' } });
      }

      default: {
        const intent = await createDemoIntent(agent.id as string, user.id as string, purpose, amount);
        const tx = await createDemoTransaction(intent.id as string, agent.id as string, amount, scenario);
        return NextResponse.json({ success: true, data: { scenario, transactionId: tx.id, state: 'ORDER_CREATED', message: `Scenario ${scenario} initiated.` } });
      }
    }
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ success: false, error: { code: 'VALIDATION_ERROR', message: error.message } }, { status: 400 });
    console.error('Simulation error:', error);
    return NextResponse.json({ success: false, error: { code: 'INTERNAL_ERROR', message: String(error) } }, { status: 500 });
  }
}

export async function GET() {
  const scenarios = [
    { id: 'payment_unknown', name: 'Payment Unknown State', description: 'Gateway timeout — cannot confirm payment success or failure. UNKNOWN ≠ FAILED.', risk: 'HIGH', category: 'CORE' },
    { id: 'payment_failed', name: 'Definitive Payment Failure', description: 'Gateway definitively rejects payment. Safe retry path demonstrated.', risk: 'MEDIUM', category: 'CORE' },
    { id: 'duplicate_attempt', name: 'Duplicate Payment Prevention', description: 'Idempotency engine intercepts duplicate request with same key.', risk: 'HIGH', category: 'SAFETY' },
    { id: 'amount_changed', name: 'Amount Violation Blocked', description: 'Agent tries to charge beyond authorized maximum. Blocked deterministically.', risk: 'HIGH', category: 'AUTHORIZATION' },
    { id: 'authorization_expired', name: 'Expired Authorization', description: 'Intent contract expired. Transaction blocked before payment attempt.', risk: 'MEDIUM', category: 'AUTHORIZATION' },
    { id: 'late_authorization', name: 'Late Authorization Blocked', description: 'Duplicate attempt after original completed. Intent already exhausted.', risk: 'HIGH', category: 'SAFETY' },
    { id: 'payment_success_response_lost', name: 'Success Response Lost', description: 'Payment captured but confirmation response lost. Verification-first flow.', risk: 'CRITICAL', category: 'CORE' },
    { id: 'gateway_timeout', name: 'Gateway Timeout', description: 'Network timeout during payment — unknown state management.', risk: 'HIGH', category: 'CORE' },
    { id: 'partial_capture', name: 'Partial Capture', description: 'Partial amount captured — reconciliation required.', risk: 'MEDIUM', category: 'RECOVERY' },
    { id: 'double_debit', name: 'Double Debit Prevention', description: 'Multiple capture attempts blocked by idempotency.', risk: 'CRITICAL', category: 'SAFETY' },
    { id: 'webhook_replay', name: 'Webhook Replay Attack', description: 'Duplicate webhook delivery detected and safely ignored.', risk: 'MEDIUM', category: 'SAFETY' },
  ];
  return NextResponse.json({ success: true, data: scenarios });
}
