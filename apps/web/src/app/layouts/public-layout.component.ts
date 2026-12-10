import { Component, effect, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthStore } from '../core/services/auth.store';
import { CommerceApi } from '../core/services/commerce.api';
import { EngagementApi } from '../core/services/engagement.api';

@Component({
  selector: 'app-public-layout',
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  template: `
    <div class="flex min-h-screen flex-col">
      <header
        class="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md dark:border-slate-800 dark:bg-slate-950/90"
      >
        <div class="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <a routerLink="/" class="flex items-center gap-2.5">
            <span class="brand-mark">L</span>
            <div>
              <span class="block text-sm font-bold tracking-[-0.02em] text-slate-900 dark:text-white">
                Lokshala
              </span>
              <span class="block text-[10px] font-medium uppercase tracking-[0.12em] text-slate-500">
                LMS Cloud
              </span>
            </div>
          </a>

          <nav class="hidden items-center gap-6 text-[13.5px] font-medium text-slate-600 md:flex dark:text-slate-300">
            <a
              routerLink="/"
              routerLinkActive="text-violet-600 dark:text-violet-400"
              [routerLinkActiveOptions]="{ exact: true }"
              class="transition hover:text-violet-600"
            >
              Overview
            </a>
            <a routerLink="/catalog" routerLinkActive="text-violet-600" class="transition hover:text-violet-600">
              Courses
            </a>
            <a routerLink="/bundles" routerLinkActive="text-violet-600" class="transition hover:text-violet-600">
              Bundles
            </a>
            <a routerLink="/memberships" routerLinkActive="text-violet-600" class="transition hover:text-violet-600">
              Memberships
            </a>
            @if (auth.isAuthenticated()) {
              <a routerLink="/my-learning" routerLinkActive="text-violet-600" class="transition hover:text-violet-600">
                My Learning
              </a>
              <a routerLink="/gradebook" routerLinkActive="text-violet-600" class="transition hover:text-violet-600">
                Gradebook
              </a>
              <a routerLink="/calendar" routerLinkActive="text-violet-600" class="transition hover:text-violet-600">
                Calendar
              </a>
              <a routerLink="/cart" routerLinkActive="text-violet-600" class="transition hover:text-violet-600">
                Cart @if (commerce.cartCount() > 0) { ({{ commerce.cartCount() }}) }
              </a>
              <a routerLink="/orders" routerLinkActive="text-violet-600" class="transition hover:text-violet-600">
                Orders
              </a>
              <a routerLink="/profile" routerLinkActive="text-violet-600" class="transition hover:text-violet-600">
                Account
              </a>
            }
          </nav>

          <div class="flex items-center gap-2.5">
            <button
              type="button"
              (click)="auth.toggleDarkMode()"
              class="rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-semibold text-slate-600 transition hover:border-violet-300 hover:text-violet-700 dark:border-slate-700 dark:text-slate-300"
              [attr.aria-label]="auth.darkMode() ? 'Switch to light mode' : 'Switch to dark mode'"
            >
              {{ auth.darkMode() ? 'Light' : 'Dark' }}
            </button>

            @if (auth.isAuthenticated()) {
              <a
                routerLink="/notifications"
                class="relative rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-semibold text-slate-600 transition hover:border-violet-300 hover:text-violet-700 dark:border-slate-700 dark:text-slate-300"
                aria-label="Notifications"
              >
                🔔
                @if (engagement.unreadCount() > 0) {
                  <span class="ml-1 rounded-full bg-violet-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                    {{ engagement.unreadCount() }}
                  </span>
                }
              </a>
              @if (auth.canAccessStudio()) {
                <a routerLink="/admin" class="btn-secondary !px-3.5 !py-2 !text-xs">Admin Studio</a>
              }
              <button type="button" (click)="auth.logout()" class="btn-primary !px-3.5 !py-2 !text-xs">
                Sign out
              </button>
            } @else {
              <a routerLink="/login" class="btn-secondary !px-3.5 !py-2 !text-xs">Sign in</a>
              <a routerLink="/register" class="btn-primary !px-3.5 !py-2 !text-xs">Get started</a>
            }
          </div>
        </div>
      </header>

      <main class="flex-1">
        <router-outlet />
      </main>

      <footer class="border-t border-slate-200/80 bg-white py-6 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
        <div class="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 sm:px-6">
          <span>Lokshala LMS · Microservices Platform (Angular 21 LTS · NestJS 12 · Prisma · gRPC · RabbitMQ · Redis)</span>
          <a
            href="http://localhost:3000/api/docs"
            target="_blank"
            rel="noopener"
            class="font-semibold text-violet-600 hover:underline dark:text-violet-400"
          >
            Swagger API Docs ↗
          </a>
        </div>
      </footer>
    </div>
  `,
})
export class PublicLayoutComponent {
  readonly auth = inject(AuthStore);
  readonly commerce = inject(CommerceApi);
  readonly engagement = inject(EngagementApi);

  constructor() {
    effect(() => {
      if (this.auth.isAuthenticated()) {
        void this.engagement.refreshUnreadCount();
      } else {
        this.engagement.unreadCount.set(0);
      }
    });
  }
}
