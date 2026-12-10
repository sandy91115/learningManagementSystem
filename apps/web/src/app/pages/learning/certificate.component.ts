import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { extractApiError } from '../../core/guards/auth.guards';
import { LearningApi, type CertificateInfo } from '../../core/services/learning.api';

@Component({
  selector: 'app-certificate',
  imports: [DatePipe],
  template: `
    <div class="mx-auto max-w-4xl px-4 py-12 sm:px-6">
      @if (error()) {
        <div class="panel py-12 text-center text-sm text-rose-600">{{ error() }}</div>
      } @else if (cert(); as c) {
        <div class="rounded-3xl border-4 border-violet-600 bg-white p-10 text-center shadow-lg sm:p-16 dark:bg-slate-900">
          <div class="mx-auto h-1 w-32 rounded-full bg-violet-600"></div>
          <p class="eyebrow mt-6">Lokshala LMS · Verified Credential</p>
          <h1 class="mt-3 text-4xl font-bold tracking-[-0.03em] text-slate-950 dark:text-white">
            Certificate of Completion
          </h1>
          <p class="mt-6 text-sm text-slate-500">This proudly certifies that</p>
          <p class="mt-2 text-3xl font-bold text-violet-600 dark:text-violet-400">{{ c.studentName }}</p>
          <div class="mx-auto my-5 h-px max-w-md bg-slate-200 dark:bg-slate-700"></div>
          <p class="text-sm text-slate-500">has successfully completed</p>
          <h2 class="mt-2 text-2xl font-bold text-slate-900 dark:text-white">{{ c.courseTitle }}</h2>
          <p class="mt-4 text-xs uppercase tracking-[0.12em] text-slate-500">
            {{ c.level }} · {{ c.durationMinutes }} min · Completed {{ c.completedAt | date: 'longDate' }}
          </p>
          <p class="mt-8 font-mono text-[11px] text-slate-400">
            Certificate ID: {{ c.certificateCode }}
          </p>
        </div>

        <div class="mt-6 flex justify-center gap-3 print:hidden">
          <a [href]="api.certificatePdfUrl(c.certificateCode)" class="btn-primary">Download PDF Certificate</a>
          <button type="button" (click)="print()" class="btn-secondary">Print</button>
        </div>
      }
    </div>
  `,
})
export class CertificateComponent implements OnInit {
  readonly api = inject(LearningApi);
  private readonly route = inject(ActivatedRoute);
  readonly cert = signal<CertificateInfo | null>(null);
  readonly error = signal('');

  async ngOnInit(): Promise<void> {
    const code = this.route.snapshot.paramMap.get('code') ?? '';
    try {
      const res = await this.api.getCertificate(code);
      this.cert.set(res.certificate);
    } catch (err) {
      this.error.set(extractApiError(err, 'Certificate could not be verified.'));
    }
  }

  print(): void {
    window.print();
  }
}
