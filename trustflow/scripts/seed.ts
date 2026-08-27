import db from '../lib/database';

async function main() {
  console.log('Seeding TRUSTFLOW database...');

  let user = await db.user.findFirst({ email: 'demo@trustflow.ai' });
  if (!user) {
    user = await db.user.create({ email: 'demo@trustflow.ai', name: 'Demo User' });
    console.log('Created demo user');
  }
  const u = user as Record<string, unknown>;

  let agent = await db.agent.findFirst({ name: 'Demo Shopping Agent' });
  if (!agent) {
    agent = await db.agent.create({ userId: u.id as string, name: 'Demo Shopping Agent', description: 'AI-powered purchasing agent for demonstrations' });
    console.log('Created demo agent');
  }

  await db.demoMetrics.upsert({
    where: { id: 'global' },
    update: {},
    create: { id: 'global', intentRequests: 0, completedIntents: 0, recoveredTransactions: 0, duplicatesPrevented: 0, unknownStates: 0, unknownStatesResolved: 0, totalRecoveredRevenue: 0 },
  });

  console.log('Database seeded successfully');
}

main().catch(console.error);
