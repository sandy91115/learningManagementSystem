import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DomainException } from '@lokshala/common';
import { hmacSha256Hex, safeEqualString } from '../domain/commerce.helpers';
import type {
  GatewayOrderResult,
  GatewayPaymentEntity,
  GatewayRefundEntity,
  GatewaySubscriptionResult,
  IPaymentGatewayPort,
} from '../domain/payment-gateway.port';

const RAZORPAY_API_BASE = 'https://api.razorpay.com/v1';

@Injectable()
export class RazorpayHttpGateway implements IPaymentGatewayPort {
  private readonly logger = new Logger(RazorpayHttpGateway.name);

  constructor(private readonly config: ConfigService) {}

  private keyId(): string {
    return this.config.get<string>('RAZORPAY_KEY_ID', '').trim();
  }

  private keySecret(): string {
    return this.config.get<string>('RAZORPAY_KEY_SECRET', '').trim();
  }

  private webhookSecret(): string {
    return this.config.get<string>('RAZORPAY_WEBHOOK_SECRET', '').trim();
  }

  isConfigured(): boolean {
    const flag = this.config.get<string>('RAZORPAY_ENABLED', 'true').toLowerCase() !== 'false';
    return flag && Boolean(this.keyId()) && Boolean(this.keySecret());
  }

  getPublicKeyId(): string | null {
    return this.isConfigured() ? this.keyId() : null;
  }

  hasWebhookSecret(): boolean {
    return Boolean(this.webhookSecret());
  }

  verifyCheckoutSignature(providerOrderId: string, paymentId: string, signature: string): boolean {
    const secret = this.keySecret();
    if (!secret || !providerOrderId || !paymentId || !signature) return false;
    const expected = hmacSha256Hex(`${providerOrderId}|${paymentId}`, secret);
    return safeEqualString(expected, signature.trim());
  }

  verifyWebhookSignature(rawBody: string, signature: string): boolean {
    const secret = this.webhookSecret();
    if (!secret || !signature) return false;
    const expected = hmacSha256Hex(rawBody, secret);
    return safeEqualString(expected, signature.trim());
  }

  async createOrder(input: {
    amount: number;
    currency: string;
    receipt: string;
    notes: Record<string, string>;
  }): Promise<GatewayOrderResult> {
    const remote = await this.request<GatewayOrderResult>('POST', '/orders', {
      amount: input.amount,
      currency: input.currency,
      receipt: input.receipt,
      notes: input.notes,
    });
    if (
      !remote?.id ||
      !remote.id.startsWith('order_') ||
      Number(remote.amount) !== input.amount ||
      remote.currency !== input.currency
    ) {
      throw DomainException.unavailable('Invalid payment provider order response.');
    }
    return remote;
  }

  async fetchPayment(paymentId: string): Promise<GatewayPaymentEntity> {
    if (!/^pay_[a-zA-Z0-9]+$/.test(paymentId)) {
      throw DomainException.invalidArgument('Invalid Razorpay payment identifier.');
    }
    return this.request<GatewayPaymentEntity>('GET', `/payments/${encodeURIComponent(paymentId)}`);
  }

  async refundPayment(input: {
    paymentId: string;
    amount: number;
    idempotencyKey: string;
  }): Promise<GatewayRefundEntity> {
    return this.request<GatewayRefundEntity>(
      'POST',
      `/payments/${encodeURIComponent(input.paymentId)}/refund`,
      { amount: input.amount },
      { 'X-Refund-Idempotency': input.idempotencyKey },
    );
  }

  async createSubscription(input: {
    planId: string;
    totalCount: number;
    startAtEpoch?: number;
    notes: Record<string, string>;
  }): Promise<GatewaySubscriptionResult> {
    const body: Record<string, unknown> = {
      plan_id: input.planId,
      total_count: input.totalCount,
      customer_notify: 1,
      notes: input.notes,
    };
    if (input.startAtEpoch) body.start_at = input.startAtEpoch;

    const remote = await this.request<GatewaySubscriptionResult>('POST', '/subscriptions', body);
    if (!remote?.id || !String(remote.id).startsWith('sub_')) {
      throw DomainException.unavailable('Invalid subscription response from Razorpay.');
    }
    return remote;
  }

  async cancelSubscription(providerSubscriptionId: string): Promise<void> {
    if (!this.isConfigured()) return;
    try {
      await this.request('POST', `/subscriptions/${encodeURIComponent(providerSubscriptionId)}/cancel`, {
        cancel_at_cycle_end: 1,
      });
    } catch (err) {
      this.logger.warn(
        `Unable to cancel remote Razorpay subscription ${providerSubscriptionId}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  private async request<T>(
    method: 'GET' | 'POST',
    path: string,
    body?: Record<string, unknown>,
    extraHeaders: Record<string, string> = {},
  ): Promise<T> {
    if (!this.isConfigured()) {
      throw DomainException.unavailable('Razorpay online payments are not configured.');
    }
    const auth = Buffer.from(`${this.keyId()}:${this.keySecret()}`, 'utf8').toString('base64');
    let res: Response;
    try {
      res = await fetch(`${RAZORPAY_API_BASE}${path}`, {
        method,
        headers: {
          Authorization: `Basic ${auth}`,
          Accept: 'application/json',
          ...(body ? { 'Content-Type': 'application/json' } : {}),
          ...extraHeaders,
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(15_000),
      });
    } catch (err) {
      this.logger.error(`Razorpay ${method} ${path} failed: ${err instanceof Error ? err.message : String(err)}`);
      throw DomainException.unavailable('Payment provider is temporarily unavailable. Please try again.');
    }

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      this.logger.warn(`Razorpay ${method} ${path} returned HTTP ${res.status}: ${text.slice(0, 300)}`);
      throw DomainException.unavailable(`Payment provider rejected request (HTTP ${res.status}).`);
    }
    return (await res.json()) as T;
  }
}
