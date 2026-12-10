import { Controller } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  GRPC_SERVICES,
  type ActorContext,
  type JsonPayload,
  type MessageResponse,
} from '@lokshala/contracts';
import { normalizeActor, parseJsonPayload, toJsonPayload } from './domain/engagement.helpers';
import { EmailTemplateService } from './services/email-template.service';
import { NotificationService } from './services/notification.service';
import { ReminderService } from './services/reminder.service';
import { ReportService } from './services/report.service';
import { SettingsService } from './services/settings.service';
import { WebhookService } from './services/webhook.service';

@Controller()
export class EngagementGrpcController {
  constructor(
    private readonly notifications: NotificationService,
    private readonly templates: EmailTemplateService,
    private readonly reminders: ReminderService,
    private readonly webhooks: WebhookService,
    private readonly settings: SettingsService,
    private readonly reports: ReportService,
  ) {}

  @GrpcMethod(GRPC_SERVICES.ENGAGEMENT, 'GetPublicBranding')
  async getPublicBranding(): Promise<JsonPayload> {
    return toJsonPayload(await this.settings.getPublicBranding());
  }

  // ---- Notifications ----

  @GrpcMethod(GRPC_SERVICES.ENGAGEMENT, 'ListNotifications')
  async listNotifications(req: { actor: ActorContext; unreadOnly: boolean; limit: number }): Promise<JsonPayload> {
    return toJsonPayload(
      await this.notifications.listMine(normalizeActor(req.actor), Boolean(req.unreadOnly), req.limit),
    );
  }

  @GrpcMethod(GRPC_SERVICES.ENGAGEMENT, 'GetUnreadCount')
  async getUnreadCount(req: { actor: ActorContext }): Promise<JsonPayload> {
    return toJsonPayload(await this.notifications.unreadCount(normalizeActor(req.actor)));
  }

  @GrpcMethod(GRPC_SERVICES.ENGAGEMENT, 'MarkNotificationRead')
  markNotificationRead(req: { actor: ActorContext; id: string }): Promise<MessageResponse> {
    return this.notifications.markRead(normalizeActor(req.actor), req.id || '');
  }

  @GrpcMethod(GRPC_SERVICES.ENGAGEMENT, 'MarkAllNotificationsRead')
  markAllNotificationsRead(req: { actor: ActorContext }): Promise<MessageResponse> {
    return this.notifications.markAllRead(normalizeActor(req.actor));
  }

  @GrpcMethod(GRPC_SERVICES.ENGAGEMENT, 'DeleteNotification')
  deleteNotification(req: { actor: ActorContext; id: string }): Promise<MessageResponse> {
    return this.notifications.deleteOne(normalizeActor(req.actor), req.id || '');
  }

  // ---- Email Templates & Reminders ----

  @GrpcMethod(GRPC_SERVICES.ENGAGEMENT, 'ListEmailTemplates')
  async listEmailTemplates(): Promise<JsonPayload> {
    return toJsonPayload(await this.templates.listAll());
  }

  @GrpcMethod(GRPC_SERVICES.ENGAGEMENT, 'UpdateEmailTemplate')
  async updateEmailTemplate(req: { actor: ActorContext; key: string; json: string }): Promise<JsonPayload> {
    normalizeActor(req.actor);
    return toJsonPayload(await this.templates.update(req.key || '', parseJsonPayload(req.json)));
  }

  @GrpcMethod(GRPC_SERVICES.ENGAGEMENT, 'ResetEmailTemplate')
  resetEmailTemplate(req: { actor: ActorContext; key: string }): Promise<MessageResponse> {
    normalizeActor(req.actor);
    return this.templates.reset(req.key || '');
  }

  @GrpcMethod(GRPC_SERVICES.ENGAGEMENT, 'ListReminderLogs')
  async listReminderLogs(req: { limit: number }): Promise<JsonPayload> {
    return toJsonPayload(await this.reminders.listLogs(req.limit));
  }

  @GrpcMethod(GRPC_SERVICES.ENGAGEMENT, 'RunRemindersNow')
  async runRemindersNow(req: { actor: ActorContext }): Promise<JsonPayload> {
    normalizeActor(req.actor);
    return toJsonPayload(await this.reminders.runHourlyDispatch());
  }

  // ---- Outbound Webhooks ----

  @GrpcMethod(GRPC_SERVICES.ENGAGEMENT, 'ListWebhooks')
  async listWebhooks(): Promise<JsonPayload> {
    return toJsonPayload(await this.webhooks.listEndpoints());
  }

  @GrpcMethod(GRPC_SERVICES.ENGAGEMENT, 'CreateWebhook')
  async createWebhook(req: { actor: ActorContext; json: string }): Promise<JsonPayload> {
    return toJsonPayload(
      await this.webhooks.createEndpoint(normalizeActor(req.actor), parseJsonPayload(req.json)),
    );
  }

  @GrpcMethod(GRPC_SERVICES.ENGAGEMENT, 'UpdateWebhook')
  async updateWebhook(req: { actor: ActorContext; id: number; json: string }): Promise<JsonPayload> {
    normalizeActor(req.actor);
    return toJsonPayload(await this.webhooks.updateEndpoint(req.id, parseJsonPayload(req.json)));
  }

  @GrpcMethod(GRPC_SERVICES.ENGAGEMENT, 'RotateWebhookSecret')
  async rotateWebhookSecret(req: { actor: ActorContext; id: number }): Promise<JsonPayload> {
    normalizeActor(req.actor);
    return toJsonPayload(await this.webhooks.rotateSecret(req.id));
  }

  @GrpcMethod(GRPC_SERVICES.ENGAGEMENT, 'DeleteWebhook')
  deleteWebhook(req: { actor: ActorContext; id: number }): Promise<MessageResponse> {
    normalizeActor(req.actor);
    return this.webhooks.deleteEndpoint(req.id);
  }

  @GrpcMethod(GRPC_SERVICES.ENGAGEMENT, 'TestWebhook')
  async testWebhook(req: { actor: ActorContext; id: number }): Promise<JsonPayload> {
    normalizeActor(req.actor);
    return toJsonPayload(await this.webhooks.testEndpoint(req.id));
  }

  @GrpcMethod(GRPC_SERVICES.ENGAGEMENT, 'ListWebhookDeliveries')
  async listWebhookDeliveries(req: { endpointId: number; limit: number }): Promise<JsonPayload> {
    return toJsonPayload(await this.webhooks.listDeliveries(req.endpointId, req.limit));
  }

  @GrpcMethod(GRPC_SERVICES.ENGAGEMENT, 'RetryWebhookDelivery')
  async retryWebhookDelivery(req: { actor: ActorContext; id: number }): Promise<JsonPayload> {
    normalizeActor(req.actor);
    return toJsonPayload(await this.webhooks.retryDelivery(req.id));
  }

  // ---- Platform Settings & Setup ----

  @GrpcMethod(GRPC_SERVICES.ENGAGEMENT, 'GetSettings')
  async getSettings(): Promise<JsonPayload> {
    return toJsonPayload(await this.settings.getSettings());
  }

  @GrpcMethod(GRPC_SERVICES.ENGAGEMENT, 'UpdateSettings')
  async updateSettings(req: { actor: ActorContext; json: string }): Promise<JsonPayload> {
    normalizeActor(req.actor);
    return toJsonPayload(await this.settings.updateSettings(parseJsonPayload(req.json)));
  }

  @GrpcMethod(GRPC_SERVICES.ENGAGEMENT, 'GetSetupStatus')
  async getSetupStatus(): Promise<JsonPayload> {
    return toJsonPayload(await this.settings.getSetupStatus());
  }

  @GrpcMethod(GRPC_SERVICES.ENGAGEMENT, 'UpdateSetup')
  async updateSetup(req: { actor: ActorContext; json: string }): Promise<JsonPayload> {
    normalizeActor(req.actor);
    return toJsonPayload(await this.settings.updateSetup(parseJsonPayload(req.json)));
  }

  @GrpcMethod(GRPC_SERVICES.ENGAGEMENT, 'SendTestEmail')
  sendTestEmail(req: { actor: ActorContext; json: string }): Promise<MessageResponse> {
    normalizeActor(req.actor);
    const body = parseJsonPayload<{ to?: string }>(req.json);
    return this.settings.sendTestEmail(body.to || '');
  }

  // ---- Statistics & Analytics ----

  @GrpcMethod(GRPC_SERVICES.ENGAGEMENT, 'GetAnalyticsReport')
  async getAnalyticsReport(req: {
    actor: ActorContext;
    range: string;
    from: string;
    to: string;
    courseId: number;
  }): Promise<JsonPayload> {
    return toJsonPayload(await this.reports.getAnalytics(normalizeActor(req.actor), req));
  }
}
