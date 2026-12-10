import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { COMMON_TOKENS, type ICachePort, type IEventBusPort } from '@lokshala/common';
import { EVENT_ROUTING_KEYS, type LmsEventMap } from '@lokshala/contracts';
import { EnrollmentService } from './services/enrollment.service';

@Injectable()
export class DomainEventsSubscriber implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DomainEventsSubscriber.name);

  constructor(
    @Inject(COMMON_TOKENS.EVENT_BUS_PORT) private readonly eventBus: IEventBusPort,
    @Inject(COMMON_TOKENS.CACHE_PORT) private readonly cache: ICachePort,
    private readonly enrollments: EnrollmentService,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.eventBus.subscribe(
      'learning.events',
      [
        EVENT_ROUTING_KEYS.ORDER_PAID,
        EVENT_ROUTING_KEYS.ORDER_REFUNDED,
        EVENT_ROUTING_KEYS.SUBSCRIPTION_UPDATED,
        EVENT_ROUTING_KEYS.COURSE_PUBLISHED,
      ],
      async (envelope) => {
        if (envelope.event === EVENT_ROUTING_KEYS.ORDER_PAID) {
          const payload = envelope.payload as LmsEventMap[typeof EVENT_ROUTING_KEYS.ORDER_PAID];
          await this.enrollments.provisionFromOrder(payload.userId, payload.courseIds);
          this.logger.log(`Provisioned enrollments for order #${payload.orderId} (user #${payload.userId}).`);
        } else if (envelope.event === EVENT_ROUTING_KEYS.ORDER_REFUNDED) {
          const payload = envelope.payload as LmsEventMap[typeof EVENT_ROUTING_KEYS.ORDER_REFUNDED];
          await this.enrollments.revokeFromRefund(payload.userId, payload.courseIds);
          this.logger.log(`Revoked enrollments for refunded order #${payload.orderId}.`);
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
