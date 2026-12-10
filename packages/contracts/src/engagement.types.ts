import type { Observable } from 'rxjs';
import type { EmptyRequest, MessageResponse } from './auth.types';
import type { ActorContext, JsonPayload } from './course.types';
import type { HealthRequest, HealthResponse } from './health.types';

export interface PublicBrandingDto {
  name: string;
  tagline: string;
  supportEmail: string;
  darkModeDefault: string;
  registrationOpen: boolean;
  googleLoginEnabled: boolean;
  metaLoginEnabled: boolean;
  coursesPerPage: number;
}

export interface SecretStatusDto {
  key: string;
  set: boolean;
  source: 'db' | 'env' | 'none';
}

export interface IEngagementGrpcClient {
  health(req: HealthRequest): Observable<HealthResponse>;
  getPublicBranding(req: EmptyRequest): Observable<JsonPayload>;

  listNotifications(req: { actor: ActorContext; unreadOnly: boolean; limit: number }): Observable<JsonPayload>;
  getUnreadCount(req: { actor: ActorContext }): Observable<JsonPayload>;
  markNotificationRead(req: { actor: ActorContext; id: string }): Observable<MessageResponse>;
  markAllNotificationsRead(req: { actor: ActorContext }): Observable<MessageResponse>;
  deleteNotification(req: { actor: ActorContext; id: string }): Observable<MessageResponse>;

  listEmailTemplates(req: EmptyRequest): Observable<JsonPayload>;
  updateEmailTemplate(req: { actor: ActorContext; key: string; json: string }): Observable<JsonPayload>;
  resetEmailTemplate(req: { actor: ActorContext; key: string }): Observable<MessageResponse>;
  listReminderLogs(req: { limit: number }): Observable<JsonPayload>;
  runRemindersNow(req: { actor: ActorContext }): Observable<JsonPayload>;

  listWebhooks(req: EmptyRequest): Observable<JsonPayload>;
  createWebhook(req: { actor: ActorContext; json: string }): Observable<JsonPayload>;
  updateWebhook(req: { actor: ActorContext; id: number; json: string }): Observable<JsonPayload>;
  rotateWebhookSecret(req: { actor: ActorContext; id: number }): Observable<JsonPayload>;
  deleteWebhook(req: { actor: ActorContext; id: number }): Observable<MessageResponse>;
  testWebhook(req: { actor: ActorContext; id: number }): Observable<JsonPayload>;
  listWebhookDeliveries(req: { endpointId: number; limit: number }): Observable<JsonPayload>;
  retryWebhookDelivery(req: { actor: ActorContext; id: number }): Observable<JsonPayload>;

  getSettings(req: EmptyRequest): Observable<JsonPayload>;
  updateSettings(req: { actor: ActorContext; json: string }): Observable<JsonPayload>;
  getSetupStatus(req: EmptyRequest): Observable<JsonPayload>;
  updateSetup(req: { actor: ActorContext; json: string }): Observable<JsonPayload>;
  sendTestEmail(req: { actor: ActorContext; json: string }): Observable<MessageResponse>;

  getAnalyticsReport(req: {
    actor: ActorContext;
    range: string;
    from: string;
    to: string;
    courseId: number;
  }): Observable<JsonPayload>;
}
