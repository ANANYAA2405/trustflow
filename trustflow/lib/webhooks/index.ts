// TRUSTFLOW Webhook Processor
// Handles Razorpay webhook events and updates state machine

import { razorpay } from '../razorpay';
import { validateTransition, TransactionState } from '../state-machine';

export interface RazorpayWebhookPayload {
  entity: string;
  account_id: string;
  event: string;
  contains: string[];
  payload: {
    payment?: { entity: RazorpayPaymentEntity };
    order?: { entity: RazorpayOrderEntity };
  };
  created_at: number;
}

export interface RazorpayPaymentEntity {
  id: string;
  entity: string;
  amount: number;
  currency: string;
  status: string;
  order_id: string;
  method: string;
  captured: boolean;
  error_code?: string;
  error_description?: string;
  created_at: number;
}

export interface RazorpayOrderEntity {
  id: string;
  entity: string;
  amount: number;
  amount_paid: number;
  amount_due: number;
  currency: string;
  receipt: string;
  status: string;
  created_at: number;
}

export function getStateFromWebhookEvent(
  event: string,
  paymentStatus?: string
): TransactionState | null {
  switch (event) {
    case 'payment.authorized':
      return 'PAYMENT_AUTHORIZED';
    case 'payment.captured':
      return 'PAYMENT_CAPTURED';
    case 'payment.failed':
      return 'PAYMENT_FAILED';
    case 'order.paid':
      return 'PAYMENT_CAPTURED';
    default:
      return null;
  }
}

export function processWebhookSignature(
  rawBody: string,
  signature: string
): boolean {
  return razorpay.verifyWebhookSignature(rawBody, signature);
}

export const SUPPORTED_WEBHOOK_EVENTS = [
  'payment.authorized',
  'payment.captured',
  'payment.failed',
  'order.paid',
];
