// TRUSTFLOW Idempotency Engine
// Duplicate payment prevention - backend enforced

import { createHash } from 'crypto';

export function generateIdempotencyKey(
  intentId: string,
  executionVersion: number,
  salt?: string
): string {
  const data = `${intentId}:${executionVersion}${salt ? `:${salt}` : ''}`;
  return createHash('sha256').update(data).digest('hex').substring(0, 32);
}

export function generateTraceId(prefix: string = 'TRUST'): string {
  const timestamp = Date.now().toString(36).toUpperCase();
  const random = Math.random().toString(36).substring(2, 7).toUpperCase();
  return `${prefix}-${timestamp}${random}`;
}

export interface IdempotencyCheckResult {
  isDuplicate: boolean;
  existingTransactionId?: string;
  existingState?: string;
  reason?: string;
}

export function buildAttemptKey(transactionId: string, attemptNumber: number): string {
  const data = `attempt:${transactionId}:${attemptNumber}`;
  return createHash('sha256').update(data).digest('hex').substring(0, 32);
}
