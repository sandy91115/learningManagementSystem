import type { DomainEventEnvelope, EventRoutingKey, LmsEventMap } from '@lokshala/contracts';

export type DomainEventHandler<K extends EventRoutingKey = EventRoutingKey> = (
  envelope: DomainEventEnvelope<K>,
) => Promise<void>;

export interface IEventBusPort {
  publish<K extends EventRoutingKey>(
    routingKey: K,
    payload: LmsEventMap[K],
    correlationId?: string,
  ): Promise<void>;
  subscribe<K extends EventRoutingKey>(
    queueName: string,
    routingKeys: K[],
    handler: DomainEventHandler<K>,
  ): Promise<void>;
  isConnected(): boolean;
  close(): Promise<void>;
}
