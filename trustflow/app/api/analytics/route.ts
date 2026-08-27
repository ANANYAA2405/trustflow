import { NextResponse } from 'next/server';
import db from '@/lib/database';

export async function GET() {
  try {
    const [metrics, allTransactions, recentTransactions, auditHighlights] = await Promise.all([
      db.demoMetrics.findUnique({ id: 'global' }),
      db.transaction.findManyRaw(),
      db._raw.getRecentForAnalytics(10),
      db.auditEvent.findMany({
        where: { eventType: { in: ['DUPLICATE_PREVENTED','PAYMENT_UNKNOWN','RETRY_BLOCKED','VERIFICATION_COMPLETE','INTENT_COMPLETED','TRANSACTION_BLOCKED'] } },
        take: 20,
      }),
    ]);

    const totalTransactions = allTransactions.length;
    const completed = allTransactions.filter(t => t.currentState === 'COMPLETED' || t.currentState === 'PAYMENT_CAPTURED').length;
    const failed = allTransactions.filter(t => t.currentState === 'PAYMENT_FAILED').length;
    const unknown = allTransactions.filter(t => t.currentState === 'PAYMENT_UNKNOWN').length;
    const blocked = allTransactions.filter(t => t.currentState === 'BLOCKED').length;

    const intentRequests = (metrics?.intentRequests as number) || 0;
    const completedIntents = (metrics?.completedIntents as number) || completed;
    const recoveredTransactions = (metrics?.recoveredTransactions as number) || 0;
    const duplicatesPrevented = (metrics?.duplicatesPrevented as number) || 0;
    const unknownStates = (metrics?.unknownStates as number) || unknown;
    const unknownStatesResolved = (metrics?.unknownStatesResolved as number) || 0;
    const totalRecoveredRevenue = (metrics?.totalRecoveredRevenue as number) || 0;

    const intentCompletionRate = intentRequests > 0 ? Math.round((completedIntents / intentRequests) * 100) : 0;
    const paymentFailureRate = totalTransactions > 0 ? Math.round((failed / totalTransactions) * 100) : 0;
    const unknownResolutionRate = unknownStates > 0 ? Math.round((unknownStatesResolved / unknownStates) * 100) : 0;

    const [recoveryActionsCount, totalRecovery] = await Promise.all([
      db.recoveryAction.count({ where: { outcome: 'SUCCESS' } }),
      db.recoveryAction.count(),
    ]);
    const recoverySuccessRate = totalRecovery > 0 ? Math.round((recoveryActionsCount / totalRecovery) * 100) : 0;

    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const recent = await db._raw.getByDate(sevenDaysAgo);
    const byDate: Record<string, { total: number; completed: number; failed: number }> = {};
    for (const tx of recent) {
      const date = new Date(tx.createdAt as Date).toISOString().split('T')[0];
      if (!byDate[date]) byDate[date] = { total: 0, completed: 0, failed: 0 };
      byDate[date].total++;
      if (tx.currentState === 'COMPLETED') byDate[date].completed++;
      if (tx.currentState === 'PAYMENT_FAILED') byDate[date].failed++;
    }
    const chartData = Object.entries(byDate).sort(([a],[b]) => a.localeCompare(b)).map(([date, data]) => ({ date, ...data }));

    return NextResponse.json({
      success: true,
      data: {
        summary: {
          intentRequests, completedIntents, recoveredTransactions, duplicatesPrevented,
          unknownStates, unknownStatesResolved, totalRecoveredRevenue,
          intentCompletionRate, paymentFailureRate, unknownResolutionRate, recoverySuccessRate,
          totalTransactions, completed, failed, unknown, blocked,
        },
        chartData,
        recentTransactions: recentTransactions.map(t => ({
          id: t.id, traceId: t.traceId, amount: t.amount, state: t.currentState,
          purpose: t.purpose, agent: t.agentName, createdAt: t.createdAt, isSimulated: t.isSimulated,
        })),
        auditHighlights,
      },
    });
  } catch (error) {
    console.error('Analytics error:', error);
    return NextResponse.json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Failed to load analytics' } }, { status: 500 });
  }
}
