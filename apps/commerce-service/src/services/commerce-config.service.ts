import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { COMMON_TOKENS, type ICachePort } from '@lokshala/common';
import type { CommerceConfigDto } from '@lokshala/contracts';
import { PAYMENT_GATEWAY_TOKEN, type IPaymentGatewayPort } from '../domain/payment-gateway.port';

const CONFIG_KEY = 'config:v1';

interface StoredCommerceOverrides {
  manualPaymentsEnabled?: boolean;
  gstEnabled?: boolean;
  gstRatePercent?: number;
  gstCompanyName?: string;
  gstNumber?: string;
  gstAddress?: string;
  defaultCommissionPercent?: number;
  minPayoutAmount?: number;
}

@Injectable()
export class CommerceConfigService {
  constructor(
    private readonly env: ConfigService,
    @Inject(COMMON_TOKENS.CACHE_PORT) private readonly cache: ICachePort,
    @Inject(PAYMENT_GATEWAY_TOKEN) private readonly gateway: IPaymentGatewayPort,
  ) {}

  async getConfig(): Promise<CommerceConfigDto> {
    const saved = (await this.cache.get<StoredCommerceOverrides>(CONFIG_KEY)) ?? {};
    const gstEnvEnabled = this.env.get<string>('GST_ENABLED', 'true').toLowerCase() !== 'false';
    const manualEnvEnabled = this.env.get<string>('MANUAL_PAYMENTS_ENABLED', 'true').toLowerCase() !== 'false';

    return {
      currency: 'INR',
      razorpayEnabled: this.gateway.isConfigured(),
      razorpayKeyId: this.gateway.getPublicKeyId(),
      manualPaymentsEnabled: saved.manualPaymentsEnabled ?? manualEnvEnabled,
      gstEnabled: saved.gstEnabled ?? gstEnvEnabled,
      gstRatePercent: saved.gstRatePercent ?? Math.max(0, Math.min(50, Number(this.env.get('GST_RATE_PERCENT', '18')) || 18)),
      gstCompanyName: saved.gstCompanyName ?? this.env.get<string>('GST_COMPANY_NAME', 'Lokshala Learning Pvt. Ltd.'),
      gstNumber: saved.gstNumber ?? this.env.get<string>('GST_NUMBER', ''),
      gstAddress: saved.gstAddress ?? this.env.get<string>('GST_ADDRESS', 'India'),
      defaultCommissionPercent:
        saved.defaultCommissionPercent ??
        Math.max(0, Math.min(100, Number(this.env.get('DEFAULT_COMMISSION_PERCENT', '70')) || 70)),
      minPayoutAmount:
        saved.minPayoutAmount ??
        Math.max(100, Number(this.env.get('MIN_PAYOUT_AMOUNT', '50000')) || 50000),
    };
  }

  async updateConfig(input: Partial<StoredCommerceOverrides>): Promise<CommerceConfigDto> {
    const current = (await this.cache.get<StoredCommerceOverrides>(CONFIG_KEY)) ?? {};
    const next: StoredCommerceOverrides = {
      ...current,
      ...(input.manualPaymentsEnabled !== undefined ? { manualPaymentsEnabled: Boolean(input.manualPaymentsEnabled) } : {}),
      ...(input.gstEnabled !== undefined ? { gstEnabled: Boolean(input.gstEnabled) } : {}),
      ...(input.gstRatePercent !== undefined
        ? { gstRatePercent: Math.max(0, Math.min(50, Math.trunc(Number(input.gstRatePercent) || 0))) }
        : {}),
      ...(input.gstCompanyName !== undefined ? { gstCompanyName: String(input.gstCompanyName).trim().slice(0, 140) || 'Lokshala Learning' } : {}),
      ...(input.gstNumber !== undefined ? { gstNumber: String(input.gstNumber).trim().toUpperCase().slice(0, 32) } : {}),
      ...(input.gstAddress !== undefined ? { gstAddress: String(input.gstAddress).trim().slice(0, 240) } : {}),
      ...(input.defaultCommissionPercent !== undefined
        ? { defaultCommissionPercent: Math.max(0, Math.min(100, Math.trunc(Number(input.defaultCommissionPercent) || 0))) }
        : {}),
      ...(input.minPayoutAmount !== undefined
        ? { minPayoutAmount: Math.max(100, Math.trunc(Number(input.minPayoutAmount) || 50000)) }
        : {}),
    };
    await this.cache.set(CONFIG_KEY, next);
    return this.getConfig();
  }
}
