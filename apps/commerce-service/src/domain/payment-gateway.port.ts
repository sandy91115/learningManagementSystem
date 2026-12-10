export const PAYMENT_GATEWAY_TOKEN = Symbol('PAYMENT_GATEWAY_PORT');

export interface GatewayOrderResult {
  id: string;
  amount: number;
  currency: string;
}

export interface GatewayPaymentEntity {
  id: string;
  order_id: string;
  status: string;
  amount: number;
  currency: string;
  amount_refunded?: number;
}

export interface GatewayRefundEntity {
  id: string;
  payment_id: string;
  amount: number;
  status: 'pending' | 'processed' | 'failed' | string;
}

export interface GatewaySubscriptionResult {
  id: string;
  short_url?: string | null;
}

export interface IPaymentGatewayPort {
  isConfigured(): boolean;
  getPublicKeyId(): string | null;
  hasWebhookSecret(): boolean;
  verifyCheckoutSignature(providerOrderId: string, paymentId: string, signature: string): boolean;
  verifyWebhookSignature(rawBody: string, signature: string): boolean;
  createOrder(input: { amount: number; currency: string; receipt: string; notes: Record<string, string> }): Promise<GatewayOrderResult>;
  fetchPayment(paymentId: string): Promise<GatewayPaymentEntity>;
  refundPayment(input: { paymentId: string; amount: number; idempotencyKey: string }): Promise<GatewayRefundEntity>;
  createSubscription(input: {
    planId: string;
    totalCount: number;
    startAtEpoch?: number;
    notes: Record<string, string>;
  }): Promise<GatewaySubscriptionResult>;
  cancelSubscription(providerSubscriptionId: string): Promise<void>;
}
