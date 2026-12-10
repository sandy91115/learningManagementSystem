import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';

@Injectable({ providedIn: 'root' })
export class EngagementApi {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiBaseUrl;

  readonly unreadCount = signal(0);

  getBranding() {
    return firstValueFrom(this.http.get<{ branding: any }>(`${this.base}/branding`));
  }

  async refreshUnreadCount(): Promise<number> {
    try {
      const res = await firstValueFrom(this.http.get<{ unreadCount: number }>(`${this.base}/notifications/unread-count`));
      this.unreadCount.set(Number(res.unreadCount ?? 0));
      return this.unreadCount();
    } catch {
      return this.unreadCount();
    }
  }

  async listNotifications(unreadOnly = false) {
    const params = new HttpParams().set('unreadOnly', String(unreadOnly)).set('limit', '60');
    const res = await firstValueFrom(this.http.get<{ unreadCount: number; items: any[] }>(`${this.base}/notifications`, { params }));
    this.unreadCount.set(Number(res.unreadCount ?? 0));
    return res;
  }

  async markRead(id: string) {
    const res = await firstValueFrom(this.http.post<{ message: string }>(`${this.base}/notifications/${encodeURIComponent(id)}/read`, {}));
    this.unreadCount.set(Math.max(0, this.unreadCount() - 1));
    return res;
  }

  async markAllRead() {
    const res = await firstValueFrom(this.http.post<{ message: string }>(`${this.base}/notifications/read-all`, {}));
    this.unreadCount.set(0);
    return res;
  }

  deleteNotification(id: string) {
    return firstValueFrom(this.http.delete<{ message: string }>(`${this.base}/notifications/${encodeURIComponent(id)}`));
  }

  // ---- Admin Reports ----

  getReport(query: { range: string; from?: string; to?: string; courseId?: number }) {
    let params = new HttpParams().set('range', query.range);
    if (query.from) params = params.set('from', query.from);
    if (query.to) params = params.set('to', query.to);
    if (query.courseId) params = params.set('courseId', String(query.courseId));
    return firstValueFrom(this.http.get<any>(`${this.base}/admin/reports`, { params }));
  }

  exportReportCsv(query: { range: string; from?: string; to?: string }) {
    let params = new HttpParams().set('range', query.range);
    if (query.from) params = params.set('from', query.from);
    if (query.to) params = params.set('to', query.to);
    return firstValueFrom(this.http.get(`${this.base}/admin/reports/export`, { params, responseType: 'blob' }));
  }

  // ---- Email Templates & Reminders ----

  listEmailTemplates() {
    return firstValueFrom(this.http.get<{ items: any[] }>(`${this.base}/admin/email-templates`));
  }

  updateEmailTemplate(key: string, payload: { name: string; subject: string; body: string; enabled: boolean }) {
    return firstValueFrom(this.http.put<any>(`${this.base}/admin/email-templates/${encodeURIComponent(key)}`, payload));
  }

  resetEmailTemplate(key: string) {
    return firstValueFrom(this.http.delete<{ message: string }>(`${this.base}/admin/email-templates/${encodeURIComponent(key)}`));
  }

  listReminderLogs(limit = 50) {
    return firstValueFrom(this.http.get<{ items: any[] }>(`${this.base}/admin/reminders/logs`, { params: { limit } }));
  }

  runRemindersNow() {
    return firstValueFrom(this.http.post<any>(`${this.base}/admin/reminders/run`, {}));
  }

  // ---- Outbound Webhooks ----

  listWebhooks() {
    return firstValueFrom(this.http.get<{ availableEvents: string[]; items: any[] }>(`${this.base}/admin/webhooks`));
  }

  createWebhook(payload: { name: string; url: string; events: string[] }) {
    return firstValueFrom(this.http.post<any>(`${this.base}/admin/webhooks`, payload));
  }

  updateWebhook(id: number, payload: Record<string, unknown>) {
    return firstValueFrom(this.http.put<any>(`${this.base}/admin/webhooks/${id}`, payload));
  }

  rotateWebhookSecret(id: number) {
    return firstValueFrom(this.http.post<{ signingSecret: string; message: string }>(`${this.base}/admin/webhooks/${id}/rotate`, {}));
  }

  deleteWebhook(id: number) {
    return firstValueFrom(this.http.delete<{ message: string }>(`${this.base}/admin/webhooks/${id}`));
  }

  testWebhook(id: number) {
    return firstValueFrom(this.http.post<any>(`${this.base}/admin/webhooks/${id}/test`, {}));
  }

  listDeliveries(endpointId = 0) {
    const params = new HttpParams().set('endpointId', String(endpointId)).set('limit', '50');
    return firstValueFrom(this.http.get<{ items: any[] }>(`${this.base}/admin/webhooks/deliveries`, { params }));
  }

  retryDelivery(id: number) {
    return firstValueFrom(this.http.post<any>(`${this.base}/admin/webhooks/deliveries/${id}/retry`, {}));
  }

  // ---- Platform Settings & Setup ----

  getSettings() {
    return firstValueFrom(this.http.get<{ settings: any }>(`${this.base}/admin/settings`));
  }

  updateSettings(payload: Record<string, unknown>) {
    return firstValueFrom(this.http.put<{ settings: any; message: string }>(`${this.base}/admin/settings`, payload));
  }

  getSetup() {
    return firstValueFrom(this.http.get<any>(`${this.base}/admin/setup`));
  }

  updateSetup(payload: Record<string, unknown>) {
    return firstValueFrom(this.http.put<any>(`${this.base}/admin/setup`, payload));
  }

  sendTestEmail(to: string) {
    return firstValueFrom(this.http.post<{ message: string }>(`${this.base}/admin/setup/test-email`, { to }));
  }
}
