// TRUSTFLOW Recovery Engine
// Reasons about the entire transaction, not just "retry"

export type RecoveryAction =
  | 'RETRY'
  | 'WAIT'
  | 'VERIFY'
  | 'RECONCILE'
  | 'REAUTHORIZE'
  | 'SWITCH_ALLOWED_METHOD'
  | 'STOP'
  | 'ASK_USER';

export interface RecoveryDecision {
  action: RecoveryAction;
  reason: string;
  whyNotRetry?: string;
  riskPrevented?: string;
  nextAction?: string;
  isBlocking: boolean;
  metadata?: Record<string, unknown>;
}

export interface TransactionContext {
  state: string;
  failureCode?: string;
  failureReason?: string;
  amount: number;
  intentMaximum: number;
  intentExpiresAt: Date;
  attemptCount: number;
  lastAttemptAt?: Date;
  isUnresolved: boolean;
  razorpayPaymentId?: string;
  isSimulated?: boolean;
}

export class RecoveryEngine {
  /**
   * The heart of TRUSTFLOW: reasoning about what to do next
   * based on the complete transaction context
   */
  decide(context: TransactionContext): RecoveryDecision {
    const { state, failureCode, failureReason } = context;

    // CORE PRINCIPLE: UNKNOWN ≠ FAILED
    if (state === 'PAYMENT_UNKNOWN') {
      return {
        action: 'VERIFY',
        reason: 'Payment state is unresolved. Cannot determine if the original payment succeeded.',
        whyNotRetry:
          'The original payment may have succeeded. Retrying without verification risks a duplicate debit to the user.',
        riskPrevented: 'Potential duplicate debit of ₹' + context.amount,
        nextAction: 'Verify payment status with Razorpay before any further action.',
        isBlocking: true,
        metadata: {
          principle: "UNKNOWN ≠ FAILED",
          verifyBeforeRetry: true,
        },
      };
    }

    // Already completed - nothing to do
    if (state === 'COMPLETED' || state === 'PAYMENT_CAPTURED') {
      return {
        action: 'STOP',
        reason: 'Payment has already completed successfully.',
        isBlocking: false,
      };
    }

    // Definitive failure - check failure code
    if (state === 'PAYMENT_FAILED') {
      return this.handleDefinitiveFailure(context);
    }

    // Intent violation
    if (state === 'BLOCKED') {
      return {
        action: 'STOP',
        reason:
          'Transaction was blocked due to intent contract violation. User reauthorization required.',
        isBlocking: true,
        nextAction: 'Present user with the violation details and request new authorization.',
      };
    }

    // Authorization expired
    if (state === 'EXPIRED') {
      return {
        action: 'REAUTHORIZE',
        reason: 'Intent contract has expired. A new authorization is required from the user.',
        isBlocking: true,
        nextAction: 'Request new authorization from user with updated validity period.',
      };
    }

    // Recovery already in progress
    if (state === 'RECOVERY_IN_PROGRESS') {
      return {
        action: 'WAIT',
        reason: 'Recovery is already in progress. Waiting for resolution.',
        isBlocking: true,
        nextAction: 'Monitor recovery status and update when complete.',
      };
    }

    return {
      action: 'ASK_USER',
      reason: `Unexpected state: ${state}. Escalating to user for decision.`,
      isBlocking: true,
    };
  }

  private handleDefinitiveFailure(context: TransactionContext): RecoveryDecision {
    const { failureCode, failureReason, amount, intentMaximum, intentExpiresAt, attemptCount } =
      context;

    // Insufficient funds - can't retry
    if (
      failureCode === 'BAD_REQUEST_ERROR' ||
      failureReason?.includes('insufficient') ||
      failureReason?.includes('balance')
    ) {
      return {
        action: 'ASK_USER',
        reason: 'Payment failed due to insufficient funds.',
        isBlocking: true,
        nextAction: 'Notify user to add funds or use a different payment method.',
        metadata: { failureCode, failureReason },
      };
    }

    // Too many attempts
    if (attemptCount >= 3) {
      return {
        action: 'STOP',
        reason: `Maximum retry attempts (3) reached. Stopping to prevent further failures.`,
        isBlocking: true,
        nextAction: 'Escalate to user with full failure report.',
        metadata: { attemptCount },
      };
    }

    // Intent expiring soon
    const timeToExpiry = new Date(intentExpiresAt).getTime() - Date.now();
    if (timeToExpiry < 5 * 60 * 1000) {
      return {
        action: 'REAUTHORIZE',
        reason: 'Intent contract expires in less than 5 minutes. Reauthorization needed before retry.',
        isBlocking: true,
        metadata: { timeToExpiry: Math.floor(timeToExpiry / 1000) },
      };
    }

    // Amount mismatch (shouldn't happen here but guard)
    if (amount > intentMaximum) {
      return {
        action: 'STOP',
        reason: 'Transaction amount exceeds intent maximum. Cannot retry without reauthorization.',
        isBlocking: true,
        metadata: { amount, intentMaximum },
      };
    }

    // Safe to retry
    return {
      action: 'RETRY',
      reason:
        'Payment definitively failed. The original attempt did not succeed. Safe to retry with a new payment attempt.',
      isBlocking: false,
      nextAction: 'Create new payment attempt with the same authorization.',
      metadata: { attemptCount: attemptCount + 1 },
    };
  }

  /**
   * After verification of UNKNOWN state, decide next step
   */
  afterVerification(
    verificationResult: 'CAPTURED' | 'FAILED' | 'STILL_UNKNOWN',
    context: TransactionContext
  ): RecoveryDecision {
    switch (verificationResult) {
      case 'CAPTURED':
        return {
          action: 'STOP',
          reason:
            'Verification confirmed: original payment was successfully captured. No retry needed.',
          riskPrevented: 'Duplicate payment of ₹' + context.amount + ' prevented.',
          isBlocking: false,
          nextAction: 'Mark transaction as COMPLETED.',
        };

      case 'FAILED':
        return this.handleDefinitiveFailure({
          ...context,
          state: 'PAYMENT_FAILED',
          failureReason: 'Confirmed by verification',
        });

      case 'STILL_UNKNOWN':
        return {
          action: 'WAIT',
          reason: 'Payment state still unresolved after verification. Escalating.',
          whyNotRetry: 'Cannot retry while payment state is uncertain.',
          isBlocking: true,
          nextAction: 'Wait for webhook confirmation or escalate to manual review.',
          metadata: { escalated: true },
        };
    }
  }
}

export const recoveryEngine = new RecoveryEngine();
