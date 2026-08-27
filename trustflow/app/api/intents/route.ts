import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import db from '@/lib/database';
import { interpretIntent } from '@/lib/ai';

const CreateIntentSchema = z.object({
  rawRequest: z.string().min(5).max(500),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const validated = CreateIntentSchema.parse(body);

    let user = await db.user.findFirst({ email: 'demo@trustflow.ai' });
    if (!user) user = await db.user.create({ email: 'demo@trustflow.ai', name: 'Demo User' });

    let agent = await db.agent.findFirst({ name: 'Demo Shopping Agent' });
    if (!agent) agent = await db.agent.create({ userId: user.id as string, name: 'Demo Shopping Agent', description: 'AI-powered purchasing agent' });

    const interpretation = await interpretIntent(validated.rawRequest);
    const expiresAt = new Date(Date.now() + interpretation.validityMinutes * 60 * 1000);

    const intent = await db.intentContract.create({
      userId: user.id, agentId: agent.id,
      purpose: interpretation.purpose, maximumAmount: interpretation.maximumAmount,
      currency: interpretation.currency, quantityLimit: interpretation.quantityLimit,
      validityMinutes: interpretation.validityMinutes, expiresAt,
      status: 'PENDING', version: 1,
      rawRequest: validated.rawRequest, aiInterpretation: interpretation,
    });

    await db.auditEvent.create({
      intentId: intent?.id as string, eventType: 'INTENT_CREATED',
      source: 'API', actor: 'AI_AGENT',
      reason: `Intent created from request: "${validated.rawRequest}"`,
      metadata: { interpretation },
    });

    await db.demoMetrics.upsert({
      where: { id: 'global' },
      update: { intentRequests: { increment: 1 } },
      create: { id: 'global', intentRequests: 1, completedIntents: 0, recoveredTransactions: 0, duplicatesPrevented: 0, unknownStates: 0, unknownStatesResolved: 0, totalRecoveredRevenue: 0 },
    });

    return NextResponse.json({ success: true, data: intent });
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ success: false, error: { code: 'VALIDATION_ERROR', message: error.message } }, { status: 400 });
    console.error('Intent creation error:', error);
    return NextResponse.json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Failed to create intent contract' } }, { status: 500 });
  }
}

export async function GET() {
  try {
    const intents = await db.intentContract.findMany({ take: 50 });
    return NextResponse.json({ success: true, data: intents });
  } catch (error) {
    console.error('Intent fetch error:', error);
    return NextResponse.json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Failed to fetch intents' } }, { status: 500 });
  }
}
