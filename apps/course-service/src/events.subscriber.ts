import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { COMMON_TOKENS, type ICachePort, type IEventBusPort } from '@lokshala/common';
import { EVENT_ROUTING_KEYS } from '@lokshala/contracts';

@Injectable()
export class DomainEventsSubscriber implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DomainEventsSubscriber.name);

  constructor(
    @Inject(COMMON_TOKENS.EVENT_BUS_PORT) private readonly eventBus: IEventBusPort,
    @Inject(COMMON_TOKENS.CACHE_PORT) private readonly cache: ICachePort,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.eventBus.subscribe(
      'course.events',
      [EVENT_ROUTING_KEYS.ORDER_PAID],
      async (envelope) => {
        this.logger.log(`Received event ${envelope.event} (${envelope.id})`);
      },
    );
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.all([this.eventBus.close(), this.cache.close()]);
  }
}