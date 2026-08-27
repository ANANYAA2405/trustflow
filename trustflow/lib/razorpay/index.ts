// TRUSTFLOW Razorpay Integration
// Real Razorpay Test Mode implementation

import crypto from 'crypto';

const RAZORPAY_KEY_ID = process.env.RAZORPAY_KEY_ID || '';
const RAZORPAY_KEY_SECRET = process.env.RAZORPAY_KEY_SECRET || '';
const RAZORPAY_WEBHOOK_SECRET = process.env.RAZORPAY_WEBHOOK_SECRET || '';

export const isDemoMode =
  !RAZORPAY_KEY_ID ||
  !RAZORPAY_KEY_SECRET ||
  RAZORPAY_KEY_ID === 'rzp_test_demo' ||
  process.env.NEXT_PUBLIC_DEMO_MODE === 'true';

export interface RazorpayOrder {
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

export interface RazorpayPayment {
  id: string;
  entity: string;
  amount: number;
  currency: string;
  status: string;
  order_id: string;
  method: string;
  captured: boolean;
  created_at: number;
  error_code?: string;
  error_description?: string;
}

export interface CreateOrderParams {
  amount: number; // in paise
  currency: string;
  receipt: string;
  notes?: Record<string, string>;
}

class RazorpayClient {
  private baseUrl = 'https://api.razorpay.com/v1';
  private authHeader: string;

  constructor() {
    this.authHeader =
      'Basic ' + Buffer.from(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`).toString('base64');
  }

  async createOrder(params: CreateOrderParams): Promise<RazorpayOrder> {
    if (isDemoMode) {
      return this.simulateOrder(params);
    }

    const response = await fetch(`${this.baseUrl}/orders`, {
      method: 'POST',
      headers: {
        Authorization: this.authHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: Math.round(params.amount * 100), // Convert to paise
        currency: params.currency,
        receipt: params.receipt,
        notes: params.notes || {},
      }),
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error?.description || 'Failed to create Razorpay order');
    }

    return response.json();
  }

  async fetchPayment(paymentId: string): Promise<RazorpayPayment> {
    if (isDemoMode) {
      return this.simulatePaymentFetch(paymentId);
    }

    const response = await fetch(`${this.baseUrl}/payments/${paymentId}`, {
      headers: { Authorization: this.authHeader },
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error?.description || 'Failed to fetch payment');
    }

    return response.json();
  }

  async fetchOrderPayments(orderId: string): Promise<{ items: RazorpayPayment[] }> {
    if (isDemoMode) {
      return { items: [] };
    }

    const response = await fetch(`${this.baseUrl}/orders/${orderId}/payments`, {
      headers: { Authorization: this.authHeader },
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error?.description || 'Failed to fetch order payments');
    }

    return response.json();
  }

  async capturePayment(paymentId: string, amount: number): Promise<RazorpayPayment> {
    if (isDemoMode) {
      return this.simulateCapture(paymentId, amount);
    }

    const response = await fetch(`${this.baseUrl}/payments/${paymentId}/capture`, {
      method: 'POST',
      headers: {
        Authorization: this.authHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ amount: Math.round(amount * 100), currency: 'INR' }),
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error?.description || 'Failed to capture payment');
    }

    return response.json();
  }

  verifyWebhookSignature(body: string, signature: string): boolean {
    if (isDemoMode) return true;

    const expectedSignature = crypto
      .createHmac('sha256', RAZORPAY_WEBHOOK_SECRET)
      .update(body)
      .digest('hex');

    return crypto.timingSafeEqual(
      Buffer.from(expectedSignature),
      Buffer.from(signature)
    );
  }

  verifyPaymentSignature(params: {
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
  }): boolean {
    if (isDemoMode) return true;

    const message = `${params.razorpay_order_id}|${params.razorpay_payment_id}`;
    const expectedSignature = crypto
      .createHmac('sha256', RAZORPAY_KEY_SECRET)
      .update(message)
      .digest('hex');

    return crypto.timingSafeEqual(
      Buffer.from(expectedSignature),
      Buffer.from(params.razorpay_signature)
    );
  }

  // Demo/simulation methods - clearly labeled
  private simulateOrder(params: CreateOrderParams): RazorpayOrder {
    const orderId = `order_DEMO${Date.now().toString(36).toUpperCase()}`;
    return {
      id: orderId,
      entity: 'order',
      amount: Math.round(params.amount * 100),
      amount_paid: 0,
      amount_due: Math.round(params.amount * 100),
      currency: params.currency,
      receipt: params.receipt,
      status: 'created',
      created_at: Math.floor(Date.now() / 1000),
    };
  }

  private simulatePaymentFetch(paymentId: string): RazorpayPayment {
    // If it starts with DEMO, simulate based on stored state
    const isCaptured = paymentId.includes('CAP');
    const isFailed = paymentId.includes('FAIL');

    return {
      id: paymentId,
      entity: 'payment',
      amount: 138600, // ₹1386 in paise
      currency: 'INR',
      status: isCaptured ? 'captured' : isFailed ? 'failed' : 'authorized',
      order_id: `order_DEMO${Date.now().toString(36).toUpperCase()}`,
      method: 'upi',
      captured: isCaptured,
      created_at: Math.floor(Date.now() / 1000),
    };
  }

  private simulateCapture(paymentId: string, amount: number): RazorpayPayment {
    return {
      id: paymentId,
      entity: 'payment',
      amount: Math.round(amount * 100),
      currency: 'INR',
      status: 'captured',
      order_id: `order_DEMO${Date.now().toString(36).toUpperCase()}`,
      method: 'upi',
      captured: true,
      created_at: Math.floor(Date.now() / 1000),
    };
  }

  getPublicKey(): string {
    return RAZORPAY_KEY_ID;
  }
}

export const razorpay = new RazorpayClient();
export { RAZORPAY_KEY_ID };
