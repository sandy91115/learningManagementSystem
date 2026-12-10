import { randomUUID } from 'node:crypto';
import amqp, { type Channel, type ConsumeMessage } from 'amqplib';
import {
  LMS_EVENTS_DLX,
  LMS_EVENTS_EXCHANGE,
  type DomainEventEnvelope,
  type EventRoutingKey,
  type LmsEventMap,
} from '@lokshala/contracts';
import type { DomainEventHandler, IEventBusPort } from '../ports/event-bus.port';

type AmqpConnection = Awaited<ReturnType<typeof amqp.connect>>;

export interface RabbitMqEventBusOptions {
  url: string;
  serviceName: string;
  exchange?: string;
  logger?: (message: string) => void;
}

export class RabbitMqEventBusAdapter implements IEventBusPort {
  private readonly url: string;
  private readonly serviceName: string;
  private readonly exchange: string;
  private readonly log: (message: string) => void;
  private connection: AmqpConnection | null = null;
  private channel: Channel | null = null;
  private connecting: Promise<Channel | null> | null = null;

  constructor(options: RabbitMqEventBusOptions) {
    this.url = options.url;
    this.serviceName = options.serviceName;
    this.exchange = options.exchange ?? LMS_EVENTS_EXCHANGE;
    this.log = options.logger ?? ((msg) => console.warn(`[RabbitMQ:${options.serviceName}] ${msg}`));
  }

  async connect(): Promise<Channel | null> {
    if (this.channel) return this.channel;
    if (this.connecting) return this.connecting;

    this.connecting = (async () => {
      try {
        const conn = await amqp.connect(this.url, { timeout: 3000 });
        conn.on('error', (err: Error) => {
          this.log(`Connection error: ${err.message}`);
          this.reset();
        });
        conn.on('close', () => {
          this.reset();
        });

        const ch = await conn.createChannel();
        await ch.assertExchange(LMS_EVENTS_DLX, 'topic', { durable: true });
        await ch.assertExchange(this.exchange, 'topic', { durable: true });

        this.connection = conn;
        this.channel = ch;
        return ch;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        this.log(`RabbitMQ unavailable (${message}); service will continue without async broker.`);
        this.reset();
        return null;
      } finally {
        this.connecting = null;
      }
    })();

    return this.connecting;
  }

  private reset(): void {
    this.channel = null;
    this.connection = null;
  }

  async publish<K extends EventRoutingKey>(
    routingKey: K,
    payload: LmsEventMap[K],
    correlationId?: string,
  ): Promise<void> {
    const channel = await this.connect();
    if (!channel) {
      this.log(`Skipped publishing "${routingKey}" because RabbitMQ is disconnected.`);
      return;
    }

    const envelope: DomainEventEnvelope<K> = {
      id: randomUUID(),
      event: routingKey,
      producer: this.serviceName,
      occurredAt: new Date().toISOString(),
      correlationId,
      payload,
    };

    channel.publish(this.exchange, routingKey, Buffer.from(JSON.stringify(envelope)), {
      persistent: true,
      contentType: 'application/json',
      messageId: envelope.id,
      correlationId,
      timestamp: Date.now(),
    });
  }

  async subscribe<K extends EventRoutingKey>(
    queueName: string,
    routingKeys: K[],
    handler: DomainEventHandler<K>,
  ): Promise<void> {
    const channel = await this.connect();
    if (!channel) {
      this.log(`Deferred subscription to "${queueName}" because RabbitMQ is disconnected.`);
      return;
    }

    const dlqName = `${queueName}.dlq`;
    await channel.assertQueue(dlqName, { durable: true });
    await channel.bindQueue(dlqName, LMS_EVENTS_DLX, queueName);

    await channel.assertQueue(queueName, {
      durable: true,
      deadLetterExchange: LMS_EVENTS_DLX,
      deadLetterRoutingKey: queueName,
    });

    for (const key of routingKeys) {
      await channel.bindQueue(queueName, this.exchange, key);
    }

    await channel.prefetch(10);
    await channel.consume(queueName, async (msg: ConsumeMessage | null) => {
      if (!msg) return;
      try {
        const parsed = JSON.parse(msg.content.toString('utf8')) as DomainEventEnvelope<K>;
        await handler(parsed);
        channel.ack(msg);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        this.log(`Handler error on "${queueName}": ${message}`);
        channel.nack(msg, false, false);
      }
    });
  }

  isConnected(): boolean {
    return this.channel !== null;
  }

  async close(): Promise<void> {
    try {
      await this.channel?.close();
      await this.connection?.close();
    } catch {
      // Ignore shutdown close errors.
    } finally {
      this.reset();
    }
  }
}
