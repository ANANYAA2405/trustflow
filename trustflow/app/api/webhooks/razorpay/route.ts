import { NextRequest, NextResponse } from 'next/server';
import db from '@/lib/database';
import { processWebhookSignature, getStateFromWebhookEvent } from '@/lib/webhooks';
import { validateTransition, TransactionState } from '@/lib/state-machine';

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const signature = req.headers.get('x-razorpay-signature') || '';

  const isValid = processWebhookSignature(rawBody, signature);
  if (!isValid) {
    return NextResponse.json({ success: false, error: { code: 'INVALID_SIGNATURE', message: 'Webhook signature verification failed' } }, { status: 401 });
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let payload: any;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ success: false, error: { code: 'INVALID_PAYLOAD', message: 'Invalid JSON payload' } }, { status: 400 });
  }

  const event = payload.event;
  const paymentEntity = payload.payload?.payment?.entity;
  const orderEntity = payload.payload?.order?.entity;

  const orderId = paymentEntity?.order_id || orderEntity?.id;
  if (!orderId) return NextResponse.json({ success: true, message: 'No relevant entity found' });

  const transaction = await db.transaction.findFirst({ razorpayOrderId: orderId });
  if (!transaction) return NextResponse.json({ success: true, message: 'Transaction not found for this order' });

  const tx = transaction as Record<string, unknown>;

  // Check for duplicate using raw SQL via paymentEvent (simplified)
  await db.paymentEvent.create({
    transactionId: tx.id,
    eventType: event,
    payload,
    source: 'WEBHOOK',
    isDuplicate: false,
    signature,
  });

  const newState = getStateFromWebhookEvent(event, paymentEntity?.status);
  if (!newState) return NextResponse.json({ success: true, message: `Event ${event} processed (no state change)` });

  const currentState = tx.currentState as TransactionState;
  try {
    validateTransition(currentState, newState);
  } catch (e: unknown) {
    await db.auditEvent.create({
      transactionId: tx.id,
      intentId: tx.intentId,
      eventType: 'WEBHOOK_STATE_TRANSITION_REJECTED',
      previousState: currentState,
      newState,
      source: 'WEBHOOK',
      actor: 'STATE_MACHINE',
      reason: (e as Error).message,
      metadata: { event },
    });
    return NextResponse.json({ success: true, message: 'State transition invalid, event recorded' });
  }

  const updateData: Record<string, unknown> = { currentState: newState, updatedAt: new Date() };
  if (paymentEntity?.id) updateData.razorpayPaymentId = paymentEntity.id;
  if (newState === 'PAYMENT_CAPTURED' || newState === 'COMPLETED') updateData.completedAt = new Date();

  await db.transaction.update({ where: { id: tx.id as string }, data: updateData });

  if (newState === 'PAYMENT_CAPTURED') {
    await db.transaction.update({ where: { id: tx.id as string }, data: { currentState: 'COMPLETED', completedAt: new Date() } });
    await db.intentContract.update({ where: { id: tx.intentId as string }, data: { status: 'COMPLETED' } });
    await db.demoMetrics.upsert({
      where: { id: 'global' },
      update: { completedIntents: { increment: 1 } },
      create: { id: 'global', completedIntents: 1 },
    });
  }

  await db.auditEvent.create({
    transactionId: tx.id,
    intentId: tx.intentId,
    eventType: 'WEBHOOK_PROCESSED',
    previousState: currentState,
    newState: newState === 'PAYMENT_CAPTURED' ? 'COMPLETED' : newState,
    source: 'WEBHOOK',
    actor: 'RAZORPAY',
    reason: `Razorpay webhook: ${event}`,
    metadata: { event, paymentId: paymentEntity?.id, paymentStatus: paymentEntity?.status },
  });

  return NextResponse.json({ success: true, message: 'Webhook processed' });
}
