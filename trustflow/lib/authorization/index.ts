// TRUSTFLOW Authorization Engine
// Deterministic server-side authorization - NOT AI-controlled

export interface AuthorizationRequest {
  intentId: string;
  transactionId?: string;
  amount: number;
  currency: string;
  merchantId?: string;
  merchantName?: string;
  purpose: string;
  agentId: string;
  executionVersion: number;
}

export interface IntentContract {
  id: string;
  maximumAmount: number;
  currency: string;
  purpose: string;
  merchantId?: string;
  quantityLimit: number;
  expiresAt: Date;
  version: number;
  status: string;
}

export type AuthorizationResult =
  | { allowed: true; reason: string }
  | {
      allowed: false;
      action: 'BLOCK' | 'REAUTHORIZE';
      reason: string;
      details: AuthorizationViolation;
    };

export interface AuthorizationViolation {
  field: string;
  expected: string | number;
  actual: string | number;
  difference?: number;
}

export class AuthorizationEngine {
  /**
   * Primary authorization check - runs ALL checks, returns first failure
   * The LLM is NOT the final authority here.
   */
  authorize(
    request: AuthorizationRequest,
    intent: IntentContract,
    existingTransactionCount: number
  ): AuthorizationResult {
    // 1. Check intent status
    if (intent.status !== 'AUTHORIZED' && intent.status !== 'ACTIVE') {
      return {
        allowed: false,
        action: 'BLOCK',
        reason: `Intent contract is not authorized. Current status: ${intent.status}`,
        details: {
          field: 'intent.status',
          expected: 'AUTHORIZED',
          actual: intent.status,
        },
      };
    }

    // 2. Check expiry
    if (new Date() > new Date(intent.expiresAt)) {
      return {
        allowed: false,
        action: 'REAUTHORIZE',
        reason: 'Intent contract has expired. User reauthorization required.',
        details: {
          field: 'intent.expiresAt',
          expected: 'Future date',
          actual: new Date(intent.expiresAt).toISOString(),
        },
      };
    }

    // 3. Check currency match
    if (request.currency !== intent.currency) {
      return {
        allowed: false,
        action: 'BLOCK',
        reason: `Currency mismatch. Authorized: ${intent.currency}, Requested: ${request.currency}`,
        details: {
          field: 'currency',
          expected: intent.currency,
          actual: request.currency,
        },
      };
    }

    // 4. CRITICAL: Check amount doesn't exceed maximum
    if (request.amount > intent.maximumAmount) {
      const difference = request.amount - intent.maximumAmount;
      return {
        allowed: false,
        action: 'REAUTHORIZE',
        reason: `Transaction amount ₹${request.amount} exceeds intent authorization of ₹${intent.maximumAmount}`,
        details: {
          field: 'amount',
          expected: intent.maximumAmount,
          actual: request.amount,
          difference,
        },
      };
    }

    // 5. Check quantity limit
    if (existingTransactionCount >= intent.quantityLimit) {
      return {
        allowed: false,
        action: 'BLOCK',
        reason: `Quantity limit reached. Authorized: ${intent.quantityLimit}, Attempted: ${existingTransactionCount + 1}`,
        details: {
          field: 'quantity',
          expected: intent.quantityLimit,
          actual: existingTransactionCount + 1,
        },
      };
    }

    // 6. Check merchant if specified
    if (intent.merchantId && request.merchantId && intent.merchantId !== request.merchantId) {
      return {
        allowed: false,
        action: 'BLOCK',
        reason: 'Merchant mismatch. The AI agent attempted to use an unauthorized merchant.',
        details: {
          field: 'merchantId',
          expected: intent.merchantId,
          actual: request.merchantId || 'unknown',
        },
      };
    }

    // All checks passed
    return {
      allowed: true,
      reason: 'All authorization checks passed. Transaction is within intent contract bounds.',
    };
  }

  /**
   * Check if a retry is allowed for an unknown/failed payment
   */
  canRetry(
    currentState: string,
    reason?: string
  ): { allowed: boolean; reason: string } {
    // CORE PRINCIPLE: Never blindly retry an UNKNOWN payment
    if (currentState === 'PAYMENT_UNKNOWN') {
      return {
        allowed: false,
        reason:
          'Retry suspended. The original payment state is unknown — it may have already succeeded. Verifying before any retry to prevent duplicate debit.',
      };
    }

    if (currentState === 'PAYMENT_CAPTURED' || currentState === 'COMPLETED') {
      return {
        allowed: false,
        reason: 'Payment already completed. No retry needed.',
      };
    }

    if (currentState === 'PAYMENT_FAILED') {
      return {
        allowed: true,
        reason: 'Payment definitively failed. Safe to retry with new attempt.',
      };
    }

    return {
      allowed: false,
      reason: `State ${currentState} does not allow retry without verification.`,
    };
  }
}

export const authorizationEngine = new AuthorizationEngine();
