import { NextRequest, NextResponse } from 'next/server';
import db from '@/lib/database';

export async function GET(req: NextRequest) {
  try {
    const url = new URL(req.url);
    const transactionId = url.searchParams.get('transactionId') || undefined;
    const intentId = url.searchParams.get('intentId') || undefined;
    const eventType = url.searchParams.get('eventType') || undefined;
    const source = url.searchParams.get('source') || undefined;
    const limit = parseInt(url.searchParams.get('limit') || '200');

    const where: Record<string, unknown> = {};
    if (transactionId) where.transactionId = transactionId;
    if (intentId) where.intentId = intentId;
    if (eventType) where.eventType = { contains: eventType };
    if (source) where.source = source;

    const events = await db.auditEvent.findMany({ where, take: limit });
    return NextResponse.json({ success: true, data: events });
  } catch (error) {
    console.error('Audit fetch error:', error);
    return NextResponse.json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Failed to fetch audit log' } }, { status: 500 });
  }
}
