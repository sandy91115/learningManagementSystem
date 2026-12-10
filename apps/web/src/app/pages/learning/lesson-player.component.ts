import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { extractApiError } from '../../core/guards/auth.guards';
import { LearningApi } from '../../core/services/learning.api';

@Component({
  selector: 'app-lesson-player',
  imports: [RouterLink, FormsModule, DatePipe],
  template: `
    <div class="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      @if (error()) {
        <div class="panel space-y-3">
          <p class="text-sm font-semibold text-rose-600">{{ error() }}</p>
          <a routerLink="/my-learning" class="btn-secondary !text-xs">← Back to My Learning</a>
        </div>
      } @else if (data(); as d) {
        <div class="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <a routerLink="/my-learning" class="text-xs font-semibold text-violet-600 hover:underline">← My Learning</a>
            <h1 class="mt-0.5 text-2xl font-bold tracking-[-0.025em]">{{ d.course.title }}</h1>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            @if (d.enrollment?.certificateCode) {
              <a [routerLink]="['/certificates', d.enrollment.certificateCode]" class="btn-primary !py-2 !text-xs">
                View Certificate 🏆
              </a>
            } @else if (d.course.allowFinishButton && d.enrollment && !d.enrollment.completedAt && d.enrollment.progressPercent === 100) {
              <button type="button" (click)="finish(d.course.id)" class="btn-primary !py-2 !text-xs">
                Finish Course
              </button>
            }
          </div>
        </div>

        @if (notice()) {
          <p class="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800">{{ notice() }}</p>
        }

        <div class="grid gap-6 lg:grid-cols-12">
          <aside class="space-y-4 lg:col-span-4">
            <div class="panel !p-4 space-y-3">
              <div class="flex items-center justify-between text-xs font-semibold">
                <span>Course Progress</span>
                <span>{{ d.enrollment?.progressPercent ?? 0 }}%</span>
              </div>
              <div class="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <div class="h-full bg-violet-600 transition-all" [style.width.%]="d.enrollment?.progressPercent ?? 0"></div>
              </div>
            </div>

            <div class="max-h-[70vh] space-y-3 overflow-y-auto">
              @for (sec of d.sections; track sec.id) {
                <div class="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                  <div class="bg-slate-50 px-4 py-2.5 text-xs font-bold dark:bg-slate-950/60">{{ sec.title }}</div>
                  <ul class="divide-y divide-slate-100 dark:divide-slate-800">
                    @for (l of sec.lessons; track l.id) {
                      <li>
                        @if (l.locked) {
                          <div class="px-4 py-2.5 text-xs text-slate-400" [title]="l.lockReason">
                            🔒 {{ l.title }}
                            <span class="block text-[10.5px]">{{ l.lockReason }}</span>
                          </div>
                        } @else {
                          <a
                            [routerLink]="['/learn', d.course.slug, 'lessons', l.id]"
                            class="flex items-center justify-between gap-2 px-4 py-2.5 text-xs transition hover:bg-violet-50/60 dark:hover:bg-slate-800"
                            [class]="l.id === d.lesson.id ? 'bg-violet-50 font-bold text-violet-700 dark:bg-violet-950/40 dark:text-violet-300' : ''"
                          >
                            <span>{{ l.completed ? '✓' : '○' }} {{ l.title }}</span>
                            <span class="shrink-0 text-[11px] text-slate-400">{{ l.durationMinutes }}m</span>
                          </a>
                        }
                      </li>
                    }
                  </ul>
                </div>
              }
            </div>
          </aside>

          <div class="space-y-6 lg:col-span-8">
            <div class="panel space-y-5">
              <div class="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <span class="badge badge-violet">{{ d.lesson.durationMinutes }} min</span>
                  <h2 class="mt-2 text-2xl font-bold">{{ d.lesson.title }}</h2>
                </div>
                @if (d.enrollment) {
                  <button
                    type="button"
                    (click)="toggleComplete(d.course.id, d.lesson.id, !d.lesson.completed)"
                    [class]="d.lesson.completed ? 'btn-secondary !text-xs' : 'btn-primary !text-xs'"
                  >
                    {{ d.lesson.completed ? '✓ Completed (Undo)' : 'Mark Complete' }}
                  </button>
                }
              </div>

              @if (d.lesson.videoUrl) {
                @if (isDirectVideo(d.lesson.videoUrl)) {
                  <video
                    [src]="d.lesson.videoUrl"
                    controls
                    (timeupdate)="onVideoTick($event, d.course.id, d.lesson.id)"
                    class="w-full rounded-xl bg-black"
                  ></video>
                } @else {
                  <div class="rounded-xl border border-violet-200 bg-violet-50/70 p-4 text-xs dark:border-violet-900 dark:bg-violet-950/30">
                    Video lesson URL:
                    <a [href]="d.lesson.videoUrl" target="_blank" rel="noopener" class="font-semibold text-violet-700 underline dark:text-violet-300">
                      Open Video ↗
                    </a>
                  </div>
                }
              }

              <div class="whitespace-pre-line text-sm leading-7 text-slate-700 dark:text-slate-200">
                {{ d.lesson.content || 'No text notes in this lesson.' }}
              </div>

              @if (d.enrollment) {
                <div class="border-t border-slate-100 pt-4 dark:border-slate-800">
                  <label class="field-label">
                    Personal study notes (private to you)
                    <textarea [(ngModel)]="notes" rows="3" placeholder="Jot down key takeaways…"></textarea>
                  </label>
                  <button type="button" (click)="saveNotes(d.course.id, d.lesson.id)" class="btn-secondary mt-2 !py-1.5 !text-xs">
                    Save notes
                  </button>
                </div>
              }

              <div class="flex items-center justify-between border-t border-slate-100 pt-4 dark:border-slate-800">
                @if (d.prevLessonId) {
                  <a [routerLink]="['/learn', d.course.slug, 'lessons', d.prevLessonId]" class="btn-secondary !text-xs">← Previous</a>
                } @else { <span></span> }
                @if (d.nextLessonId) {
                  <a [routerLink]="['/learn', d.course.slug, 'lessons', d.nextLessonId]" class="btn-primary !text-xs">Next Lesson →</a>
                }
              </div>
            </div>

            <div class="flex flex-wrap gap-1.5 rounded-xl bg-slate-200/70 p-1 text-xs font-semibold dark:bg-slate-800">
              <button type="button" (click)="tab.set('quizzes')" class="rounded-lg px-3.5 py-1.5" [class]="tab() === 'quizzes' ? 'bg-white text-slate-900 dark:bg-slate-900 dark:text-white' : 'text-slate-600'">
                Quizzes ({{ d.quizzes.length }})
              </button>
              <button type="button" (click)="tab.set('assignments')" class="rounded-lg px-3.5 py-1.5" [class]="tab() === 'assignments' ? 'bg-white text-slate-900 dark:bg-slate-900 dark:text-white' : 'text-slate-600'">
                Assignments ({{ d.assignments.length }})
              </button>
              <button type="button" (click)="tab.set('qa'); loadCommunity(d.course.id, d.lesson.id)" class="rounded-lg px-3.5 py-1.5" [class]="tab() === 'qa' ? 'bg-white text-slate-900 dark:bg-slate-900 dark:text-white' : 'text-slate-600'">
                Lesson Q&amp;A
              </button>
              <button type="button" (click)="tab.set('live')" class="rounded-lg px-3.5 py-1.5" [class]="tab() === 'live' ? 'bg-white text-slate-900 dark:bg-slate-900 dark:text-white' : 'text-slate-600'">
                Live Classes ({{ d.liveSessions.length }})
              </button>
              <button type="button" (click)="tab.set('news')" class="rounded-lg px-3.5 py-1.5" [class]="tab() === 'news' ? 'bg-white text-slate-900 dark:bg-slate-900 dark:text-white' : 'text-slate-600'">
                Announcements ({{ d.announcements.length }})
              </button>
            </div>

            @if (tab() === 'quizzes') {
              <div class="space-y-3">
                @for (q of d.quizzes; track q.id) {
                  <div class="panel flex flex-wrap items-center justify-between gap-3 !p-4">
                    <div>
                      <p class="font-bold">{{ q.title }}</p>
                      <p class="text-xs text-slate-500">
                        {{ q.questionCount }} Qs · {{ q.durationMinutes }}m · Pass {{ q.passPercent }}%
                        @if (q.bestScore !== null) { · Best: <strong>{{ q.bestScore }}%</strong> }
                        @if (q.passed) { <span class="badge badge-ok ml-1">Passed</span> }
                      </p>
                    </div>
                    <div class="flex gap-2">
                      @if (q.latestAttemptId) {
                        <a [routerLink]="['/attempts', q.latestAttemptId]" class="btn-secondary !py-1.5 !text-xs">
                          {{ q.activeAttemptId ? 'Resume' : 'Last Attempt' }}
                        </a>
                      }
                      <button type="button" (click)="beginQuiz(d.course.id, q.id)" class="btn-primary !py-1.5 !text-xs">
                        {{ q.activeAttemptId ? 'Continue Quiz' : 'Start Quiz' }}
                      </button>
                    </div>
                  </div>
                } @empty { <p class="panel text-xs text-slate-500">No published quizzes yet.</p> }
              </div>
            }

            @if (tab() === 'assignments') {
              <div class="space-y-4">
                @for (a of d.assignments; track a.id) {
                  <div class="panel space-y-3">
                    <div class="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h3 class="font-bold">{{ a.title }}</h3>
                        <p class="text-xs text-slate-500">
                          Pass {{ a.passPercent }}% · Max attempts: {{ a.maxAttempts }}
                          @if (a.dueAt) { · Due {{ a.dueAt | date: 'medium' }} }
                        </p>
                      </div>
                      @if (a.submission) {
                        <span class="badge" [class]="a.submission.grade !== null ? (a.submission.grade >= a.passPercent ? 'badge-ok' : 'badge-down') : 'badge-warn'">
                          {{ a.submission.grade !== null ? 'Grade: ' + a.submission.grade + '%' : 'Submitted (Pending)' }}
                        </span>
                      }
                    </div>
                    <p class="whitespace-pre-line text-xs text-slate-600 dark:text-slate-300">{{ a.instructions }}</p>
                    @if (a.submission?.feedback) {
                      <div class="rounded-xl bg-violet-50 p-3 text-xs dark:bg-violet-950/40">
                        <strong>Instructor feedback:</strong> {{ a.submission.feedback }}
                      </div>
                    }
                    @if (a.submission?.files?.length) {
                      <div class="flex flex-wrap gap-2 text-xs">
                        @for (f of a.submission.files; track f.id) {
                          <span class="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 dark:border-slate-700">
                            <button type="button" (click)="downloadFile(f.url, f.originalName)" class="text-violet-600 hover:underline">{{ f.originalName }}</button>
                            @if (a.submission.grade === null) {
                              <button type="button" (click)="removeFile(f.id)" class="text-rose-600">×</button>
                            }
                          </span>
                        }
                      </div>
                    }
                    @if (!a.submission || a.submission.attemptCount < a.maxAttempts) {
                      <div class="grid gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                        <textarea [(ngModel)]="assignBody[a.id]" rows="3" placeholder="Write your response or solution notes…"></textarea>
                        @if (a.allowFileUpload) {
                          <input type="file" multiple (change)="onAssignFiles(a.id, $event)" class="!text-xs" />
                        }
                        <button type="button" (click)="submitAssign(d.course.id, a.id)" class="btn-primary w-fit !py-1.5 !text-xs">
                          {{ a.submission ? 'Resubmit assignment' : 'Submit assignment' }}
                        </button>
                      </div>
                    }
                  </div>
                } @empty { <p class="panel text-xs text-slate-500">No assignments for this course.</p> }
              </div>
            }

            @if (tab() === 'qa') {
              <div class="panel space-y-4">
                <form (ngSubmit)="postQuestion(d.course.id, d.lesson.id)" class="grid gap-2">
                  <textarea [(ngModel)]="newQuestion" name="newQuestion" rows="2" required placeholder="Ask a question about this lesson…"></textarea>
                  <button type="submit" class="btn-primary w-fit !py-1.5 !text-xs">Post question</button>
                </form>
                @for (thread of discussions(); track thread.id) {
                  <div class="space-y-2 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                    <div class="flex items-center justify-between">
                      <span class="font-bold">{{ thread.userName }} <span class="badge badge-muted ml-1">{{ thread.userRole }}</span></span>
                      @if (thread.resolved) { <span class="badge badge-ok">Resolved</span> }
                    </div>
                    <p class="text-slate-700 dark:text-slate-200">{{ thread.body }}</p>
                    @for (rep of thread.replies; track rep.id) {
                      <div class="ml-5 rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-950/60">
                        <span class="font-semibold">{{ rep.userName }}:</span> {{ rep.body }}
                      </div>
                    }
                    <div class="ml-5 flex gap-2">
                      <input type="text" [(ngModel)]="replyBody[thread.id]" placeholder="Write a reply…" class="!py-1 !text-xs" />
                      <button type="button" (click)="postReply(d.course.id, d.lesson.id, thread.id)" class="btn-secondary !py-1 !text-xs">Reply</button>
                    </div>
                  </div>
                } @empty { <p class="text-xs text-slate-500">No questions on this lesson yet.</p> }
              </div>
            }

            @if (tab() === 'live') {
              <div class="space-y-3">
                @for (s of d.liveSessions; track s.id) {
                  <div class="panel flex flex-wrap items-center justify-between gap-3 !p-4">
                    <div>
                      <span class="badge badge-violet uppercase">{{ s.provider }}</span>
                      <p class="mt-1 font-bold">{{ s.title }}</p>
                      <p class="text-xs text-slate-500">{{ s.startsAt | date: 'medium' }} · {{ s.durationMinutes }}m</p>
                    </div>
                    <div class="flex gap-2">
                      <a [href]="s.joinUrl" target="_blank" rel="noopener" class="btn-primary !py-1.5 !text-xs">Join Live ↗</a>
                      @if (s.replayUrl) {
                        <a [href]="s.replayUrl" target="_blank" rel="noopener" class="btn-secondary !py-1.5 !text-xs">Replay</a>
                      }
                    </div>
                  </div>
                } @empty { <p class="panel text-xs text-slate-500">No scheduled live sessions.</p> }
              </div>
            }

            @if (tab() === 'news') {
              <div class="space-y-3">
                @for (n of d.announcements; track n.id) {
                  <div class="panel !p-4">
                    <div class="flex items-center justify-between">
                      <h3 class="font-bold">{{ n.title }}</h3>
                      <span class="text-[11px] text-slate-400">{{ n.createdAt | date: 'mediumDate' }}</span>
                    </div>
                    <p class="mt-1 whitespace-pre-line text-xs text-slate-600 dark:text-slate-300">{{ n.body }}</p>
                  </div>
                } @empty { <p class="panel text-xs text-slate-500">No announcements yet.</p> }
              </div>
            }
          </div>
        </div>
      }
    </div>
  `,
})
export class LessonPlayerComponent implements OnInit {
  private readonly api = inject(LearningApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly data = signal<any | null>(null);
  readonly tab = signal<'quizzes' | 'assignments' | 'qa' | 'live' | 'news'>('quizzes');
  readonly discussions = signal<any[]>([]);
  readonly notice = signal('');
  readonly error = signal('');

  notes = '';
  newQuestion = '';
  replyBody: Record<number, string> = {};
  assignBody: Record<number, string> = {};
  assignFiles: Record<number, File[]> = {};
  private lastTickMs = 0;
  private slug = '';
  private lessonId = 0;

  ngOnInit(): void {
    this.route.paramMap.subscribe((params) => {
      this.slug = params.get('slug') ?? '';
      this.lessonId = Number(params.get('lessonId') ?? '0') || 0;
      void this.load();
    });
  }

  async load(): Promise<void> {
    this.error.set('');
    try {
      const res = await this.api.getPlayer(this.slug, this.lessonId || undefined);
      this.data.set(res);
      this.notes = res.lesson.notes ?? '';
      if (this.tab() === 'qa') {
        await this.loadCommunity(res.course.id, res.lesson.id);
      }
    } catch (err) {
      this.error.set(extractApiError(err, 'Unable to open lesson.'));
    }
  }

  isDirectVideo(url: string): boolean {
    return /\.(mp4|webm|ogg)(\?.*)?$/i.test(url);
  }

  onVideoTick(event: Event, courseId: number, lessonId: number): void {
    const now = Date.now();
    if (now - this.lastTickMs < 10_000) return;
    this.lastTickMs = now;
    const video = event.target as HTMLVideoElement;
    if (video.currentTime > 0) {
      void this.api.trackVideo(courseId, lessonId, Math.floor(video.currentTime), Math.floor(video.duration || 0));
    }
  }

  async toggleComplete(courseId: number, lessonId: number, completed: boolean): Promise<void> {
    await this.api.saveLessonProgress(courseId, lessonId, { completed, notes: this.notes });
    await this.load();
  }

  async saveNotes(courseId: number, lessonId: number): Promise<void> {
    await this.api.saveLessonProgress(courseId, lessonId, { notes: this.notes });
    this.notice.set('Study notes saved.');
  }

  async finish(courseId: number): Promise<void> {
    try {
      const res = await this.api.finishCourse(courseId);
      this.notice.set(res.message);
      await this.load();
    } catch (err) {
      this.error.set(extractApiError(err));
    }
  }

  async beginQuiz(courseId: number, quizId: number): Promise<void> {
    try {
      const res = await this.api.startQuiz(courseId, quizId);
      await this.router.navigate(['/attempts', res.attempt.id]);
    } catch (err) {
      this.notice.set(extractApiError(err));
    }
  }

  onAssignFiles(assignmentId: number, event: Event): void {
    const list = (event.target as HTMLInputElement).files;
    this.assignFiles[assignmentId] = list ? Array.from(list) : [];
  }

  async submitAssign(courseId: number, assignmentId: number): Promise<void> {
    try {
      const res = await this.api.submitAssignment(
        courseId,
        assignmentId,
        this.assignBody[assignmentId] ?? '',
        this.assignFiles[assignmentId] ?? [],
      );
      this.notice.set(res.message);
      this.assignBody[assignmentId] = '';
      this.assignFiles[assignmentId] = [];
      await this.load();
    } catch (err) {
      this.notice.set(extractApiError(err));
    }
  }

  async downloadFile(urlPath: string, filename: string): Promise<void> {
    const blob = await this.api.downloadAuthorizedBlob(urlPath);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  async removeFile(fileId: number): Promise<void> {
    await this.api.deleteSubmissionFile(fileId);
    await this.load();
  }

  async loadCommunity(courseId: number, lessonId: number): Promise<void> {
    const res = await this.api.getCommunity(courseId, lessonId).catch(() => ({ discussions: [] }));
    this.discussions.set(res.discussions);
  }

  async postQuestion(courseId: number, lessonId: number): Promise<void> {
    if (!this.newQuestion.trim()) return;
    await this.api.createDiscussion(courseId, { body: this.newQuestion.trim(), lessonId });
    this.newQuestion = '';
    await this.loadCommunity(courseId, lessonId);
  }

  async postReply(courseId: number, lessonId: number, parentId: number): Promise<void> {
    const text = (this.replyBody[parentId] ?? '').trim();
    if (!text) return;
    await this.api.createDiscussion(courseId, { body: text, parentId });
    this.replyBody[parentId] = '';
    await this.loadCommunity(courseId, lessonId);
  }
}
