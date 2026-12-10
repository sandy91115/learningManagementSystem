import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DomainException } from '@lokshala/common';
import type { ActorContext } from '@lokshala/contracts';
import type { Prisma } from '../../generated/prisma';
import {
  WEBHOOK_EVENT_CATALOG,
  endpointMatchesEvent,
  isSafeWebhookUrl,
  signWebhookPayload,
} from '../domain/engagement.helpers';
import { PrismaService } from '../prisma.service';

@Injectable()
export class WebhookService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  private allowPrivateIps(): boolean {
    return this.config.get<string>('WEBHOOK_ALLOW_PRIVATE_IPS', 'false').toLowerCase() === 'true';
  }

  private assertValidUrl(url: string): string {
    const clean = String(url ?? '').trim().slice(0, 2000);
    if (!isSafeWebhookUrl(clean, this.allowPrivateIps())) {
      throw DomainException.invalidArgument(
        'Webhook URL must use http/https and target a public host (private/loopback targets are blocked).',
      );
    }
    return clean;
  }

  private normalizeEvents(events: unknown): string[] {
    const allowed = new Set(WEBHOOK_EVENT_CATALOG);
    const list = Array.isArray(events)
      ? [...new Set(events.map((e) => String(e).trim()).filter((e) => allowed.has(e)))]
      : [];
    if (list.length === 0) throw DomainException.invalidArgument('Select at least one webhook event.');
    return list;
  }

  async listEndpoints() {
    const rows = await this.prisma.webhookEndpoint.findMany({
      include: { _count: { select: { deliveries: true } } },
      orderBy: { id: 'desc' },
    });
    return {
      availableEvents: WEBHOOK_EVENT_CATALOG,
      items: rows.map((r) => ({
        id: r.id,
        name: r.name,
        url: r.url,
        secretPreview: `${r.secret.slice(0, 8)}••••••••`,
        events: Array.isArray(r.events) ? r.events : [],
        active: r.active,
        deliveryCount: r._count.deliveries,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  }

  async createEndpoint(
    actor: ActorContext,
    input: { name: string; url: string; events: string[]; active?: boolean },
  ) {
    const name = String(input.name ?? '').trim().slice(0, 140);
    if (!name) throw DomainException.invalidArgument('Endpoint name is required.');
    const url = this.assertValidUrl(input.url);
    const events = this.normalizeEvents(input.events);
    const secret = `whsec_${randomBytes(24).toString('hex')}`;

    const created = await this.prisma.webhookEndpoint.create({
      data: {
        createdBy: actor.userId,
        name,
        url,
        secret,
        events: events as Prisma.InputJsonValue,
        active: input.active !== false,
      },
    });
    return {
      endpoint: {
        id: created.id,
        name: created.name,
        url: created.url,
        events,
        active: created.active,
      },
      signingSecret: secret,
      message: 'Webhook endpoint created. Copy the signing secret now — it will not be shown again.',
    };
  }

  async updateEndpoint(
    id: number,
    input: Partial<{ name: string; url: string; events: string[]; active: boolean }>,
  ) {
    const existing = await this.prisma.webhookEndpoint.findUnique({ where: { id } });
    if (!existing) throw DomainException.notFound('Webhook endpoint not found.');

    const updated = await this.prisma.webhookEndpoint.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name.trim().slice(0, 140) || existing.name } : {}),
        ...(input.url !== undefined ? { url: this.assertValidUrl(input.url) } : {}),
        ...(input.events !== undefined ? { events: this.normalizeEvents(input.events) as Prisma.InputJsonValue } : {}),
        ...(input.active !== undefined ? { active: Boolean(input.active) } : {}),
      },
    });
    return {
      endpoint: { id: updated.id, name: updated.name, url: updated.url, active: updated.active },
      message: 'Webhook endpoint updated.',
    };
  }

  async rotateSecret(id: number) {
    const existing = await this.prisma.webhookEndpoint.findUnique({ where: { id } });
    if (!existing) throw DomainException.notFound('Webhook endpoint not found.');
    const secret = `whsec_${randomBytes(24).toString('hex')}`;
    await this.prisma.webhookEndpoint.update({ where: { id }, data: { secret } });
    return { signingSecret: secret, message: 'Signing secret rotated. Copy and store it securely.' };
  }

  async deleteEndpoint(id: number) {
    await this.prisma.webhookEndpoint.delete({ where: { id } });
    return { success: true, message: 'Webhook endpoint deleted.' };
  }

  async listDeliveries(endpointId = 0, limit = 50) {
    const rows = await this.prisma.webhookDelivery.findMany({
      where: endpointId > 0 ? { webhookEndpointId: endpointId } : {},
      include: { endpoint: { select: { name: true, url: true } } },
      orderBy: { id: 'desc' },
      take: Math.max(1, Math.min(100, limit || 50)),
    });
    return {
      items: rows.map((r) => ({
        id: r.id,
        webhookEndpointId: r.webhookEndpointId,
        endpointName: r.endpoint.name,
        endpointUrl: r.endpoint.url,
        event: r.event,
        statusCode: r.statusCode,
        responseBody: r.responseBody,
        delivered: r.deliveredAt !== null,
        deliveredAt: r.deliveredAt?.toISOString() ?? null,
        failedAt: r.failedAt?.toISOString() ?? null,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  }

  async testEndpoint(id: number) {
    const endpoint = await this.prisma.webhookEndpoint.findUnique({ where: { id } });
    if (!endpoint) throw DomainException.notFound('Webhook endpoint not found.');
    const delivery = await this.deliver(endpoint, 'webhook.test', {
      ping: true,
      endpointId: endpoint.id,
      message: 'Lokshala LMS webhook connectivity test.',
    });
    return {
      delivery: {
        id: delivery.id,
        statusCode: delivery.statusCode,
        delivered: delivery.deliveredAt !== null,
        responseBody: delivery.responseBody,
      },
      message:
        delivery.deliveredAt !== null
          ? `Test webhook delivered (HTTP ${delivery.statusCode}).`
          : `Test webhook failed (${delivery.statusCode || 'network error'}).`,
    };
  }

  async retryDelivery(deliveryId: number) {
    const existing = await this.prisma.webhookDelivery.findUnique({
      where: { id: deliveryId },
      include: { endpoint: true },
    });
    if (!existing) throw DomainException.notFound('Delivery record not found.');
    const body = (existing.payload ?? {}) as { data?: Record<string, unknown> };
    const retried = await this.deliver(existing.endpoint, existing.event, body.data ?? {});
    return {
      deliveryId: retried.id,
      statusCode: retried.statusCode,
      delivered: retried.deliveredAt !== null,
      message:
        retried.deliveredAt !== null
          ? `Retry delivered (HTTP ${retried.statusCode}).`
          : `Retry failed (HTTP ${retried.statusCode || 0}).`,
    };
  }

  async dispatch(event: string, data: Record<string, unknown>): Promise<void> {
    const endpoints = await this.prisma.webhookEndpoint.findMany({ where: { active: true } });
    const matching = endpoints.filter((ep) => endpointMatchesEvent(ep.events, event));
    await Promise.all(matching.map((ep) => this.deliver(ep, event, data)));
  }

  async deliver(
    endpoint: { id: number; url: string; secret: string },
    event: string,
    data: Record<string, unknown>,
  ) {
    const payload = { event, timestamp: new Date().toISOString(), data };
    const delivery = await this.prisma.webhookDelivery.create({
      data: {
        webhookEndpointId: endpoint.id,
        event: event.slice(0, 80),
        payload: payload as Prisma.InputJsonValue,
      },
    });

    if (!isSafeWebhookUrl(endpoint.url, this.allowPrivateIps())) {
      return this.prisma.webhookDelivery.update({
        where: { id: delivery.id },
        data: { statusCode: 0, responseBody: 'Blocked unsafe webhook destination URL.', failedAt: new Date() },
      });
    }

    const json = JSON.stringify(payload);
    const signature = signWebhookPayload(json, endpoint.secret);
    const timeoutMs = Math.max(2000, Number(this.config.get('WEBHOOK_TIMEOUT_MS', '10000')) || 10_000);

    try {
      const res = await fetch(endpoint.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'Lokshala-Webhooks/1.0',
          'X-Lokshala-Event': event,
          'X-Lokshala-Delivery': String(delivery.id),
          'X-Lokshala-Signature': signature,
        },
        body: json,
        signal: AbortSignal.timeout(timeoutMs),
      });
      const text = (await res.text().catch(() => '')).slice(0, 2000);
      return this.prisma.webhookDelivery.update({
        where: { id: delivery.id },
        data: {
          statusCode: res.status,
          responseBody: text,
          deliveredAt: res.ok ? new Date() : null,
          failedAt: res.ok ? null : new Date(),
        },
      });
    } catch (err) {
      return this.prisma.webhookDelivery.update({
        where: { id: delivery.id },
        data: {
          statusCode: 0,
          responseBody: (err instanceof Error ? err.message : String(err)).slice(0, 2000),
          failedAt: new Date(),
        },
      });
    }
  }
}
