import { NextResponse } from 'next/server';
import db from '@/lib/database';

export async function POST() {
  try {
    await db.demoMetrics.upsert({
      where: { id: 'global' },
      update: { intentRequests: 0, completedIntents: 0, recoveredTransactions: 0, duplicatesPrevented: 0, unknownStates: 0, unknownStatesResolved: 0, totalRecoveredRevenue: 0 },
      create: { intentRequests: 0, completedIntents: 0, recoveredTransactions: 0, duplicatesPrevented: 0, unknownStates: 0, unknownStatesResolved: 0, totalRecoveredRevenue: 0 },
    });
    return NextResponse.json({ success: true, message: 'Metrics reset' });
  } catch (error) {
    return NextResponse.json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Reset failed' } }, { status: 500 });
  }
}
