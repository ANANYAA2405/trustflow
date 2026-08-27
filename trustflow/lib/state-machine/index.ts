// TRUSTFLOW Payment State Machine
// Centralized, validated state transitions

export type TransactionState =
  | 'INTENT_CREATED'
  | 'AUTHORIZED'
  | 'ORDER_CREATED'
  | 'PAYMENT_INITIATED'
  | 'PAYMENT_PROCESSING'
  | 'PAYMENT_AUTHORIZED'
  | 'PAYMENT_CAPTURED'
  | 'PAYMENT_FAILED'
  | 'PAYMENT_UNKNOWN'
  | 'PAYMENT_LATE_AUTHORIZATION'
  | 'RECOVERY_REQUIRED'
  | 'RECOVERY_IN_PROGRESS'
  | 'COMPLETED'
  | 'BLOCKED'
  | 'EXPIRED';

// Valid transitions: from -> [allowed to states]
const VALID_TRANSITIONS: Record<TransactionState, TransactionState[]> = {
  INTENT_CREATED: ['AUTHORIZED', 'BLOCKED', 'EXPIRED'],
  AUTHORIZED: ['ORDER_CREATED', 'BLOCKED', 'EXPIRED'],
  ORDER_CREATED: ['PAYMENT_INITIATED', 'BLOCKED', 'EXPIRED'],
  PAYMENT_INITIATED: [
    'PAYMENT_PROCESSING',
    'PAYMENT_AUTHORIZED',
    'PAYMENT_CAPTURED',
    'PAYMENT_FAILED',
    'PAYMENT_UNKNOWN',
    'BLOCKED',
  ],
  PAYMENT_PROCESSING: [
    'PAYMENT_AUTHORIZED',
    'PAYMENT_CAPTURED',
    'PAYMENT_FAILED',
    'PAYMENT_UNKNOWN',
  ],
  PAYMENT_AUTHORIZED: ['PAYMENT_CAPTURED', 'PAYMENT_FAILED', 'PAYMENT_UNKNOWN'],
  PAYMENT_CAPTURED: ['COMPLETED'],
  PAYMENT_FAILED: ['RECOVERY_REQUIRED', 'BLOCKED', 'EXPIRED'],
  PAYMENT_UNKNOWN: [
    'PAYMENT_CAPTURED',
    'PAYMENT_FAILED',
    'PAYMENT_LATE_AUTHORIZATION',
    'RECOVERY_REQUIRED',
    'RECOVERY_IN_PROGRESS',
  ],
  PAYMENT_LATE_AUTHORIZATION: ['PAYMENT_CAPTURED', 'COMPLETED'],
  RECOVERY_REQUIRED: ['RECOVERY_IN_PROGRESS', 'BLOCKED', 'EXPIRED'],
  RECOVERY_IN_PROGRESS: [
    'COMPLETED',
    'PAYMENT_INITIATED',
    'PAYMENT_UNKNOWN',
    'BLOCKED',
    'EXPIRED',
  ],
  COMPLETED: [], // Terminal state - no transitions allowed
  BLOCKED: [], // Terminal state - no transitions allowed
  EXPIRED: [], // Terminal state - no transitions allowed
};

export class StateMachineError extends Error {
  constructor(
    message: string,
    public from: TransactionState,
    public to: TransactionState
  ) {
    super(message);
    this.name = 'StateMachineError';
  }
}

export function validateTransition(
  from: TransactionState,
  to: TransactionState
): void {
  const allowed = VALID_TRANSITIONS[from];
  if (!allowed) {
    throw new StateMachineError(
      `Unknown state: ${from}`,
      from,
      to
    );
  }
  if (!allowed.includes(to)) {
    throw new StateMachineError(
      `Invalid state transition: ${from} → ${to}. Allowed: [${allowed.join(', ')}]`,
      from,
      to
    );
  }
}

export function canTransition(from: TransactionState, to: TransactionState): boolean {
  try {
    validateTransition(from, to);
    return true;
  } catch {
    return false;
  }
}

export function isTerminalState(state: TransactionState): boolean {
  return VALID_TRANSITIONS[state]?.length === 0;
}

export function isUnknownState(state: TransactionState): boolean {
  return state === 'PAYMENT_UNKNOWN';
}

export function requiresRecovery(state: TransactionState): boolean {
  return state === 'RECOVERY_REQUIRED' || state === 'RECOVERY_IN_PROGRESS';
}

export function getStateLabel(state: TransactionState): string {
  const labels: Record<TransactionState, string> = {
    INTENT_CREATED: 'Intent Created',
    AUTHORIZED: 'Authorized',
    ORDER_CREATED: 'Order Created',
    PAYMENT_INITIATED: 'Payment Initiated',
    PAYMENT_PROCESSING: 'Processing',
    PAYMENT_AUTHORIZED: 'Payment Authorized',
    PAYMENT_CAPTURED: 'Payment Captured',
    PAYMENT_FAILED: 'Payment Failed',
    PAYMENT_UNKNOWN: 'Payment Unknown',
    PAYMENT_LATE_AUTHORIZATION: 'Late Authorization',
    RECOVERY_REQUIRED: 'Recovery Required',
    RECOVERY_IN_PROGRESS: 'Recovery In Progress',
    COMPLETED: 'Completed',
    BLOCKED: 'Blocked',
    EXPIRED: 'Expired',
  };
  return labels[state] || state;
}

export function getStateSeverity(
  state: TransactionState
): 'success' | 'warning' | 'error' | 'info' | 'neutral' {
  switch (state) {
    case 'COMPLETED':
    case 'PAYMENT_CAPTURED':
      return 'success';
    case 'PAYMENT_UNKNOWN':
    case 'RECOVERY_REQUIRED':
    case 'RECOVERY_IN_PROGRESS':
    case 'PAYMENT_LATE_AUTHORIZATION':
      return 'warning';
    case 'PAYMENT_FAILED':
    case 'BLOCKED':
    case 'EXPIRED':
      return 'error';
    case 'AUTHORIZED':
    case 'PAYMENT_AUTHORIZED':
      return 'info';
    default:
      return 'neutral';
  }
}

// The core principle: UNKNOWN ≠ FAILED
export const STATE_MACHINE_PRINCIPLE = `
TRUSTFLOW State Machine Principle:
- PAYMENT_UNKNOWN means the system doesn't know if payment succeeded
- UNKNOWN must NEVER automatically become FAILED
- UNKNOWN must NEVER trigger blind retry
- System must VERIFY before taking any financial action
- "I DON'T KNOW" ≠ "IT FAILED"
`;
