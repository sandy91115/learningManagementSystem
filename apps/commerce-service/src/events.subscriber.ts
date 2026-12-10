import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { COMMON_TOKENS, type ICachePort, type IEventBusPort } from '@lokshala/common';
import { EVENT_ROUTING_KEYS, type LmsEventMap } from '@lokshala/contracts';
import { BundleService } from './services/bundle.service';

@Injectable()
export class DomainEventsSubscriber implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DomainEventsSubscriber.name);

  constructor(
    @Inject(COMMON_TOKENS.EVENT_BUS_PORT) private readonly eventBus: IEventBusPort,
    @Inject(COMMON_TOKENS.CACHE_PORT) private readonly cache: ICachePort,
    private readonly bundles: BundleService,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.eventBus.subscribe(
      'commerce.events',
      [EVENT_ROUTING_KEYS.COURSE_COMPLETED, EVENT_ROUTING_KEYS.COURSE_PUBLISHED],
      async (envelope) => {
        if (envelope.event === EVENT_ROUTING_KEYS.COURSE_COMPLETED) {
          const payload = envelope.payload as LmsEventMap[typeof EVENT_ROUTING_KEYS.COURSE_COMPLETED];
          await this.bundles.syncBundleCompletionForUser(payload.userId, payload.courseId);
          this.logger.log(
            `Evaluated bundle certificates for user #${payload.userId} after course #${payload.courseId} completion.`,
          );
        } else {
          this.logger.log(`Observed event ${envelope.event} (${envelope.id}).`);
        }
      },
    );
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.all([this.eventBus.close(), this.cache.close()]);
  }
}
