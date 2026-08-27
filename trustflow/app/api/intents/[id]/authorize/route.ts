import { NextRequest, NextResponse } from 'next/server';
import db from '@/lib/database';

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const action = body.action || 'APPROVE';

    const intent = await db.intentContract.findUnique({ id });
    if (!intent) return NextResponse.json({ success: false, error: { code: 'NOT_FOUND', message: 'Intent not found' } }, { status: 404 });
    if (intent.status !== 'PENDING') return NextResponse.json({ success: false, error: { code: 'INVALID_STATE', message: `Intent is in state ${intent.status}` } }, { status: 400 });

    const newStatus = action === 'APPROVE' ? 'AUTHORIZED' : 'REJECTED';
    const updated = await db.intentContract.update({ where: { id }, data: { status: newStatus } });

    await db.auditEvent.create({
      intentId: id,
      eventType: action === 'APPROVE' ? 'INTENT_AUTHORIZED' : 'INTENT_REJECTED',
      previousState: 'PENDING', newState: newStatus,
      source: 'USER', actor: 'USER',
      reason: action === 'APPROVE' ? 'User approved the intent contract' : 'User rejected the intent contract',
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    console.error('Authorization error:', error);
    return NextResponse.json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Authorization failed' } }, { status: 500 });
  }
}
