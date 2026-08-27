import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import db from '@/lib/database';

const CreateVersionSchema = z.object({
  maximumAmount: z.number().positive().optional(),
  quantityLimit: z.number().int().positive().optional(),
  validityMinutes: z.number().int().positive().optional(),
  purpose: z.string().optional(),
});

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const body = await req.json();
    const changes = CreateVersionSchema.parse(body);
    const parent = await db.intentContract.findUnique({ id });
    if (!parent) return NextResponse.json({ success: false, error: { code: 'NOT_FOUND', message: 'Intent not found' } }, { status: 404 });

    const validityMinutes = changes.validityMinutes || (parent.validityMinutes as number);
    const expiresAt = new Date(Date.now() + validityMinutes * 60 * 1000);

    const newVersion = await db.intentContract.create({
      userId: parent.userId, agentId: parent.agentId, merchantId: parent.merchantId,
      purpose: changes.purpose || parent.purpose,
      maximumAmount: changes.maximumAmount || parent.maximumAmount,
      currency: parent.currency, quantityLimit: changes.quantityLimit || parent.quantityLimit,
      validityMinutes, expiresAt, status: 'PENDING',
      version: (parent.version as number) + 1,
      parentId: parent.id, rawRequest: parent.rawRequest,
      aiInterpretation: parent.aiInterpretation,
    });

    await db.auditEvent.create({
      intentId: newVersion?.id as string, eventType: 'INTENT_VERSION_CREATED',
      source: 'USER', actor: 'USER',
      reason: `New version v${newVersion?.version} created from v${parent.version}`,
      metadata: { parentId: parent.id, changes },
    });

    return NextResponse.json({ success: true, data: newVersion });
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ success: false, error: { code: 'VALIDATION_ERROR', message: error.message } }, { status: 400 });
    console.error('Version creation error:', error);
    return NextResponse.json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Failed to create version' } }, { status: 500 });
  }
}
