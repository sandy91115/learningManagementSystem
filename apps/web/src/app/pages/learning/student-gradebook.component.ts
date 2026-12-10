import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LearningApi } from '../../core/services/learning.api';

@Component({
  selector: 'app-student-gradebook',
  imports: [RouterLink],
  template: `
    <div class="mx-auto max-w-5xl space-y-6 px-4 py-10 sm:px-6">
      <div>
        <p class="eyebrow">Academic Record · learning-service</p>
        <h1 class="mt-1 text-3xl font-bold tracking-[-0.03em]">My Gradebook</h1>
      </div>

      @if (data(); as d) {
        <div class="grid gap-4 sm:grid-cols-3">
          <div class="panel">
            <p class="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">Courses Tracked</p>
            <p class="mt-2 text-3xl font-bold tabular-nums">{{ d.summary.courseCount }}</p>
          </div>
          <div class="panel">
            <p class="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">Average Score</p>
            <p class="mt-2 text-3xl font-bold tabular-nums">{{ d.summary.avgScore }}%</p>
          </div>
          <div class="panel">
            <p class="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">Cumulative GPA</p>
            <p class="mt-2 text-3xl font-bold tabular-nums">{{ d.summary.avgGpa }}</p>
          </div>
        </div>

        <p class="text-xs text-slate-500">
          Weights: Lessons {{ d.config.weights.lessons }}% · Quizzes {{ d.config.weights.quizzes }}% · Assignments {{ d.config.weights.assignments }}%
        </p>

        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr><th>Course</th><th>Lessons</th><th>Quizzes</th><th>Assignments</th><th>Final</th><th>Grade</th><th></th></tr>
            </thead>
            <tbody>
              @for (r of d.rows; track r.enrollmentId) {
                <tr>
                  <td class="font-semibold"><a [routerLink]="['/learn', r.courseSlug]" class="hover:text-violet-600">{{ r.courseTitle }}</a></td>
                  <td class="text-xs tabular-nums">{{ r.lessonPercent }}%</td>
                  <td class="text-xs tabular-nums">{{ r.quizPercent !== null ? r.quizPercent + '%' : '—' }}</td>
                  <td class="text-xs tabular-nums">{{ r.assignmentPercent !== null ? r.assignmentPercent + '%' : '—' }}</td>
                  <td class="font-bold tabular-nums">{{ r.finalScore }}%</td>
                  <td><span class="badge badge-violet">{{ r.letter }} ({{ r.gpa }})</span></td>
                  <td class="text-right">
                    @if (r.certificateCode) {
                      <a [routerLink]="['/certificates', r.certificateCode]" class="text-xs font-semibold text-violet-600 hover:underline">Certificate ↗</a>
                    }
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="7" class="py-8 text-center text-xs text-slate-500">Enroll in a course to track grades here.</td></tr>
              }
            </tbody>
          </table>
        </div>
      }
    </div>
  `,
})
export class StudentGradebookComponent implements OnInit {
  private readonly api = inject(LearningApi);
  readonly data = signal<any | null>(null);

  async ngOnInit(): Promise<void> {
    this.data.set(await this.api.getMyGradebook().catch(() => null));
  }
}
