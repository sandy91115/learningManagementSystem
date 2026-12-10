import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { extractApiError } from '../../core/guards/auth.guards';
import { EngagementApi } from '../../core/services/engagement.api';

@Component({
  selector: 'app-notifications-page',
  imports: [RouterLink, DatePipe],
  template: `
    <section class="mx-auto max-w-4xl space-y-6 px-4 py-10 sm:px-6">
      <div class="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p class="eyebrow">Inbox</p>
          <h1 class="mt-1 text-3xl font-bold tracking-[-0.03em] text-slate-900 dark:text-white">
            Notifications
          </h1>
        </div>
        <div class="flex items-center gap-2">
          <button type="button" (click)="unreadOnly.set(!unreadOnly()); load()" class="btn-secondary !text-xs">
            {{ unreadOnly() ? 'Show all' : 'Unread only' }}
          </button>
          @if (api.unreadCount() > 0) {
            <button type="button" (click)="markAll()" class="btn-primary !text-xs">Mark all read</button>
          }
        </div>
      </div>

      @if (error()) {
        <p class="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">{{ error() }}</p>
      }

      @if (loading()) {
        <p class="text-sm text-slate-500">Loading notifications…</p>
      } @else {
        <div class="space-y-2.5">
          @for (n of items(); track n.id) {
            <article
              class="panel flex flex-wrap items-start justify-between gap-4"
              [class.border-violet-300]="!n.read"
              [class.dark:border-violet-700]="!n.read"
            >
              <div class="space-y-1">
                <div class="flex items-center gap-2">
                  @if (!n.read) { <span class="h-2 w-2 rounded-full bg-violet-600"></span> }
                  <h2 class="text-sm font-bold text-slate-900 dark:text-white">{{ n.title }}</h2>
                </div>
                <p class="text-xs leading-5 text-slate-600 dark:text-slate-300">{{ n.body }}</p>
                <p class="text-[11px] text-slate-400">{{ n.createdAt | date: 'medium' }}</p>
              </div>
              <div class="flex items-center gap-2">
                @if (n.url) {
                  @if (n.url.startsWith('/')) {
                    <a [routerLink]="n.url" (click)="!n.read && markOne(n.id)" class="btn-secondary !px-2.5 !py-1 !text-[11px]">Open →</a>
                  } @else {
                    <a [href]="n.url" target="_blank" rel="noopener" (click)="!n.read && markOne(n.id)" class="btn-secondary !px-2.5 !py-1 !text-[11px]">Open ↗</a>
                  }
                }
                @if (!n.read) {
                  <button type="button" (click)="markOne(n.id)" class="btn-secondary !px-2.5 !py-1 !text-[11px]">Read</button>
                }
                <button type="button" (click)="remove(n.id)" class="btn-danger">Delete</button>
              </div>
            </article>
          } @empty {
            <div class="panel py-12 text-center text-xs text-slate-500">
              {{ unreadOnly() ? 'You are all caught up — no unread notifications.' : 'No notifications yet.' }}
            </div>
          }
        </div>
      }
    </section>
  `,
})
export class NotificationsComponent implements OnInit {
  readonly api = inject(EngagementApi);
  readonly items = signal<any[]>([]);
  readonly unreadOnly = signal(false);
  readonly loading = signal(false);
  readonly error = signal('');

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    try {
      const res = await this.api.listNotifications(this.unreadOnly());
      this.items.set(res.items ?? []);
    } catch (err) {
      this.error.set(extractApiError(err, 'Unable to load notifications.'));
    } finally {
      this.loading.set(false);
    }
  }

  async markOne(id: string): Promise<void> {
    await this.api.markRead(id);
    await this.load();
  }

  async markAll(): Promise<void> {
    await this.api.markAllRead();
    await this.load();
  }

  async remove(id: string): Promise<void> {
    await this.api.deleteNotification(id);
    await this.load();
  }
}
