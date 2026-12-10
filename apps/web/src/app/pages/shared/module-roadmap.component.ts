import { Component, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';

@Component({
  selector: 'app-module-roadmap',
  template: `
    <div class="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <div class="panel">
        <span class="badge badge-violet">{{ phase }} · Schema & Service Scaffolded</span>
        <h1 class="mt-3 text-2xl font-bold tracking-[-0.025em] text-slate-900 dark:text-white">
          {{ title }}
        </h1>
        <p class="mt-2 text-sm text-slate-600 dark:text-slate-300">
          {{ summary }}
        </p>
        <div class="mt-5 grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-950/60">
          <div>
            <span class="block text-[10.5px] font-semibold uppercase tracking-[0.08em] text-slate-500">Microservice</span>
            <span class="mt-1 block font-semibold text-slate-900 dark:text-white">{{ service }}</span>
          </div>
          <div>
            <span class="block text-[10.5px] font-semibold uppercase tracking-[0.08em] text-slate-500">PostgreSQL DB</span>
            <span class="mt-1 block font-mono font-semibold text-slate-900 dark:text-white">{{ database }}</span>
          </div>
          <div>
            <span class="block text-[10.5px] font-semibold uppercase tracking-[0.08em] text-slate-500">Prisma Status</span>
            <span class="mt-1 block font-semibold text-emerald-600 dark:text-emerald-400">Schema Ready</span>
          </div>
        </div>
      </div>
    </div>
  `,
})
export class ModuleRoadmapComponent {
  private readonly data = inject(ActivatedRoute).snapshot.data;
  readonly title = String(this.data['title'] ?? 'Upcoming Module');
  readonly phase = String(this.data['phase'] ?? 'Next Phase');
  readonly service = String(this.data['service'] ?? 'course-service');
  readonly database = String(this.data['database'] ?? 'lms_course');
  readonly summary = String(
    this.data['summary'] ??
      'The dedicated NestJS microservice, gRPC contract, Dockerfile, and isolated Prisma schema are already provisioned in this workspace.',
  );
}
