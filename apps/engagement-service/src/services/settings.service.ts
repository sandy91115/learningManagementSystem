import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { COMMON_TOKENS, DomainException, type ICachePort } from '@lokshala/common';
import type { PublicBrandingDto, SecretStatusDto } from '@lokshala/contracts';
import type { Prisma } from '../../generated/prisma';
import { decryptSecretsJson, encryptSecretsJson } from '../domain/engagement.helpers';
import { MAILER_PORT_TOKEN, type IMailerPort, type SmtpRuntimeConfig } from '../domain/mailer.port';
import { PrismaService } from '../prisma.service';

const BRANDING_CACHE_KEY = 'branding:public:v1';

const CONFIG_KEYS = [
  'mail_mailer',
  'mail_host',
  'mail_port',
  'mail_scheme',
  'mail_username',
  'mail_from_address',
  'mail_from_name',
  'razorpay_key',
  'google_client_id',
  'google_redirect',
  'meta_app_id',
  'meta_redirect',
  'gemini_model',
  'openai_model',
  'zoom_account_id',
  'zoom_client_id',
] as const;

const SECRET_ENV_MAP: Record<string, string> = {
  mail_password: 'SMTP_PASS',
  razorpay_secret: 'RAZORPAY_KEY_SECRET',
  razorpay_webhook_secret: 'RAZORPAY_WEBHOOK_SECRET',
  google_client_secret: 'GOOGLE_CLIENT_SECRET',
  meta_app_secret: 'META_APP_SECRET',
  gemini_key: 'GEMINI_API_KEY',
  openai_key: 'OPENAI_API_KEY',
  zoom_client_secret: 'ZOOM_CLIENT_SECRET',
  google_meet_access_token: 'GOOGLE_MEET_ACCESS_TOKEN',
};

@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly env: ConfigService,
    @Inject(COMMON_TOKENS.CACHE_PORT) private readonly cache: ICachePort,
    @Inject(MAILER_PORT_TOKEN) private readonly mailer: IMailerPort,
  ) {}

  private encryptionPassphrase(): string {
    return (
      this.env.get<string>('SETTINGS_ENCRYPTION_KEY', '').trim() ||
      this.env.get<string>('JWT_ACCESS_SECRET', 'lokshala-dev-settings-key')
    );
  }

  async ensureRow() {
    const existing = await this.prisma.lmsSetting.findFirst({ orderBy: { id: 'asc' } });
    if (existing) return existing;
    return this.prisma.lmsSetting.create({
      data: {
        name: 'Lokshala',
        tagline: 'A little progress. A world of possibilities.',
        supportEmail: this.env.get<string>('SMTP_FROM', 'support@lokshala.local'),
        registrationOpen: this.env.get<string>('REGISTRATION_OPEN', 'true') !== 'false',
        googleLoginEnabled: this.env.get<string>('GOOGLE_OAUTH_ENABLED', 'false') === 'true',
        metaLoginEnabled: this.env.get<string>('META_OAUTH_ENABLED', 'false') === 'true',
        aiProvider: this.env.get<string>('AI_PROVIDER', 'heuristic'),
      },
    });
  }

  async getPublicBranding(): Promise<{ branding: PublicBrandingDto }> {
    const cached = await this.cache.get<PublicBrandingDto>(BRANDING_CACHE_KEY);
    if (cached) return { branding: cached };
    const row = await this.ensureRow();
    const branding: PublicBrandingDto = {
      name: row.name,
      tagline: row.tagline,
      supportEmail: row.supportEmail,
      darkModeDefault: row.darkModeDefault,
      registrationOpen: row.registrationOpen,
      googleLoginEnabled: row.googleLoginEnabled,
      metaLoginEnabled: row.metaLoginEnabled,
      coursesPerPage: row.coursesPerPage,
    };
    await this.cache.set(BRANDING_CACHE_KEY, branding, 120);
    return { branding };
  }

  async getSettings() {
    const row = await this.ensureRow();
    const { integrationSecrets: _hidden, ...safe } = row;
    return { settings: safe };
  }

  async updateSettings(input: Record<string, unknown>) {
    const row = await this.ensureRow();
    const str = (k: string, max: number) =>
      input[k] !== undefined ? String(input[k] ?? '').trim().slice(0, max) : undefined;
    const optStr = (k: string, max: number) =>
      input[k] !== undefined ? String(input[k] ?? '').trim().slice(0, max) || null : undefined;
    const bool = (k: string) => (input[k] !== undefined ? Boolean(input[k]) : undefined);
    const intRange = (k: string, min: number, max: number) =>
      input[k] !== undefined ? Math.max(min, Math.min(max, Math.trunc(Number(input[k]) || 0))) : undefined;

    const darkMode =
      input.darkModeDefault === 'dark' || input.darkModeDefault === 'light' || input.darkModeDefault === 'system'
        ? input.darkModeDefault
        : undefined;

    const updated = await this.prisma.lmsSetting.update({
      where: { id: row.id },
      data: {
        ...(str('name', 120) ? { name: str('name', 120) } : {}),
        ...(str('tagline', 240) !== undefined ? { tagline: str('tagline', 240)! } : {}),
        ...(str('supportEmail', 180) ? { supportEmail: str('supportEmail', 180) } : {}),
        ...(optStr('paymentInstructions', 3000) !== undefined ? { paymentInstructions: optStr('paymentInstructions', 3000) } : {}),
        ...(bool('registrationOpen') !== undefined ? { registrationOpen: bool('registrationOpen') } : {}),
        ...(bool('emailNotifications') !== undefined ? { emailNotifications: bool('emailNotifications') } : {}),
        ...(bool('requireEmailVerification') !== undefined ? { requireEmailVerification: bool('requireEmailVerification') } : {}),
        ...(bool('manualPayments') !== undefined ? { manualPayments: bool('manualPayments') } : {}),
        ...(intRange('coursesPerPage', 3, 48) !== undefined ? { coursesPerPage: intRange('coursesPerPage', 3, 48) } : {}),
        ...(intRange('uploadMaxMb', 1, 500) !== undefined ? { uploadMaxMb: intRange('uploadMaxMb', 1, 500) } : {}),
        ...(str('timezone', 80) ? { timezone: str('timezone', 80) } : {}),
        ...(optStr('certificateSignatory', 140) !== undefined ? { certificateSignatory: optStr('certificateSignatory', 140) } : {}),
        ...(bool('gstEnabled') !== undefined ? { gstEnabled: bool('gstEnabled') } : {}),
        ...(intRange('gstRatePercent', 0, 50) !== undefined ? { gstRatePercent: intRange('gstRatePercent', 0, 50) } : {}),
        ...(optStr('gstNumber', 40) !== undefined ? { gstNumber: optStr('gstNumber', 40)?.toUpperCase() ?? null } : {}),
        ...(optStr('businessName', 180) !== undefined ? { businessName: optStr('businessName', 180) } : {}),
        ...(optStr('businessAddress', 500) !== undefined ? { businessAddress: optStr('businessAddress', 500) } : {}),
        ...(intRange('maxActiveSessions', 0, 50) !== undefined ? { maxActiveSessions: intRange('maxActiveSessions', 0, 50) } : {}),
        ...(intRange('instructorCommissionPercent', 0, 100) !== undefined
          ? { instructorCommissionPercent: intRange('instructorCommissionPercent', 0, 100) }
          : {}),
        ...(intRange('minPayoutAmount', 100, 10_000_000) !== undefined
          ? { minPayoutAmount: intRange('minPayoutAmount', 100, 10_000_000) }
          : {}),
        ...(darkMode ? { darkModeDefault: darkMode } : {}),
      },
    });

    await this.cache.del(BRANDING_CACHE_KEY);
    const { integrationSecrets: _hidden, ...safe } = updated;
    return { settings: safe, message: 'Platform settings saved.' };
  }

  async getSetupStatus() {
    const row = await this.ensureRow();
    const cfg = (row.integrationConfig && typeof row.integrationConfig === 'object'
      ? row.integrationConfig
      : {}) as Record<string, string>;
    const dbSecrets = decryptSecretsJson(row.integrationSecrets, this.encryptionPassphrase());

    const secrets: SecretStatusDto[] = Object.entries(SECRET_ENV_MAP).map(([key, envKey]) => {
      if (dbSecrets[key]) return { key, set: true, source: 'db' };
      if (this.env.get<string>(envKey, '').trim()) return { key, set: true, source: 'env' };
      return { key, set: false, source: 'none' };
    });

    const port = this.env.get<string>('API_GATEWAY_PORT', '3000');
    const apiOrigin = this.env.get<string>('API_PUBLIC_URL', `http://localhost:${port}`).replace(/\/$/, '');

    return {
      toggles: {
        emailNotifications: row.emailNotifications,
        razorpayEnabled: row.razorpayEnabled,
        googleLoginEnabled: row.googleLoginEnabled,
        metaLoginEnabled: row.metaLoginEnabled,
        aiProvider: row.aiProvider,
      },
      config: {
        mail_mailer: cfg.mail_mailer ?? (this.env.get<string>('SMTP_HOST', '').trim() ? 'smtp' : 'log'),
        mail_host: cfg.mail_host ?? this.env.get<string>('SMTP_HOST', ''),
        mail_port: cfg.mail_port ?? this.env.get<string>('SMTP_PORT', '587'),
        mail_scheme: cfg.mail_scheme ?? 'tls',
        mail_username: cfg.mail_username ?? this.env.get<string>('SMTP_USER', ''),
        mail_from_address: cfg.mail_from_address ?? this.env.get<string>('SMTP_FROM', 'no-reply@lokshala.local'),
        mail_from_name: cfg.mail_from_name ?? row.name,
        razorpay_key: cfg.razorpay_key ?? this.env.get<string>('RAZORPAY_KEY_ID', ''),
        google_client_id: cfg.google_client_id ?? this.env.get<string>('GOOGLE_CLIENT_ID', ''),
        google_redirect: cfg.google_redirect ?? this.env.get<string>('GOOGLE_REDIRECT_URI', `${apiOrigin}/api/v1/auth/google/callback`),
        meta_app_id: cfg.meta_app_id ?? this.env.get<string>('META_APP_ID', ''),
        meta_redirect: cfg.meta_redirect ?? this.env.get<string>('META_REDIRECT_URI', `${apiOrigin}/api/v1/auth/meta/callback`),
        gemini_model: cfg.gemini_model ?? (this.env.get<string>('AI_MODEL', '') || 'gemini-2.0-flash'),
        openai_model: cfg.openai_model ?? 'gpt-4o-mini',
        zoom_account_id: cfg.zoom_account_id ?? '',
        zoom_client_id: cfg.zoom_client_id ?? '',
      },
      secrets,
      endpoints: {
        razorpayWebhookUrl: `${apiOrigin}/api/v1/webhooks/razorpay`,
        googleCallbackUrl: `${apiOrigin}/api/v1/auth/google/callback`,
        metaCallbackUrl: `${apiOrigin}/api/v1/auth/meta/callback`,
      },
    };
  }

  async updateSetup(input: {
    toggles?: Partial<{
      emailNotifications: boolean;
      razorpayEnabled: boolean;
      googleLoginEnabled: boolean;
      metaLoginEnabled: boolean;
      aiProvider: string;
    }>;
    config?: Record<string, string | number | null>;
    secrets?: Record<string, string | null>;
    clearSecrets?: string[];
  }) {
    const row = await this.ensureRow();
    const nextCfg: Record<string, string> = {
      ...((row.integrationConfig && typeof row.integrationConfig === 'object' ? row.integrationConfig : {}) as Record<string, string>),
    };
    if (input.config && typeof input.config === 'object') {
      for (const key of CONFIG_KEYS) {
        if (key in input.config) {
          const val = String(input.config[key] ?? '').trim();
          if (!val) delete nextCfg[key];
          else nextCfg[key] = val.slice(0, 500);
        }
      }
    }

    const nextSecrets = decryptSecretsJson(row.integrationSecrets, this.encryptionPassphrase());
    for (const key of input.clearSecrets ?? []) {
      delete nextSecrets[key];
    }
    if (input.secrets && typeof input.secrets === 'object') {
      for (const key of Object.keys(SECRET_ENV_MAP)) {
        const val = input.secrets[key];
        if (typeof val === 'string' && val.trim()) {
          nextSecrets[key] = val.trim().slice(0, 2048);
        }
      }
    }

    const encryptedSecrets =
      Object.keys(nextSecrets).length > 0
        ? encryptSecretsJson(nextSecrets, this.encryptionPassphrase())
        : null;

    const aiProvider =
      input.toggles?.aiProvider && ['heuristic', 'gemini', 'openai'].includes(input.toggles.aiProvider)
        ? input.toggles.aiProvider
        : row.aiProvider;

    await this.prisma.lmsSetting.update({
      where: { id: row.id },
      data: {
        emailNotifications: input.toggles?.emailNotifications ?? row.emailNotifications,
        razorpayEnabled: input.toggles?.razorpayEnabled ?? row.razorpayEnabled,
        googleLoginEnabled: input.toggles?.googleLoginEnabled ?? row.googleLoginEnabled,
        metaLoginEnabled: input.toggles?.metaLoginEnabled ?? row.metaLoginEnabled,
        aiProvider,
        integrationConfig: nextCfg as Prisma.InputJsonValue,
        integrationSecrets: encryptedSecrets,
      },
    });

    await this.cache.del(BRANDING_CACHE_KEY);
    return { ...(await this.getSetupStatus()), message: 'Integration settings and encrypted secrets saved.' };
  }

  async resolveSmtpConfig(): Promise<{ enabled: boolean; smtp: SmtpRuntimeConfig }> {
    const row = await this.ensureRow();
    const cfg = (row.integrationConfig && typeof row.integrationConfig === 'object'
      ? row.integrationConfig
      : {}) as Record<string, string>;
    const secrets = decryptSecretsJson(row.integrationSecrets, this.encryptionPassphrase());
    const host = (cfg.mail_host ?? this.env.get<string>('SMTP_HOST', '')).trim();
    const mailer = (cfg.mail_mailer ?? (host ? 'smtp' : 'log')) === 'smtp' ? 'smtp' : 'log';
    const scheme = cfg.mail_scheme === 'ssl' || cfg.mail_scheme === 'none' ? cfg.mail_scheme : 'tls';

    return {
      enabled: row.emailNotifications,
      smtp: {
        mailer,
        host,
        port: Math.max(1, Math.min(65535, Number(cfg.mail_port ?? this.env.get('SMTP_PORT', '587')) || 587)),
        scheme,
        username: cfg.mail_username ?? this.env.get<string>('SMTP_USER', ''),
        password: secrets.mail_password ?? this.env.get<string>('SMTP_PASS', ''),
        fromAddress: cfg.mail_from_address ?? this.env.get<string>('SMTP_FROM', 'no-reply@lokshala.local'),
        fromName: cfg.mail_from_name ?? row.name,
      },
    };
  }

  async sendEmailIfEnabled(to: string, subject: string, text: string): Promise<void> {
    if (!to || !to.includes('@')) return;
    const { enabled, smtp } = await this.resolveSmtpConfig();
    if (!enabled) return;
    await this.mailer.send({ to, subject, text, config: smtp }).catch(() => undefined);
  }

  async sendTestEmail(to: string) {
    const clean = String(to ?? '').trim();
    if (!clean || !clean.includes('@')) {
      throw DomainException.invalidArgument('Provide a valid recipient email address.');
    }
    const { smtp } = await this.resolveSmtpConfig();
    const result = await this.mailer.send({
      to: clean,
      subject: 'Lokshala LMS — Test Email',
      text: `This is a test email from Lokshala LMS engagement-service sent at ${new Date().toISOString()}.`,
      config: smtp,
    });
    return { success: true, message: result.message };
  }
}
