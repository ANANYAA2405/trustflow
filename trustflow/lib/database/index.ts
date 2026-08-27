// TRUSTFLOW Database Layer — @libsql/client (pure JS, no native binaries)
// Works on Windows, Linux, macOS without any C++ build tools

import { createClient, type Client, type Row, type InValue } from '@libsql/client';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';

const DB_PATH = path.join(process.cwd(), 'trustflow.db');

let _client: Client | null = null;
let _initialized = false;

function getClient(): Client {
  if (!_client) {
    _client = createClient({ url: `file:${DB_PATH}` });
  }
  return _client;
}

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS User (id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS Agent (id TEXT PRIMARY KEY, userId TEXT NOT NULL, name TEXT NOT NULL, description TEXT, isActive INTEGER NOT NULL DEFAULT 1, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS Merchant (id TEXT PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL, isApproved INTEGER NOT NULL DEFAULT 1, createdAt TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS IntentContract (id TEXT PRIMARY KEY, userId TEXT NOT NULL, agentId TEXT NOT NULL, merchantId TEXT, purpose TEXT NOT NULL, maximumAmount REAL NOT NULL, currency TEXT NOT NULL DEFAULT 'INR', quantityLimit INTEGER NOT NULL DEFAULT 1, validityMinutes INTEGER NOT NULL DEFAULT 30, expiresAt TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'PENDING', version INTEGER NOT NULL DEFAULT 1, parentId TEXT, rawRequest TEXT NOT NULL, aiInterpretation TEXT, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS Txn (id TEXT PRIMARY KEY, traceId TEXT UNIQUE NOT NULL, intentId TEXT NOT NULL, agentId TEXT NOT NULL, merchantId TEXT, razorpayOrderId TEXT, razorpayPaymentId TEXT, amount REAL NOT NULL, currency TEXT NOT NULL DEFAULT 'INR', currentState TEXT NOT NULL DEFAULT 'INTENT_CREATED', riskStatus TEXT NOT NULL DEFAULT 'LOW', authorizationStatus TEXT NOT NULL DEFAULT 'PENDING', executionVersion INTEGER NOT NULL DEFAULT 1, idempotencyKey TEXT UNIQUE NOT NULL, isSimulated INTEGER NOT NULL DEFAULT 0, simulationType TEXT, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL, completedAt TEXT);
  CREATE TABLE IF NOT EXISTS PaymentAttempt (id TEXT PRIMARY KEY, transactionId TEXT NOT NULL, razorpayOrderId TEXT, razorpayPaymentId TEXT, amount REAL NOT NULL, currency TEXT NOT NULL DEFAULT 'INR', status TEXT NOT NULL DEFAULT 'PENDING', attemptNumber INTEGER NOT NULL, failureReason TEXT, failureCode TEXT, idempotencyKey TEXT UNIQUE NOT NULL, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS PaymentEvent (id TEXT PRIMARY KEY, transactionId TEXT NOT NULL, eventType TEXT NOT NULL, payload TEXT NOT NULL, processedAt TEXT NOT NULL, source TEXT NOT NULL DEFAULT 'WEBHOOK', isDuplicate INTEGER NOT NULL DEFAULT 0, signature TEXT);
  CREATE TABLE IF NOT EXISTS RecoveryAction (id TEXT PRIMARY KEY, transactionId TEXT NOT NULL, action TEXT NOT NULL, reason TEXT NOT NULL, outcome TEXT, metadata TEXT, executedAt TEXT NOT NULL, completedAt TEXT);
  CREATE TABLE IF NOT EXISTS AuditEvent (id TEXT PRIMARY KEY, transactionId TEXT, intentId TEXT, eventType TEXT NOT NULL, previousState TEXT, newState TEXT, source TEXT NOT NULL, reason TEXT, metadata TEXT, actor TEXT NOT NULL DEFAULT 'SYSTEM', createdAt TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS FailureSimulation (id TEXT PRIMARY KEY, scenarioType TEXT NOT NULL, transactionId TEXT, parameters TEXT, result TEXT, executedAt TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS DemoMetrics (id TEXT PRIMARY KEY, intentRequests INTEGER NOT NULL DEFAULT 0, completedIntents INTEGER NOT NULL DEFAULT 0, recoveredTransactions INTEGER NOT NULL DEFAULT 0, duplicatesPrevented INTEGER NOT NULL DEFAULT 0, unknownStates INTEGER NOT NULL DEFAULT 0, unknownStatesResolved INTEGER NOT NULL DEFAULT 0, totalRecoveredRevenue REAL NOT NULL DEFAULT 0, updatedAt TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS idx_tx_intent ON Txn(intentId);
  CREATE INDEX IF NOT EXISTS idx_audit_tx ON AuditEvent(transactionId);
  CREATE INDEX IF NOT EXISTS idx_audit_intent ON AuditEvent(intentId);
  CREATE INDEX IF NOT EXISTS idx_attempt_tx ON PaymentAttempt(transactionId);
`;

export async function initDb(): Promise<void> {
  if (_initialized) return;
  const c = getClient();
  // Execute each statement separately (libsql doesn't support multi-statement exec)
  const stmts = SCHEMA.split(';').map(s => s.trim()).filter(s => s.length > 0);
  for (const stmt of stmts) {
    await c.execute(stmt);
  }
  _initialized = true;
}

// ── helpers ──────────────────────────────────────────────────────────────────

function fr(row: Row | null | undefined): Record<string, unknown> | null {
  if (!row) return null;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (v === null || v === undefined) { out[k] = null; continue; }
    if (k === 'isActive' || k === 'isApproved' || k === 'isSimulated' || k === 'isDuplicate') {
      out[k] = v === 1; continue;
    }
    if (typeof v === 'string') {
      if (k === 'aiInterpretation' || k === 'metadata' || k === 'parameters' || k === 'result' || k === 'payload') {
        try { out[k] = JSON.parse(v); continue; } catch { out[k] = v; continue; }
      }
      if (k.endsWith('At') || k === 'expiresAt') { out[k] = new Date(v); continue; }
    }
    out[k] = v;
  }
  return out;
}

function frAll(rows: Row[]): Record<string, unknown>[] {
  return rows.map(r => fr(r)!).filter(Boolean);
}

function now(): string { return new Date().toISOString(); }
function uid(): string { return uuidv4(); }
function j(v: unknown): string | null { return v != null ? JSON.stringify(v) : null; }
function d(v: unknown): string | null {
  if (!v) return null;
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'string') return v;
  return null;
}

// ── db object ─────────────────────────────────────────────────────────────────

export const db = {
  async init() { await initDb(); },

  user: {
    async findFirst(where?: { email?: string }): Promise<Record<string,unknown> | null> {
      await initDb(); const c = getClient();
      const r = where?.email
        ? await c.execute({ sql: 'SELECT * FROM User WHERE email=? LIMIT 1', args: [where.email] })
        : await c.execute('SELECT * FROM User LIMIT 1');
      return fr(r.rows[0]);
    },
    async create(data: { email: string; name: string }): Promise<Record<string,unknown>> {
      await initDb(); const c = getClient(); const i = uid(); const n = now();
      await c.execute({ sql: 'INSERT INTO User (id,email,name,createdAt,updatedAt) VALUES (?,?,?,?,?)', args: [i, data.email, data.name, n, n] });
      return fr((await c.execute({ sql: 'SELECT * FROM User WHERE id=?', args: [i] })).rows[0])!;
    },
  },

  agent: {
    async findFirst(where?: { name?: string }): Promise<Record<string,unknown> | null> {
      await initDb(); const c = getClient();
      const r = where?.name
        ? await c.execute({ sql: 'SELECT * FROM Agent WHERE name=? LIMIT 1', args: [where.name] })
        : await c.execute('SELECT * FROM Agent LIMIT 1');
      return fr(r.rows[0]);
    },
    async create(data: { userId: string; name: string; description?: string }): Promise<Record<string,unknown>> {
      await initDb(); const c = getClient(); const i = uid(); const n = now();
      await c.execute({ sql: 'INSERT INTO Agent (id,userId,name,description,createdAt,updatedAt) VALUES (?,?,?,?,?,?)', args: [i, data.userId, data.name, data.description ?? null, n, n] });
      return fr((await c.execute({ sql: 'SELECT * FROM Agent WHERE id=?', args: [i] })).rows[0])!;
    },
  },

  intentContract: {
    async create(data: Record<string,unknown>): Promise<Record<string,unknown> | null> {
      await initDb(); const c = getClient(); const i = uid(); const n = now();
      await c.execute({
        sql: 'INSERT INTO IntentContract (id,userId,agentId,merchantId,purpose,maximumAmount,currency,quantityLimit,validityMinutes,expiresAt,status,version,parentId,rawRequest,aiInterpretation,createdAt,updatedAt) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        args: [i, data.userId as string, data.agentId as string, data.merchantId as string ?? null, data.purpose as string, data.maximumAmount as number, (data.currency as string) ?? 'INR', (data.quantityLimit as number) ?? 1, (data.validityMinutes as number) ?? 30, d(data.expiresAt), (data.status as string) ?? 'PENDING', (data.version as number) ?? 1, data.parentId as string ?? null, data.rawRequest as string, j(data.aiInterpretation), n, n],
      });
      return this.findUnique({ id: i });
    },
    async findUnique({ id }: { id: string }): Promise<Record<string,unknown> | null> {
      await initDb(); const c = getClient();
      const r = await c.execute({ sql: 'SELECT * FROM IntentContract WHERE id=?', args: [id] });
      if (!r.rows[0]) return null;
      const o = fr(r.rows[0])!;
      const ag = await c.execute({ sql: 'SELECT * FROM Agent WHERE id=?', args: [o.agentId as string] });
      o.agent = fr(ag.rows[0]);
      o.merchant = null;
      return o;
    },
    async findMany({ take = 50 }: { take?: number } = {}): Promise<Record<string,unknown>[]> {
      await initDb(); const c = getClient();
      const intents = frAll((await c.execute({ sql: 'SELECT * FROM IntentContract ORDER BY createdAt DESC LIMIT ?', args: [take] })).rows);
      return Promise.all(intents.map(async intent => {
        const ag = await c.execute({ sql: 'SELECT * FROM Agent WHERE id=?', args: [intent.agentId as string] });
        const txns = frAll((await c.execute({ sql: 'SELECT id,currentState,amount,createdAt FROM Txn WHERE intentId=? ORDER BY createdAt DESC LIMIT 1', args: [intent.id as string] })).rows);
        return { ...intent, agent: fr(ag.rows[0]), merchant: null, transactions: txns };
      }));
    },
    async update({ where, data }: { where: { id: string }; data: Record<string,unknown> }): Promise<Record<string,unknown> | null> {
      await initDb(); const c = getClient(); const n = now();
      const vals: unknown[] = [];
      const sets: string[] = [];
      for (const [k, v] of Object.entries(data)) {
        sets.push(`${k}=?`);
        vals.push(v instanceof Date ? v.toISOString() : v);
      }
      await c.execute({ sql: `UPDATE IntentContract SET ${sets.join(',')},updatedAt=? WHERE id=?`, args: [...vals, n, where.id] as InValue[] });
      return this.findUnique({ id: where.id });
    },
    async count({ where }: { where?: { intentId?: string } } = {}): Promise<number> {
      await initDb(); const c = getClient();
      if (where?.intentId) {
        const r = await c.execute({ sql: 'SELECT COUNT(*) as c FROM Txn WHERE intentId=?', args: [where.intentId] });
        return (r.rows[0] as Record<string,unknown>).c as number;
      }
      const r = await c.execute('SELECT COUNT(*) as c FROM IntentContract');
      return (r.rows[0] as Record<string,unknown>).c as number;
    },
  },

  transaction: {
    async create(data: Record<string,unknown>): Promise<Record<string,unknown> | null> {
      await initDb(); const c = getClient(); const i = uid(); const n = now();
      await c.execute({
        sql: 'INSERT INTO Txn (id,traceId,intentId,agentId,merchantId,razorpayOrderId,razorpayPaymentId,amount,currency,currentState,riskStatus,authorizationStatus,executionVersion,idempotencyKey,isSimulated,simulationType,createdAt,updatedAt,completedAt) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        args: [i, data.traceId as string, data.intentId as string, data.agentId as string, data.merchantId as string ?? null, data.razorpayOrderId as string ?? null, data.razorpayPaymentId as string ?? null, data.amount as number, (data.currency as string) ?? 'INR', (data.currentState as string) ?? 'INTENT_CREATED', (data.riskStatus as string) ?? 'LOW', (data.authorizationStatus as string) ?? 'PENDING', (data.executionVersion as number) ?? 1, data.idempotencyKey as string, data.isSimulated ? 1 : 0, data.simulationType as string ?? null, n, n, d(data.completedAt)],
      });
      return this.findUnique({ id: i });
    },
    async findUnique({ id, idempotencyKey }: { id?: string; idempotencyKey?: string }): Promise<Record<string,unknown> | null> {
      await initDb(); const c = getClient();
      const r = id
        ? await c.execute({ sql: 'SELECT * FROM Txn WHERE id=?', args: [id] })
        : await c.execute({ sql: 'SELECT * FROM Txn WHERE idempotencyKey=?', args: [idempotencyKey!] });
      if (!r.rows[0]) return null;
      const t = fr(r.rows[0])!;
      const tid = (t.id ?? id) as string;
      const [intent, agent, attempts, recovery] = await Promise.all([
        c.execute({ sql: 'SELECT * FROM IntentContract WHERE id=?', args: [t.intentId as string] }),
        c.execute({ sql: 'SELECT * FROM Agent WHERE id=?', args: [t.agentId as string] }),
        c.execute({ sql: 'SELECT * FROM PaymentAttempt WHERE transactionId=? ORDER BY createdAt DESC', args: [tid] }),
        c.execute({ sql: 'SELECT * FROM RecoveryAction WHERE transactionId=? ORDER BY executedAt DESC', args: [tid] }),
      ]);
      return { ...t, intent: fr(intent.rows[0]), agent: fr(agent.rows[0]), merchant: null, paymentAttempts: frAll(attempts.rows), recoveryActions: frAll(recovery.rows) };
    },
    async findFirst(where: { razorpayOrderId?: string }): Promise<Record<string,unknown> | null> {
      await initDb(); const c = getClient();
      if (!where.razorpayOrderId) return null;
      const r = await c.execute({ sql: 'SELECT * FROM Txn WHERE razorpayOrderId=? LIMIT 1', args: [where.razorpayOrderId] });
      return fr(r.rows[0]);
    },
    async findMany({ take = 50 }: { take?: number } = {}): Promise<Record<string,unknown>[]> {
      await initDb(); const c = getClient();
      const txns = frAll((await c.execute({ sql: 'SELECT * FROM Txn ORDER BY createdAt DESC LIMIT ?', args: [take] })).rows);
      return Promise.all(txns.map(async t => {
        const [intent, agent, attempts, recovery] = await Promise.all([
          c.execute({ sql: 'SELECT id,purpose,rawRequest,maximumAmount FROM IntentContract WHERE id=?', args: [t.intentId as string] }),
          c.execute({ sql: 'SELECT id,name FROM Agent WHERE id=?', args: [t.agentId as string] }),
          c.execute({ sql: 'SELECT id,status,attemptNumber,failureReason,createdAt FROM PaymentAttempt WHERE transactionId=? ORDER BY createdAt DESC LIMIT 1', args: [t.id as string] }),
          c.execute({ sql: 'SELECT id,action,reason FROM RecoveryAction WHERE transactionId=? ORDER BY executedAt DESC LIMIT 1', args: [t.id as string] }),
        ]);
        return { ...t, intent: fr(intent.rows[0]), agent: fr(agent.rows[0]), merchant: null, paymentAttempts: frAll(attempts.rows), recoveryActions: frAll(recovery.rows) };
      }));
    },
    async findManyRaw(): Promise<Record<string,unknown>[]> {
      await initDb(); const c = getClient();
      return frAll((await c.execute('SELECT * FROM Txn')).rows);
    },
    async update({ where, data }: { where: { id: string }; data: Record<string,unknown> }): Promise<Record<string,unknown> | null> {
      await initDb(); const c = getClient(); const n = now();
      const final: Record<string,unknown> = {};
      for (const [k, v] of Object.entries(data)) final[k] = v instanceof Date ? v.toISOString() : v;
      const sets = Object.keys(final).map(k => `${k}=?`).join(',');
      await c.execute({ sql: `UPDATE Txn SET ${sets},updatedAt=? WHERE id=?`, args: [...Object.values(final) as InValue[], n, where.id] });
      return this.findUnique({ id: where.id });
    },
    async count({ where }: { where?: { intentId?: string } } = {}): Promise<number> {
      await initDb(); const c = getClient();
      if (where?.intentId) {
        const r = await c.execute({ sql: 'SELECT COUNT(*) as c FROM Txn WHERE intentId=?', args: [where.intentId] });
        return (r.rows[0] as Record<string,unknown>).c as number;
      }
      const r = await c.execute('SELECT COUNT(*) as c FROM Txn');
      return (r.rows[0] as Record<string,unknown>).c as number;
    },
  },

  paymentAttempt: {
    async create(data: Record<string,unknown>): Promise<Record<string,unknown>> {
      await initDb(); const c = getClient(); const i = uid(); const n = now();
      await c.execute({
        sql: 'INSERT INTO PaymentAttempt (id,transactionId,razorpayOrderId,razorpayPaymentId,amount,currency,status,attemptNumber,failureReason,failureCode,idempotencyKey,createdAt,updatedAt) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
        args: [i, data.transactionId as string, data.razorpayOrderId as string ?? null, data.razorpayPaymentId as string ?? null, data.amount as number, (data.currency as string) ?? 'INR', (data.status as string) ?? 'PENDING', data.attemptNumber as number, data.failureReason as string ?? null, data.failureCode as string ?? null, data.idempotencyKey as string, n, n],
      });
      return fr((await c.execute({ sql: 'SELECT * FROM PaymentAttempt WHERE id=?', args: [i] })).rows[0])!;
    },
    async update({ where, data }: { where: { id: string }; data: Record<string,unknown> }): Promise<Record<string,unknown>> {
      await initDb(); const c = getClient(); const n = now();
      const sets = Object.keys(data).map(k => `${k}=?`).join(',');
      await c.execute({ sql: `UPDATE PaymentAttempt SET ${sets},updatedAt=? WHERE id=?`, args: [...Object.values(data) as InValue[], n, where.id] });
      return fr((await c.execute({ sql: 'SELECT * FROM PaymentAttempt WHERE id=?', args: [where.id] })).rows[0])!;
    },
    async count({ where }: { where?: { transactionId?: string } } = {}): Promise<number> {
      await initDb(); const c = getClient();
      if (where?.transactionId) {
        const r = await c.execute({ sql: 'SELECT COUNT(*) as c FROM PaymentAttempt WHERE transactionId=?', args: [where.transactionId] });
        return (r.rows[0] as Record<string,unknown>).c as number;
      }
      return 0;
    },
  },

  paymentEvent: {
    async create(data: Record<string,unknown>): Promise<Record<string,unknown>> {
      await initDb(); const c = getClient(); const i = uid(); const n = now();
      await c.execute({
        sql: 'INSERT INTO PaymentEvent (id,transactionId,eventType,payload,source,isDuplicate,signature,processedAt) VALUES (?,?,?,?,?,?,?,?)',
        args: [i, data.transactionId as string, data.eventType as string, j(data.payload), (data.source as string) ?? 'WEBHOOK', data.isDuplicate ? 1 : 0, data.signature as string ?? null, n],
      });
      return fr((await c.execute({ sql: 'SELECT * FROM PaymentEvent WHERE id=?', args: [i] })).rows[0])!;
    },
  },

  recoveryAction: {
    async create(data: Record<string,unknown>): Promise<Record<string,unknown>> {
      await initDb(); const c = getClient(); const i = uid(); const n = now();
      await c.execute({
        sql: 'INSERT INTO RecoveryAction (id,transactionId,action,reason,outcome,metadata,executedAt) VALUES (?,?,?,?,?,?,?)',
        args: [i, data.transactionId as string, data.action as string, data.reason as string, data.outcome as string ?? null, j(data.metadata), n],
      });
      return fr((await c.execute({ sql: 'SELECT * FROM RecoveryAction WHERE id=?', args: [i] })).rows[0])!;
    },
    async count({ where }: { where?: { outcome?: string } } = {}): Promise<number> {
      await initDb(); const c = getClient();
      if (where?.outcome) {
        const r = await c.execute({ sql: 'SELECT COUNT(*) as c FROM RecoveryAction WHERE outcome=?', args: [where.outcome] });
        return (r.rows[0] as Record<string,unknown>).c as number;
      }
      const r = await c.execute('SELECT COUNT(*) as c FROM RecoveryAction');
      return (r.rows[0] as Record<string,unknown>).c as number;
    },
  },

  auditEvent: {
    async create(data: Record<string,unknown>): Promise<Record<string,unknown>> {
      await initDb(); const c = getClient(); const i = uid(); const n = now();
      await c.execute({
        sql: 'INSERT INTO AuditEvent (id,transactionId,intentId,eventType,previousState,newState,source,reason,metadata,actor,createdAt) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
        args: [i, data.transactionId as string ?? null, data.intentId as string ?? null, data.eventType as string, data.previousState as string ?? null, data.newState as string ?? null, data.source as string, data.reason as string ?? null, j(data.metadata), (data.actor as string) ?? 'SYSTEM', n],
      });
      return fr((await c.execute({ sql: 'SELECT * FROM AuditEvent WHERE id=?', args: [i] })).rows[0])!;
    },
    async createMany({ data }: { data: Record<string,unknown>[] }): Promise<void> {
      for (const item of data) await this.create(item);
    },
    async findMany({ where = {}, take = 200 }: { where?: Record<string,unknown>; take?: number; orderBy?: Record<string,string> } = {}): Promise<Record<string,unknown>[]> {
      await initDb(); const c = getClient();
      const conds: string[] = [];
      const params: unknown[] = [];
      if (where.transactionId) { conds.push('ae.transactionId=?'); params.push(where.transactionId); }
      if (where.intentId) { conds.push('ae.intentId=?'); params.push(where.intentId); }
      if (where.eventType) {
        const et = where.eventType as Record<string,unknown>;
        if (et.in) { conds.push(`ae.eventType IN (${(et.in as string[]).map(() => '?').join(',')})`); params.push(...(et.in as unknown[])); }
        else if (et.contains) { conds.push('ae.eventType LIKE ?'); params.push(`%${et.contains}%`); }
        else if (typeof where.eventType === 'string') { conds.push('ae.eventType=?'); params.push(where.eventType); }
      }
      if (where.source && typeof where.source === 'string') { conds.push('ae.source=?'); params.push(where.source); }
      const where_clause = conds.length ? ' WHERE ' + conds.join(' AND ') : '';
      const sql = `SELECT ae.*,t.traceId,t.amount,t.currentState as txState,ic.purpose as icPurpose,ic.maximumAmount FROM AuditEvent ae LEFT JOIN Txn t ON ae.transactionId=t.id LEFT JOIN IntentContract ic ON ae.intentId=ic.id${where_clause} ORDER BY ae.createdAt DESC LIMIT ?`;
      const rows = frAll((await c.execute({ sql, args: [...params as InValue[], take] })).rows);
      return rows.map(r => ({
        ...r,
        transaction: r.traceId ? { traceId: r.traceId, amount: r.amount, currentState: r.txState } : null,
        intent: r.icPurpose ? { purpose: r.icPurpose, maximumAmount: r.maximumAmount } : null,
      }));
    },
  },

  failureSimulation: {
    async create(data: Record<string,unknown>): Promise<Record<string,unknown>> {
      await initDb(); const c = getClient(); const i = uid(); const n = now();
      await c.execute({
        sql: 'INSERT INTO FailureSimulation (id,scenarioType,transactionId,parameters,result,executedAt) VALUES (?,?,?,?,?,?)',
        args: [i, data.scenarioType as string, data.transactionId as string ?? null, j(data.parameters), j(data.result), n],
      });
      return fr((await c.execute({ sql: 'SELECT * FROM FailureSimulation WHERE id=?', args: [i] })).rows[0])!;
    },
  },

  demoMetrics: {
    async findUnique({ id }: { id: string }): Promise<Record<string,unknown> | null> {
      await initDb(); const c = getClient();
      const r = await c.execute({ sql: 'SELECT * FROM DemoMetrics WHERE id=?', args: [id] });
      return fr(r.rows[0]);
    },
    async upsert({ where, update, create }: { where: { id: string }; update: Record<string,unknown>; create: Record<string,unknown> }): Promise<Record<string,unknown> | null> {
      await initDb(); const c = getClient(); const n = now();
      const existing = fr((await c.execute({ sql: 'SELECT * FROM DemoMetrics WHERE id=?', args: [where.id] })).rows[0]);
      if (existing) {
        const final: Record<string,unknown> = {};
        for (const [k, v] of Object.entries(update)) {
          if (v && typeof v === 'object' && 'increment' in (v as Record<string,unknown>)) {
            final[k] = ((existing[k] as number) || 0) + ((v as { increment: number }).increment);
          } else { final[k] = v; }
        }
        const sets = Object.keys(final).map(k => `${k}=?`).join(',');
        await c.execute({ sql: `UPDATE DemoMetrics SET ${sets},updatedAt=? WHERE id=?`, args: [...Object.values(final) as InValue[], n, where.id] });
      } else {
        const ins = { id: where.id, ...create, updatedAt: n };
        const keys = Object.keys(ins);
        await c.execute({ sql: `INSERT INTO DemoMetrics (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`, args: Object.values(ins) as InValue[] });
      }
      return this.findUnique({ id: where.id });
    },
  },

  _raw: {
    async countByState(): Promise<Record<string, number>> {
      await initDb(); const c = getClient();
      const rows = frAll((await c.execute('SELECT currentState, COUNT(*) as count FROM Txn GROUP BY currentState')).rows);
      return rows.reduce<Record<string, number>>((acc, r) => { acc[r.currentState as string] = r.count as number; return acc; }, {});
    },
    async getRecentForAnalytics(take: number): Promise<Record<string,unknown>[]> {
      await initDb(); const c = getClient();
      return frAll((await c.execute({ sql: 'SELECT t.*,ic.purpose,a.name as agentName FROM Txn t LEFT JOIN IntentContract ic ON t.intentId=ic.id LEFT JOIN Agent a ON t.agentId=a.id ORDER BY t.createdAt DESC LIMIT ?', args: [take] })).rows);
    },
    async getByDate(since: string): Promise<Record<string,unknown>[]> {
      await initDb(); const c = getClient();
      return frAll((await c.execute({ sql: 'SELECT * FROM Txn WHERE createdAt>=?', args: [since] })).rows);
    },
  },
};

export default db;
