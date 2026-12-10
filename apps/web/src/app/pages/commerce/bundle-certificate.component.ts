import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { extractApiError } from '../../core/guards/auth.guards';
import { CommerceApi } from '../../core/services/commerce.api';

@Component({
  selector: 'app-bundle-certificate',
  imports: [RouterLink, DatePipe],
  template: `
    <section class="mx-auto max-w-3xl space-y-6 px-4 py-12 sm:px-6">
      @if (error()) {
        <div class="panel py-10 text-center text-sm text-rose-600">{{ error() }}</div>
      } @else if (cert(); as c) {
        <div class="rounded-2xl border-4 border-violet-600 bg-white p-10 text-center shadow-sm dark:bg-slate-900">
          <p class="eyebrow text-violet-600">Lokshala LMS · Verified Bundle Credential</p>
          <h1 class="mt-3 text-3xl font-bold tracking-[-0.03em] text-slate-950 dark:text-white">
            Certificate of Specialization
          </h1>
          <p class="mt-5 text-sm text-slate-500">This proudly certifies that</p>
          <p class="mt-2 text-3xl font-bold text-violet-600 dark:text-violet-400">{{ c.studentName }}</p>
          <p class="mt-5 text-sm text-slate-500">has completed all {{ c.courseCount }} courses in the curated bundle</p>
          <p class="mt-2 text-xl font-bold text-slate-900 dark:text-white">{{ c.bundleTitle }}</p>
          <p class="mt-3 text-xs text-slate-500">Completed on {{ c.completedAt | date: 'longDate' }}</p>

          @if (c.courseTitles?.length) {
            <ul class="mx-auto mt-6 flex max-w-xl flex-wrap justify-center gap-1.5 text-[11px]">
              @for (t of c.courseTitles; track t) {
                <li class="rounded-full bg-slate-100 px-3 py-1 text-slate-700 dark:bg-slate-800 dark:text-slate-200">{{ t }}</li>
              }
            </ul>
          }

          <p class="mt-6 border-t border-slate-200 pt-4 font-mono text-[11px] text-slate-500 dark:border-slate-800">
            Certificate ID: {{ c.certificateCode }}
          </p>
          <div class="mt-5 flex justify-center gap-3">
            <a [href]="commerce.bundleCertificatePdfUrl(c.certificateCode)" target="_blank" rel="noopener" class="btn-primary !text-xs">
              Download PDF ↗
            </a>
            <a [routerLink]="['/bundles', c.bundleSlug]" class="btn-secondary !text-xs">View Bundle</a>
          </div>
        </div>
      }
    </section>
  `,
})
export class BundleCertificateComponent implements OnInit {
  readonly commerce = inject(CommerceApi);
  private readonly route = inject(ActivatedRoute);
  readonly cert = signal<any | null>(null);
  readonly error = signal('');

  async ngOnInit(): Promise<void> {
    const code = this.route.snapshot.paramMap.get('code') || '';
    try {
      const res = await this.commerce.getBundleCertificate(code);
      this.cert.set(res.certificate);
    } catch (err) {
      this.error.set(extractApiError(err, 'Bundle certificate not found.'));
    }
  }
}
