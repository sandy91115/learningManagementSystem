import type { DomainEventEnvelope, EventRoutingKey, LmsEventMap } from '@lokshala/contracts';
import type { DomainEventHandler, IEventBusPort } from '../ports/event-bus.port';

export class NoopEventBusAdapter implements IEventBusPort {
  public readonly published: Array<{ routingKey: EventRoutingKey; payload: unknown }> = [];

  async publish<K extends EventRoutingKey>(
    routingKey: K,
    payload: LmsEventMap[K],
  ): Promise<void> {
    this.published.push({ routingKey, payload });
  }

  async subscribe<K extends EventRoutingKey>(
    _queueName: string,
    _routingKeys: K[],
    _handler: DomainEventHandler<K>,
  ): Promise<void> {
    // No-op test stub.
  }

  isConnected(): boolean {
    return true;
  }

  async close(): Promise<void> {
    this.published.length = 0;
  }

  lastOf<K extends EventRoutingKey>(routingKey: K): LmsEventMap[K] | undefined {
    const match = [...this.published].reverse().find((item) => item.routingKey === routingKey);
    return match?.payload as LmsEventMap[K] | undefined;
  }

  clear(): void {
    this.published.length = 0;
  }
}

export type RecordedDomainEvent<K extends EventRoutingKey> = DomainEventEnvelope<K>;
