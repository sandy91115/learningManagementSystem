import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { COMMON_TOKENS, DomainException, type IEventBusPort } from '@lokshala/common';
import {
  EVENT_ROUTING_KEYS,
  type ActorContext,
  type CertificateDto,
  type CourseDetailDto,
  type EnrollmentSummaryDto,
} from '@lokshala/contracts';
import type { Prisma } from '../../generated/prisma';
import {
  canManageCourse,
  checkLessonUnlock,
  evaluateCourseCompletion,
  orderedPublishedLessons,
  parseOptionalDate,
  type QuizAttemptSnapshot,
} from '../domain/learning.helpers';
import { RemoteClientsService } from '../infrastructure/remote-clients.service';
import { PrismaService } from '../prisma.service';

@Injectable()
export class EnrollmentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly remote: RemoteClientsService,
    @Inject(COMMON_TOKENS.EVENT_BUS_PORT) private readonly eventBus: IEventBusPort,
  ) {}

  async enrollFreeCourse(
    actor: ActorContext,
    courseId: number,
  ): Promise<{ enrollment: EnrollmentSummaryDto; message: string }> {
    const course = await this.remote.getCourseCurriculum(courseId);
    if (course.status !== 'published') {
      throw DomainException.notFound('Course is not published.');
    }
    if (course.effectivePrice > 0) {
      throw DomainException.failedPrecondition(
        'This is a paid course. Complete checkout (Phase 4) or request admin enrollment.',
      );
    }

    const existing = await this.prisma.enrollment.findUnique({
      where: { userId_courseId: { userId: actor.userId, courseId } },
    });
    if (existing && existing.status === 'active') {
      const summary = await this.buildEnrollmentSummary(existing, course);
      return { enrollment: summary, message: 'You are already enrolled in this course.' };
    }

    if (course.capacity && course.capacity > 0) {
      const activeCount = await this.prisma.enrollment.count({
        where: { courseId, status: 'active' },
      });
      if (activeCount >= course.capacity) {
        throw DomainException.failedPrecondition('This course has reached maximum seat capacity.');
      }
    }

    if (course.prerequisites.length > 0) {
      const prereqIds = course.prerequisites.map((p) => p.id);
      const completed = await this.prisma.enrollment.count({
        where: {
          userId: actor.userId,
          courseId: { in: prereqIds },
          status: 'active',
          completedAt: { not: null },
        },
      });
      if (completed < prereqIds.length) {
        const names = course.prerequisites.map((p) => p.title).join(', ');
        throw DomainException.failedPrecondition(`Complete prerequisite course(s) first: ${names}.`);
      }
    }

    const expiresAt = course.accessDays
      ? new Date(Date.now() + course.accessDays * 86_400_000)
      : null;

    const record = await this.upsertActiveEnrollment(actor.userId, courseId, expiresAt);
    return {
      enrollment: await this.buildEnrollmentSummary(record, course),
      message: `Enrolled in "${course.title}".`,
    };
  }

  async provisionFromOrder(
    userId: number,
    courseIds: number[],
    options?: { expiresAt?: string | null; repurchaseAction?: string | null; onlyMissing?: boolean },
  ): Promise<{ provisioned: number }> {
    const uniqueIds = [...new Set(courseIds.filter((id) => Number.isInteger(id) && id > 0))];
    if (uniqueIds.length === 0) return { provisioned: 0 };
    const courses = await this.remote.getCoursesByIds(uniqueIds);
    const explicitExpiry = options?.expiresAt ? new Date(options.expiresAt) : null;
    const validExplicitExpiry =
      explicitExpiry && !Number.isNaN(explicitExpiry.getTime()) ? explicitExpiry : null;
    let provisioned = 0;

    for (const courseId of uniqueIds) {
      const existing = await this.prisma.enrollment.findUnique({
        where: { userId_courseId: { userId, courseId } },
      });
      if (options?.onlyMissing && existing) continue;
      if (existing && existing.status === 'active' && !options?.repurchaseAction && !validExplicitExpiry) {
        continue;
      }

      let expiresAt: Date | null = validExplicitExpiry;
      if (!expiresAt && courses.has(courseId)) {
        const detail = await this.remote.getCourseCurriculum(courseId).catch(() => null);
        if (detail?.accessDays) {
          expiresAt = new Date(Date.now() + detail.accessDays * 86_400_000);
        }
      }

      if (existing && options?.repurchaseAction === 'reset') {
        await this.prisma.$transaction([
          this.prisma.lessonProgress.deleteMany({ where: { enrollmentId: existing.id } }),
          this.prisma.quizAttempt.deleteMany({ where: { enrollmentId: existing.id } }),
          this.prisma.assignmentSubmission.deleteMany({ where: { enrollmentId: existing.id } }),
          this.prisma.enrollment.update({
            where: { id: existing.id },
            data: { status: 'active', expiresAt, completedAt: null, retakesUsed: 0, finishedManually: false },
          }),
        ]);
        provisioned++;
        continue;
      }

      if (existing && options?.repurchaseAction === 'keep') {
        await this.prisma.enrollment.update({
          where: { id: existing.id },
          data: { status: 'active', expiresAt, completedAt: null, retakesUsed: 0, finishedManually: false },
        });
        provisioned++;
        continue;
      }

      await this.upsertActiveEnrollment(userId, courseId, expiresAt);
      provisioned++;
    }
    return { provisioned };
  }

  async getInternalUserCourseStates(userId: number, courseIds: number[]) {
    const where =
      courseIds.length > 0
        ? { userId, courseId: { in: courseIds } }
        : { userId };
    const rows = await this.prisma.enrollment.findMany({
      where,
      select: { courseId: true, status: true, completedAt: true, expiresAt: true },
    });
    return {
      enrollments: rows.map((r) => ({
        courseId: r.courseId,
        status: r.status,
        completedAt: r.completedAt?.toISOString() ?? null,
        expiresAt: r.expiresAt?.toISOString() ?? null,
      })),
      activeCourseIds: rows.filter((r) => r.status === 'active').map((r) => r.courseId),
      revokedCourseIds: rows.filter((r) => r.status === 'revoked').map((r) => r.courseId),
      completedCourseIds: rows
        .filter((r) => r.status === 'active' && r.completedAt !== null)
        .map((r) => r.courseId),
    };
  }

  async getInternalAnalytics(input: {
    courseIds: number[];
    startIso: string;
    endIso: string;
    funnelCourseId?: number;
  }) {
    const courseIds = [...new Set((input.courseIds ?? []).map(Number).filter((id) => id > 0))];
    if (courseIds.length === 0) {
      return {
        totalEnrollments: 0,
        activeEnrollments: 0,
        completedEnrollments: 0,
        periodEnrollmentDates: [],
        quizSubmitted: 0,
        quizPassed: 0,
        perCourse: [],
        lessonCompletions: {},
      };
    }

    const start = new Date(input.startIso);
    const end = new Date(input.endIso);
    const [totalEnrollments, activeEnrollments, completedEnrollments, periodRows, quizSubmitted, quizPassed, allCourseRows] =
      await Promise.all([
        this.prisma.enrollment.count({ where: { courseId: { in: courseIds } } }),
        this.prisma.enrollment.count({ where: { courseId: { in: courseIds }, status: 'active' } }),
        this.prisma.enrollment.count({ where: { courseId: { in: courseIds }, completedAt: { not: null } } }),
        this.prisma.enrollment.findMany({
          where: { courseId: { in: courseIds }, createdAt: { gte: start, lte: end } },
          select: { createdAt: true },
        }),
        this.prisma.quizAttempt.count({
          where: {
            submittedAt: { gte: start, lte: end },
            enrollment: { courseId: { in: courseIds } },
          },
        }),
        this.prisma.quizAttempt.count({
          where: {
            submittedAt: { gte: start, lte: end },
            passed: true,
            enrollment: { courseId: { in: courseIds } },
          },
        }),
        this.prisma.enrollment.findMany({
          where: { courseId: { in: courseIds } },
          select: { courseId: true, completedAt: true },
        }),
      ]);

    const perCourseMap = new Map<number, { total: number; completed: number }>();
    for (const row of allCourseRows) {
      const entry = perCourseMap.get(row.courseId) ?? { total: 0, completed: 0 };
      entry.total++;
      if (row.completedAt) entry.completed++;
      perCourseMap.set(row.courseId, entry);
    }

    const funnelId = input.funnelCourseId && courseIds.includes(input.funnelCourseId) ? input.funnelCourseId : 0;
    const lessonCompletions: Record<string, number> = {};
    if (funnelId > 0) {
      const grouped = await this.prisma.lessonProgress.groupBy({
        by: ['lessonId'],
        where: { completedAt: { not: null }, enrollment: { courseId: funnelId } },
        _count: { lessonId: true },
      });
      for (const g of grouped) {
        lessonCompletions[String(g.lessonId)] = g._count.lessonId;
      }
    }

    return {
      totalEnrollments,
      activeEnrollments,
      completedEnrollments,
      periodEnrollmentDates: periodRows.map((r) => r.createdAt.toISOString()),
      quizSubmitted,
      quizPassed,
      perCourse: [...perCourseMap.entries()].map(([courseId, stats]) => ({ courseId, ...stats })),
      lessonCompletions,
    };
  }

  async getInternalPendingReminders() {
    const now = new Date();
    const in24h = new Date(now.getTime() + 24 * 3_600_000);
    const in72h = new Date(now.getTime() + 72 * 3_600_000);

    const [sessions, assignments, expiring] = await Promise.all([
      this.prisma.liveSession.findMany({
        where: { startsAt: { gte: now, lte: in24h } },
        select: { id: true, courseId: true, title: true, startsAt: true, joinUrl: true },
      }),
      this.prisma.assignment.findMany({
        where: { dueAt: { gte: now, lte: in24h } },
        include: { submissions: { select: { enrollment: { select: { userId: true } } } } },
      }),
      this.prisma.enrollment.findMany({
        where: { status: 'active', completedAt: null, expiresAt: { gte: now, lte: in72h } },
        select: { id: true, userId: true, courseId: true, expiresAt: true },
      }),
    ]);

    const relevantCourseIds = [...new Set([...sessions.map((s) => s.courseId), ...assignments.map((a) => a.courseId)])];
    const activeEnrollments = relevantCourseIds.length
      ? await this.prisma.enrollment.findMany({
          where: { courseId: { in: relevantCourseIds }, status: 'active' },
          select: { userId: true, courseId: true },
        })
      : [];
    const usersByCourse = new Map<number, number[]>();
    for (const e of activeEnrollments) {
      const list = usersByCourse.get(e.courseId) ?? [];
      list.push(e.userId);
      usersByCourse.set(e.courseId, list);
    }

    return {
      liveSessions: sessions.map((s) => ({
        id: s.id,
        courseId: s.courseId,
        title: s.title,
        startsAt: s.startsAt.toISOString(),
        joinUrl: s.joinUrl,
        userIds: usersByCourse.get(s.courseId) ?? [],
      })),
      assignments: assignments.map((a) => {
        const submittedUsers = new Set(a.submissions.map((s) => s.enrollment.userId));
        return {
          id: a.id,
          courseId: a.courseId,
          title: a.title,
          dueAt: a.dueAt!.toISOString(),
          userIds: (usersByCourse.get(a.courseId) ?? []).filter((uid) => !submittedUsers.has(uid)),
        };
      }),
      expiringEnrollments: expiring.map((e) => ({
        id: e.id,
        userId: e.userId,
        courseId: e.courseId,
        expiresAt: e.expiresAt!.toISOString(),
      })),
    };
  }

  async revokeFromRefund(userId: number, courseIds: number[]): Promise<void> {
    if (courseIds.length === 0) return;
    await this.prisma.enrollment.updateMany({
      where: { userId, courseId: { in: courseIds }, status: 'active' },
      data: { status: 'revoked' },
    });
  }

  async getMyLearning(actor: ActorContext): Promise<{ enrollments: EnrollmentSummaryDto[] }> {
    const rows = await this.prisma.enrollment.findMany({
      where: { userId: actor.userId, status: { in: ['active', 'completed'] } },
      include: { lessonProgress: { select: { lessonId: true, completedAt: true } } },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
    });

    const summaries: EnrollmentSummaryDto[] = [];
    for (const row of rows) {
      const course = await this.remote.getCourseCurriculum(row.courseId).catch(() => null);
      if (!course || course.status !== 'published') continue;
      const lessons = orderedPublishedLessons(course);
      const completedSet = new Set(row.lessonProgress.filter((p) => p.completedAt).map((p) => p.lessonId));
      const completedCount = lessons.filter((l) => completedSet.has(l.id)).length;
      const nextLesson = lessons.find((l) => !completedSet.has(l.id)) ?? lessons[0] ?? null;

      summaries.push({
        id: row.id,
        userId: row.userId,
        courseId: row.courseId,
        courseTitle: course.title,
        courseSlug: course.slug,
        coverUrl: course.coverUrl,
        level: course.level,
        status: row.status,
        retakesUsed: row.retakesUsed,
        retakeLimit: course.retakeLimit,
        finishedManually: row.finishedManually,
        allowFinishButton: course.allowFinishButton,
        completedLessons: completedCount,
        totalLessons: lessons.length,
        progressPercent: lessons.length > 0 ? Math.round((completedCount / lessons.length) * 100) : 0,
        firstLessonId: lessons[0]?.id ?? null,
        nextLessonId: nextLesson?.id ?? null,
        expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
        completedAt: row.completedAt ? row.completedAt.toISOString() : null,
        certificateCode: row.certificateCode,
        createdAt: row.createdAt.toISOString(),
      });
    }

    return { enrollments: summaries };
  }

  async getEnrollmentStatus(actor: ActorContext, courseId: number) {
    const row = await this.prisma.enrollment.findUnique({
      where: { userId_courseId: { userId: actor.userId, courseId } },
      include: { lessonProgress: { select: { lessonId: true, completedAt: true } } },
    });
    if (!row || row.status !== 'active') {
      return { enrolled: false, enrollment: null };
    }
    const course = await this.remote.getCourseCurriculum(courseId);
    return { enrolled: true, enrollment: await this.buildEnrollmentSummary(row, course) };
  }

  async requireActiveEnrollment(userId: number, course: CourseDetailDto) {
    if (course.status !== 'published' || course.offlineCourse) {
      throw DomainException.notFound('Course is not available for online learning.');
    }
    const enrollment = await this.prisma.enrollment.findUnique({
      where: { userId_courseId: { userId, courseId: course.id } },
    });
    if (!enrollment || enrollment.status !== 'active') {
      throw DomainException.permissionDenied('Enroll in this course to continue.');
    }
    if (course.blockContentAfterExpiry && enrollment.expiresAt && enrollment.expiresAt.getTime() < Date.now()) {
      throw DomainException.permissionDenied('Your course access has expired.');
    }
    if (course.blockAfterCompletion && enrollment.completedAt) {
      throw DomainException.permissionDenied('This course is complete. Retake to reopen content.');
    }
    return enrollment;
  }

  async getCoursePlayer(actor: ActorContext, courseSlug: string, requestedLessonId: number) {
    const course = await this.remote.getCourseBySlug(courseSlug);
    const isManager = canManageCourse(actor, course);
    if (course.status !== 'published' && !isManager) {
      throw DomainException.notFound('Course not found.');
    }

    const enrollment = await this.prisma.enrollment.findUnique({
      where: { userId_courseId: { userId: actor.userId, courseId: course.id } },
      include: {
        lessonProgress: true,
        quizAttempts: { orderBy: { id: 'desc' } },
        assignmentSubmissions: { include: { files: true } },
      },
    });

    const publishedLessons = orderedPublishedLessons(course);
    if (publishedLessons.length === 0) {
      throw DomainException.notFound('This course does not have any published lessons yet.');
    }

    const progressMap = new Map((enrollment?.lessonProgress ?? []).map((p) => [p.lessonId, p]));
    const completedSet = new Set(
      (enrollment?.lessonProgress ?? []).filter((p) => p.completedAt).map((p) => p.lessonId),
    );

    const activeLesson =
      (requestedLessonId > 0
        ? publishedLessons.find((l) => l.id === requestedLessonId)
        : publishedLessons.find((l) => !completedSet.has(l.id)) ?? publishedLessons[0]) ?? null;

    if (!activeLesson) {
      throw DomainException.notFound('Lesson not found in this course.');
    }

    const access = isManager
      ? { allowed: true, reason: '', unlocksAt: null }
      : checkLessonUnlock({ course, lesson: activeLesson, enrollment, completedLessonIds: completedSet });

    if (!access.allowed) {
      throw DomainException.permissionDenied(access.reason);
    }

    const currentIdx = publishedLessons.findIndex((l) => l.id === activeLesson.id);
    const prevLessonId = currentIdx > 0 ? publishedLessons[currentIdx - 1].id : null;
    const nextLessonId =
      currentIdx >= 0 && currentIdx < publishedLessons.length - 1
        ? publishedLessons[currentIdx + 1].id
        : null;

    const [assignments, announcements, liveSessions] = await Promise.all([
      this.prisma.assignment.findMany({ where: { courseId: course.id }, orderBy: { id: 'asc' } }),
      this.prisma.announcement.findMany({ where: { courseId: course.id }, orderBy: { id: 'desc' }, take: 20 }),
      this.prisma.liveSession.findMany({ where: { courseId: course.id }, orderBy: { startsAt: 'asc' } }),
    ]);

    const submissionByAssignment = new Map(
      (enrollment?.assignmentSubmissions ?? []).map((s) => [
        s.assignmentId,
        {
          ...s,
          files: s.files.map((f) => ({ ...f, size: Number(f.size), url: `/api/v1/submission-files/${f.id}` })),
        },
      ]),
    );

    const publishedQuizzes = course.quizzes.filter((q) => q.status === 'published');
    const activeProgress = progressMap.get(activeLesson.id);

    return {
      course: {
        id: course.id,
        title: course.title,
        slug: course.slug,
        sequential: course.sequential,
        allowFinishButton: course.allowFinishButton,
        allowComments: course.allowComments,
        retakeLimit: course.retakeLimit,
        certificateEnabled: course.certificateEnabled,
        passingGrade: course.passingGrade,
        assessmentMethod: course.assessmentMethod,
      },
      enrollment: enrollment
        ? {
            id: enrollment.id,
            status: enrollment.status,
            retakesUsed: enrollment.retakesUsed,
            finishedManually: enrollment.finishedManually,
            expiresAt: enrollment.expiresAt?.toISOString() ?? null,
            completedAt: enrollment.completedAt?.toISOString() ?? null,
            certificateCode: enrollment.certificateCode,
            completedLessons: publishedLessons.filter((l) => completedSet.has(l.id)).length,
            totalLessons: publishedLessons.length,
            progressPercent: Math.round(
              (publishedLessons.filter((l) => completedSet.has(l.id)).length / publishedLessons.length) * 100,
            ),
          }
        : null,
      sections: course.sections.map((sec) => ({
        id: sec.id,
        title: sec.title,
        lessons: sec.lessons
          .filter((l) => l.status === 'published')
          .map((l) => {
            const st = isManager
              ? { allowed: true, reason: '', unlocksAt: null }
              : checkLessonUnlock({ course, lesson: l, enrollment, completedLessonIds: completedSet });
            return {
              id: l.id,
              title: l.title,
              durationMinutes: l.durationMinutes,
              isPreview: l.isPreview,
              completed: completedSet.has(l.id),
              locked: !st.allowed,
              lockReason: st.reason,
              unlocksAt: st.unlocksAt,
            };
          }),
      })),
      lesson: {
        ...activeLesson,
        completed: completedSet.has(activeLesson.id),
        completedAt: activeProgress?.completedAt?.toISOString() ?? null,
        notes: activeProgress?.notes ?? '',
        watchedSeconds: activeProgress?.watchedSeconds ?? 0,
        videoDurationSeconds: activeProgress?.videoDurationSeconds ?? 0,
      },
      prevLessonId,
      nextLessonId,
      quizzes: publishedQuizzes.map((q) => {
        const qAttempts = (enrollment?.quizAttempts ?? []).filter((a) => a.quizId === q.id);
        const activeAttempt = qAttempts.find((a) => !a.submittedAt) ?? null;
        const bestScore = qAttempts
          .filter((a) => a.submittedAt && a.gradingStatus === 'graded' && a.score !== null)
          .reduce<number | null>((max, a) => (max === null ? a.score! : Math.max(max, a.score!)), null);
        const passed = qAttempts.some((a) => a.passed);
        return {
          id: q.id,
          title: q.title,
          description: q.description,
          durationMinutes: q.durationMinutes,
          passPercent: q.passPercent,
          retakeLimit: q.retakeLimit,
          questionCount: q.questionCount,
          attemptsUsed: qAttempts.length,
          activeAttemptId: activeAttempt?.id ?? null,
          latestAttemptId: qAttempts[0]?.id ?? null,
          latestGradingStatus: qAttempts[0]?.gradingStatus ?? null,
          bestScore,
          passed,
        };
      }),
      assignments: assignments.map((a) => ({
        ...a,
        referenceSize: a.referenceSize ? Number(a.referenceSize) : null,
        referenceUrl: a.referencePath ? `/api/v1/courses/${course.id}/assignments/${a.id}/reference` : null,
        submission: submissionByAssignment.get(a.id) ?? null,
      })),
      announcements,
      liveSessions,
    };
  }

  async completeLesson(
    actor: ActorContext,
    courseId: number,
    lessonId: number,
    input: { completed?: boolean; notes?: string },
  ) {
    const course = await this.remote.getCourseCurriculum(courseId);
    const enrollment = await this.requireActiveEnrollment(actor.userId, course);
    const lessons = orderedPublishedLessons(course);
    const lesson = lessons.find((l) => l.id === lessonId);
    if (!lesson) throw DomainException.notFound('Lesson not found in this course.');

    const existingProgress = await this.prisma.lessonProgress.findMany({
      where: { enrollmentId: enrollment.id, completedAt: { not: null } },
      select: { lessonId: true },
    });
    const completedSet = new Set(existingProgress.map((p) => p.lessonId));
    const access = checkLessonUnlock({ course, lesson, enrollment, completedLessonIds: completedSet });
    if (!access.allowed) throw DomainException.permissionDenied(access.reason);

    const markComplete = input.completed !== false;
    const notes = input.notes !== undefined ? String(input.notes).slice(0, 20_000) : undefined;

    const progress = await this.prisma.lessonProgress.upsert({
      where: { enrollmentId_lessonId: { enrollmentId: enrollment.id, lessonId } },
      create: {
        enrollmentId: enrollment.id,
        lessonId,
        notes: notes ?? null,
        completedAt: markComplete ? new Date() : null,
      },
      update: {
        ...(notes !== undefined ? { notes } : {}),
        ...(input.completed !== undefined ? { completedAt: markComplete ? new Date() : null } : {}),
      },
    });

    const refreshed = await this.refreshCompletion(enrollment.id, course);
    return {
      progress: {
        lessonId: progress.lessonId,
        completed: Boolean(progress.completedAt),
        completedAt: progress.completedAt?.toISOString() ?? null,
        notes: progress.notes ?? '',
      },
      completedAt: refreshed.completedAt?.toISOString() ?? null,
      certificateCode: refreshed.certificateCode,
    };
  }

  async trackVideoProgress(
    actor: ActorContext,
    courseId: number,
    lessonId: number,
    input: { watchedSeconds?: number; videoDurationSeconds?: number },
  ) {
    const course = await this.remote.getCourseCurriculum(courseId);
    const enrollment = await this.requireActiveEnrollment(actor.userId, course);
    const watched = Math.max(0, Math.min(86_400, Math.trunc(Number(input.watchedSeconds ?? 0)) || 0));
    const duration = Math.max(0, Math.min(86_400, Math.trunc(Number(input.videoDurationSeconds ?? 0)) || 0));

    const existing = await this.prisma.lessonProgress.findUnique({
      where: { enrollmentId_lessonId: { enrollmentId: enrollment.id, lessonId } },
    });

    const nextWatched = Math.max(existing?.watchedSeconds ?? 0, watched);
    const nextDuration = duration > 0 ? duration : (existing?.videoDurationSeconds ?? 0);
    const autoComplete = nextDuration > 0 && nextWatched / nextDuration >= 0.9;

    const saved = await this.prisma.lessonProgress.upsert({
      where: { enrollmentId_lessonId: { enrollmentId: enrollment.id, lessonId } },
      create: {
        enrollmentId: enrollment.id,
        lessonId,
        watchedSeconds: nextWatched,
        videoDurationSeconds: nextDuration,
        lastWatchedAt: new Date(),
        completedAt: autoComplete ? new Date() : null,
      },
      update: {
        watchedSeconds: nextWatched,
        videoDurationSeconds: nextDuration,
        lastWatchedAt: new Date(),
        ...(autoComplete && !existing?.completedAt ? { completedAt: new Date() } : {}),
      },
    });

    if (autoComplete && !existing?.completedAt) {
      await this.refreshCompletion(enrollment.id, course);
    }

    return {
      watchedSeconds: saved.watchedSeconds,
      videoDurationSeconds: saved.videoDurationSeconds,
      completed: Boolean(saved.completedAt),
    };
  }

  async finishCourse(actor: ActorContext, courseId: number) {
    const course = await this.remote.getCourseCurriculum(courseId);
    if (!course.allowFinishButton) {
      throw DomainException.failedPrecondition('Manual course finishing is disabled for this course.');
    }
    const enrollment = await this.requireActiveEnrollment(actor.userId, course);
    await this.prisma.enrollment.update({
      where: { id: enrollment.id },
      data: { finishedManually: true },
    });
    const refreshed = await this.refreshCompletion(enrollment.id, course);
    if (!refreshed.completedAt) {
      await this.prisma.enrollment.update({
        where: { id: enrollment.id },
        data: { finishedManually: false },
      });
      throw DomainException.failedPrecondition('Complete every published lesson before finishing this course.');
    }
    return {
      success: true,
      completedAt: refreshed.completedAt.toISOString(),
      certificateCode: refreshed.certificateCode,
      message: 'Course marked as complete!',
    };
  }

  async retakeCourse(actor: ActorContext, courseId: number) {
    const course = await this.remote.getCourseCurriculum(courseId);
    const enrollment = await this.prisma.enrollment.findUnique({
      where: { userId_courseId: { userId: actor.userId, courseId } },
    });
    if (!enrollment || enrollment.status !== 'active') {
      throw DomainException.notFound('Active enrollment not found.');
    }
    if (course.retakeLimit <= 0 || enrollment.retakesUsed >= course.retakeLimit) {
      throw DomainException.failedPrecondition('No retakes remaining for this course.');
    }

    await this.prisma.$transaction([
      this.prisma.lessonProgress.updateMany({
        where: { enrollmentId: enrollment.id },
        data: { completedAt: null, watchedSeconds: 0 },
      }),
      this.prisma.enrollment.update({
        where: { id: enrollment.id },
        data: {
          completedAt: null,
          finishedManually: false,
          retakesUsed: { increment: 1 },
        },
      }),
    ]);

    return { success: true, message: 'Course progress reset for retake.' };
  }

  async refreshCompletion(enrollmentId: number, loadedCourse?: CourseDetailDto) {
    const enrollment = await this.prisma.enrollment.findUniqueOrThrow({
      where: { id: enrollmentId },
      include: { lessonProgress: true, quizAttempts: true, assignmentSubmissions: true },
    });
    const course = loadedCourse ?? (await this.remote.getCourseCurriculum(enrollment.courseId));
    const wasComplete = enrollment.completedAt !== null;

    const publishedLessonIds = orderedPublishedLessons(course).map((l) => l.id);
    const publishedQuizIds = course.quizzes.filter((q) => q.status === 'published').map((q) => q.id);
    const assignments = await this.prisma.assignment.findMany({
      where: { courseId: course.id },
      select: { id: true, passPercent: true },
    });

    const completedLessonIds = new Set(
      enrollment.lessonProgress.filter((p) => p.completedAt).map((p) => p.lessonId),
    );
    const submittedAttempts = enrollment.quizAttempts
      .filter((a) => a.submittedAt !== null)
      .map((a) => {
        const snap = a.questions as unknown as QuizAttemptSnapshot;
        const possiblePoints = Array.isArray(snap?.items)
          ? snap.items.reduce((sum, q) => sum + (Number(q.points) || 1), 0)
          : 0;
        return {
          quizId: a.quizId,
          score: a.score,
          passed: a.passed,
          submittedAt: a.submittedAt!,
          possiblePoints,
        };
      });

    const submissionsByAssignment = new Map(
      enrollment.assignmentSubmissions.map((s) => [s.assignmentId, { grade: s.grade }]),
    );

    const { assessmentPassed, complete } = evaluateCourseCompletion({
      assessmentMethod: course.assessmentMethod,
      passingGrade: course.passingGrade,
      allowFinishButton: course.allowFinishButton,
      finishedManually: enrollment.finishedManually,
      publishedLessonIds,
      completedLessonIds,
      publishedQuizIds,
      submittedAttempts,
      assignments,
      submissionsByAssignment,
    });

    const nextCompletedAt = complete ? (enrollment.completedAt ?? new Date()) : null;
    const nextCertCode =
      assessmentPassed && complete && course.certificateEnabled
        ? (enrollment.certificateCode ?? randomUUID())
        : enrollment.certificateCode;

    const updated = await this.prisma.enrollment.update({
      where: { id: enrollment.id },
      data: { completedAt: nextCompletedAt, certificateCode: nextCertCode },
    });

    if (complete && !wasComplete) {
      await this.eventBus.publish(EVENT_ROUTING_KEYS.COURSE_COMPLETED, {
        enrollmentId: updated.id,
        userId: updated.userId,
        courseId: updated.courseId,
        certificateCode: updated.certificateCode,
      });
    }

    return updated;
  }

  async getCertificateByCode(code: string): Promise<{ certificate: CertificateDto }> {
    const clean = code.trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clean)) {
      throw DomainException.notFound('Certificate not found.');
    }
    const enrollment = await this.prisma.enrollment.findUnique({
      where: { certificateCode: clean },
    });
    if (!enrollment || !enrollment.completedAt) {
      throw DomainException.notFound('Certificate not found.');
    }

    const [course, users] = await Promise.all([
      this.remote.getCourseCurriculum(enrollment.courseId),
      this.remote.getUsersByIds([enrollment.userId]),
    ]);
    const user = users.get(enrollment.userId);

    return {
      certificate: {
        certificateCode: clean,
        studentName: user?.name ?? `Learner #${enrollment.userId}`,
        studentEmail: user?.email ?? '',
        courseId: course.id,
        courseTitle: course.title,
        courseSlug: course.slug,
        level: course.level,
        durationMinutes: course.totalDurationMinutes,
        completedAt: enrollment.completedAt.toISOString(),
        issuedAt: enrollment.updatedAt.toISOString(),
        verifyPath: `/certificates/${clean}`,
      },
    };
  }

  // ---- Admin Enrollment Management ----

  async listAdminEnrollments(
    actor: ActorContext,
    query: { courseId: number; status: string; search: string; page: number; limit: number },
  ) {
    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 25));
    const managedIds = await this.remote.getManagedCourseIds(actor);
    if (managedIds.length === 0) return { items: [], total: 0, page, limit };

    const where: Prisma.EnrollmentWhereInput = {
      courseId:
        query.courseId > 0
          ? managedIds.includes(query.courseId)
            ? query.courseId
            : -1
          : { in: managedIds },
    };

    if (query.status === 'completed') {
      where.completedAt = { not: null };
    } else if (query.status && query.status !== 'all') {
      where.status = query.status;
    }

    const allRows = await this.prisma.enrollment.findMany({
      where,
      include: { lessonProgress: { where: { completedAt: { not: null } }, select: { lessonId: true } } },
      orderBy: { id: 'desc' },
    });

    const [users, courses] = await Promise.all([
      this.remote.getUsersByIds(allRows.map((r) => r.userId)),
      this.remote.getCoursesByIds(allRows.map((r) => r.courseId)),
    ]);

    const search = query.search?.trim().toLowerCase();
    const mapped = allRows
      .map((row) => {
        const u = users.get(row.userId);
        const c = courses.get(row.courseId);
        const totalLessons = c?.lessonCount ?? 0;
        const completedLessons = row.lessonProgress.length;
        return {
          id: row.id,
          userId: row.userId,
          userName: u?.name ?? `User #${row.userId}`,
          userEmail: u?.email ?? '',
          courseId: row.courseId,
          courseTitle: c?.title ?? `Course #${row.courseId}`,
          courseSlug: c?.slug ?? '',
          status: row.status,
          completedLessons,
          totalLessons,
          progressPercent: totalLessons > 0 ? Math.min(100, Math.round((completedLessons / totalLessons) * 100)) : 0,
          expiresAt: row.expiresAt?.toISOString() ?? null,
          completedAt: row.completedAt?.toISOString() ?? null,
          certificateCode: row.certificateCode,
          createdAt: row.createdAt.toISOString(),
        };
      })
      .filter((item) => {
        if (!search) return true;
        return (
          item.userName.toLowerCase().includes(search) ||
          item.userEmail.toLowerCase().includes(search) ||
          item.courseTitle.toLowerCase().includes(search)
        );
      });

    const start = (page - 1) * limit;
    return { items: mapped.slice(start, start + limit), total: mapped.length, page, limit };
  }

  async adminGrantEnrollment(
    actor: ActorContext,
    input: { courseId: number; userId?: number; email?: string; expiresAt?: string | null },
  ) {
    const course = await this.remote.assertCanManageCourse(actor, Number(input.courseId));
    let userId = input.userId ? Number(input.userId) : 0;
    if (!userId && input.email?.trim()) {
      const found = await this.remote.findUserByEmail(input.email);
      if (!found) throw DomainException.notFound(`No user found with email "${input.email}".`);
      userId = found.id;
    }
    if (!userId) throw DomainException.invalidArgument('Provide either userId or email.');

    const expiresAt = parseOptionalDate(input.expiresAt, 'expiresAt');
    const record = await this.upsertActiveEnrollment(userId, course.id, expiresAt);
    return { enrollment: await this.buildEnrollmentSummary(record, course), message: 'Enrollment granted.' };
  }

  async adminBulkEnroll(
    actor: ActorContext,
    input: { courseId: number; emails: string[]; expiresAt?: string | null },
  ) {
    const course = await this.remote.assertCanManageCourse(actor, Number(input.courseId));
    const expiresAt = parseOptionalDate(input.expiresAt, 'expiresAt');
    const uniqueEmails = [
      ...new Set(
        (input.emails ?? [])
          .map((e) => String(e).trim().toLowerCase())
          .filter((e) => e.includes('@')),
      ),
    ].slice(0, 500);

    if (uniqueEmails.length === 0) {
      throw DomainException.invalidArgument('Provide at least one valid email address.');
    }

    let enrolled = 0;
    let reactivated = 0;
    let alreadyActive = 0;
    const notFound: string[] = [];

    for (const email of uniqueEmails) {
      const user = await this.remote.findUserByEmail(email);
      if (!user) {
        notFound.push(email);
        continue;
      }
      const existing = await this.prisma.enrollment.findUnique({
        where: { userId_courseId: { userId: user.id, courseId: course.id } },
      });
      if (!existing) {
        await this.upsertActiveEnrollment(user.id, course.id, expiresAt);
        enrolled++;
      } else if (existing.status !== 'active') {
        await this.upsertActiveEnrollment(user.id, course.id, expiresAt);
        reactivated++;
      } else {
        alreadyActive++;
      }
    }

    return {
      enrolled,
      reactivated,
      alreadyActive,
      notFound,
      message: `Bulk enroll finished: ${enrolled} added, ${reactivated} reactivated, ${alreadyActive} already active, ${notFound.length} not found.`,
    };
  }

  async adminUpdateEnrollment(
    actor: ActorContext,
    enrollmentId: number,
    input: { status?: string; expiresAt?: string | null },
  ) {
    const existing = await this.prisma.enrollment.findUnique({ where: { id: enrollmentId } });
    if (!existing) throw DomainException.notFound('Enrollment not found.');
    await this.remote.assertCanManageCourse(actor, existing.courseId);

    const allowedStatuses = new Set(['active', 'suspended', 'revoked']);
    const nextStatus = input.status?.trim();
    if (nextStatus && !allowedStatuses.has(nextStatus)) {
      throw DomainException.invalidArgument('Status must be active, suspended, or revoked.');
    }
    const expiresAt =
      input.expiresAt !== undefined ? parseOptionalDate(input.expiresAt, 'expiresAt') : undefined;

    const updated = await this.prisma.enrollment.update({
      where: { id: enrollmentId },
      data: {
        ...(nextStatus ? { status: nextStatus } : {}),
        ...(expiresAt !== undefined ? { expiresAt } : {}),
      },
    });
    return { enrollment: updated, message: 'Enrollment updated.' };
  }

  private async upsertActiveEnrollment(userId: number, courseId: number, expiresAt: Date | null) {
    const existing = await this.prisma.enrollment.findUnique({
      where: { userId_courseId: { userId, courseId } },
    });
    const record = existing
      ? await this.prisma.enrollment.update({
          where: { id: existing.id },
          data: { status: 'active', ...(expiresAt ? { expiresAt } : {}) },
        })
      : await this.prisma.enrollment.create({
          data: { userId, courseId, status: 'active', expiresAt },
        });

    if (!existing) {
      await this.eventBus.publish(EVENT_ROUTING_KEYS.ENROLLMENT_CREATED, {
        enrollmentId: record.id,
        userId: record.userId,
        courseId: record.courseId,
      });
    }
    return record;
  }

  private async buildEnrollmentSummary(
    row: {
      id: number;
      userId: number;
      courseId: number;
      status: string;
      retakesUsed: number;
      finishedManually: boolean;
      expiresAt: Date | null;
      completedAt: Date | null;
      certificateCode: string | null;
      createdAt: Date;
    },
    course: CourseDetailDto,
  ): Promise<EnrollmentSummaryDto> {
    const lessons = orderedPublishedLessons(course);
    const done = await this.prisma.lessonProgress.findMany({
      where: { enrollmentId: row.id, completedAt: { not: null } },
      select: { lessonId: true },
    });
    const doneSet = new Set(done.map((d) => d.lessonId));
    const completedLessons = lessons.filter((l) => doneSet.has(l.id)).length;
    const next = lessons.find((l) => !doneSet.has(l.id)) ?? lessons[0] ?? null;

    return {
      id: row.id,
      userId: row.userId,
      courseId: row.courseId,
      courseTitle: course.title,
      courseSlug: course.slug,
      coverUrl: course.coverUrl,
      level: course.level,
      status: row.status,
      retakesUsed: row.retakesUsed,
      retakeLimit: course.retakeLimit,
      finishedManually: row.finishedManually,
      allowFinishButton: course.allowFinishButton,
      completedLessons,
      totalLessons: lessons.length,
      progressPercent: lessons.length > 0 ? Math.round((completedLessons / lessons.length) * 100) : 0,
      firstLessonId: lessons[0]?.id ?? null,
      nextLessonId: next?.id ?? null,
      expiresAt: row.expiresAt?.toISOString() ?? null,
      completedAt: row.completedAt?.toISOString() ?? null,
      certificateCode: row.certificateCode,
      createdAt: row.createdAt.toISOString(),
    };
  }
}
