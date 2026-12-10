import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { SystemHealthResponse } from '../../core/models/auth.models';
import { AuthStore } from '../../core/services/auth.store';
import { HealthApi } from '../../core/services/health.api';

interface ServiceCard {
  name: string;
  port: string;
  db: string;
  phase: string;
  scope: string;
}

@Component({
  selector: 'app-home',
  imports: [RouterLink],
  template: `
    <section class="border-b border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900/60">
      <div class="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-22">
        <div class="max-w-3xl">
          <p class="eyebrow">Lokshala Microservices Architecture</p>
          <h1 class="mt-3 text-4xl font-bold tracking-[-0.035em] text-slate-950 sm:text-5xl dark:text-white">
            A little progress. A world of possibilities.
          </h1>
          <p class="mt-4 text-base leading-7 text-slate-600 dark:text-slate-300">
            Independent NestJS microservices connected over gRPC and RabbitMQ, backed by isolated
            PostgreSQL 18 databases via Prisma ORM, Redis session caching & rate limiting, Google
            and Meta OAuth 2.0 (PKCE), and a modern Angular 21 interface.
          </p>
          <div class="mt-8 flex flex-wrap items-center gap-3">
            @if (auth.isAuthenticated()) {
              <a routerLink="/my-learning" class="btn-primary">Open My Learning</a>
              @if (auth.canAccessStudio()) {
                <a routerLink="/admin" class="btn-secondary">Launch Admin Studio</a>
              }
            } @else {
              <a routerLink="/register" class="btn-primary">Create Learner Account</a>
              <a routerLink="/login" class="btn-secondary">Sign in with Email, Google or Meta</a>
            }
          </div>
        </div>
      </div>
    </section>

    <section class="mx-auto max-w-6xl px-4 py-12 sm:px-6">
      <div class="panel">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p class="eyebrow">Live Edge Probe · gRPC Mesh</p>
            <h2 class="mt-1 text-lg font-bold tracking-[-0.02em] text-slate-900 dark:text-white">
              Microservices Runtime Status
            </h2>
          </div>
          <button type="button" (click)="loadHealth()" [disabled]="loading()" class="btn-secondary !py-2 !text-xs">
            {{ loading() ? 'Checking…' : 'Refresh Health' }}
          </button>
        </div>

        @if (error()) {
          <p class="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300">
            {{ error() }}
          </p>
        } @else if (health(); as h) {
          <div class="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div class="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
              <div class="flex items-center justify-between">
                <span class="font-semibold text-slate-900 dark:text-white">api-gateway</span>
                <span class="badge" [class]="statusClass(h.gateway.status)">{{ h.gateway.status }}</span>
              </div>
              <p class="mt-2 text-xs text-slate-500">HTTP :3000 · Redis: {{ h.gateway.redis }}</p>
            </div>
            @for (svc of h.services; track svc.service) {
              <div class="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                <div class="flex items-center justify-between">
                  <span class="font-semibold text-slate-900 dark:text-white">{{ svc.service }}</span>
                  <span class="badge" [class]="statusClass(svc.status)">{{ svc.status }}</span>
                </div>
                <p class="mt-2 text-xs text-slate-500">
                  DB: {{ svc.database }} · Redis: {{ svc.redis }} · RMQ: {{ svc.rabbitmq }}
                </p>
              </div>
            }
          </div>
        }
      </div>

      <div class="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        @for (card of domainCards; track card.name) {
          <div class="panel flex flex-col justify-between">
            <div>
              <div class="flex items-center justify-between gap-2">
                <span class="font-bold text-slate-900 dark:text-white">{{ card.name }}</span>
                <span class="badge" [class]="card.phase.includes('Live') ? 'badge-ok' : 'badge-muted'">
                  {{ card.phase }}
                </span>
              </div>
              <p class="mt-2 text-xs leading-5 text-slate-600 dark:text-slate-300">{{ card.scope }}</p>
            </div>
            <p class="mt-4 border-t border-slate-100 pt-3 text-[11px] font-medium text-slate-500 dark:border-slate-800">
              {{ card.port }} · DB: {{ card.db }}
            </p>
          </div>
        }
      </div>
    </section>
  `,
})
export class HomeComponent implements OnInit {
  readonly auth = inject(AuthStore);
  private readonly healthApi = inject(HealthApi);

  readonly health = signal<SystemHealthResponse | null>(null);
  readonly loading = signal(false);
  readonly error = signal('');

  readonly domainCards: ServiceCard[] = [
    {
      name: 'auth-service',
      port: 'gRPC :50051',
      db: 'lms_auth',
      phase: 'Phase 1 Live',
      scope: 'Email/password auth (scrypt), rotating refresh tokens, Google & Meta OAuth 2.0 (PKCE), active device sessions, 29-permission RBAC, and scoped REST API v1 tokens.',
    },
    {
      name: 'course-service',
      port: 'gRPC :50052',
      db: 'lms_course',
      phase: 'Phase 2 Live',
      scope: 'Catalog, LearnPress course settings, import/export/duplicate, sections, standalone lesson & quiz libraries, question bank, content bank, media, taxonomy, and AI Studio.',
    },
    {
      name: 'learning-service',
      port: 'gRPC :50053',
      db: 'lms_learning',
      phase: 'Phase 3 Live',
      scope: 'Enrollments, lesson progress & video telemetry, quiz attempts (auto + manual essay grading), assignments + files, gradebook CSV, certificates, live sessions, and discussions.',
    },
    {
      name: 'commerce-service',
      port: 'gRPC :50054',
      db: 'lms_commerce',
      phase: 'Phase 4 Live',
      scope: 'Cart, GST checkout, coupons, orders & PDF invoices, Razorpay payments/webhooks/refunds, course bundles, membership plans, and instructor earnings/payouts.',
    },
    {
      name: 'engagement-service',
      port: 'gRPC :50055',
      db: 'lms_engagement',
      phase: 'Phase 5 Live',
      scope: 'In-app notifications, customizable email templates, hourly reminder logs, outbound HMAC webhooks with DLQ retries, platform settings/setup, and analytics exports.',
    },
    {
      name: 'api-gateway',
      port: 'HTTP :3000',
      db: 'Stateless + Redis',
      phase: 'Phase 1 Live',
      scope: 'REST v1 edge, Swagger UI (/api/docs), JWT + stateful session guard, RBAC guard, API token scope guard, Redis rate limiting, security headers, and OAuth callbacks.',
    },
  ];

  ngOnInit(): void {
    void this.loadHealth();
  }

  async loadHealth(): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    try {
      this.health.set(await this.healthApi.check());
    } catch {
      this.health.set(null);
      this.error.set('API Gateway is offline (expected at http://localhost:3000/api/v1/health). Start Redis, RabbitMQ, PostgreSQL, and run `pnpm dev:all`.');
    } finally {
      this.loading.set(false);
    }
  }

  statusClass(status: string): string {
    if (status === 'ok') return 'badge-ok';
    if (status === 'degraded') return 'badge-warn';
    return 'badge-down';
  }
}
