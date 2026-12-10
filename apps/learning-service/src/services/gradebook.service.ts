import { Inject, Injectable } from '@nestjs/common';
import { COMMON_TOKENS, DomainException, type ICachePort } from '@lokshala/common';
import type { ActorContext, CourseDetailDto, GradeBand, GradebookWeights } from '@lokshala/contracts';
import {
  DEFAULT_GRADEBOOK_WEIGHTS,
  DEFAULT_GRADING_SCALE,
  evaluateGradebookRow,
  orderedPublishedLessons,
} from '../domain/learning.helpers';
import { RemoteClientsService } from '../infrastructure/remote-clients.service';
import { PrismaService } from '../prisma.service';

const CONFIG_CACHE_KEY = 'gradebook:config:v1';

interface GradebookConfig {
  weights: GradebookWeights;
  scale: GradeBand[];
}

@Injectable()
export class GradebookService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly remote: RemoteClientsService,
    @Inject(COMMON_TOKENS.CACHE_PORT) private readonly cache: ICachePort,
  ) {}

  async getConfig(): Promise<GradebookConfig> {
    const cached = await this.cache.get<GradebookConfig>(CONFIG_CACHE_KEY);
    if (cached?.weights && Array.isArray(cached.scale) && cached.scale.length > 0) {
      return cached;
    }
    return { weights: DEFAULT_GRADEBOOK_WEIGHTS, scale: DEFAULT_GRADING_SCALE };
  }

  async updateConfig(input: Partial<GradebookConfig>): Promise<GradebookConfig> {
    const current = await this.getConfig();
    const weights: GradebookWeights = input.weights
      ? {
          lessons: Math.max(0, Math.min(100, Math.trunc(Number(input.weights.lessons) || 0))),
          quizzes: Math.max(0, Math.min(100, Math.trunc(Number(input.weights.quizzes) || 0))),
          assignments: Math.max(0, Math.min(100, Math.trunc(Number(input.weights.assignments) || 0))),
        }
      : current.weights;
    if (weights.lessons + weights.quizzes + weights.assignments <= 0) {
      throw DomainException.invalidArgument('At least one gradebook weight must be greater than 0.');
    }

    const scale: GradeBand[] =
      Array.isArray(input.scale) && input.scale.length > 0
        ? input.scale
            .map((b) => ({
              letter: String(b.letter ?? '').trim().slice(0, 6),
              min: Math.max(0, Math.min(100, Math.trunc(Number(b.min) || 0))),
              gpa: Math.max(0, Math.min(5, Number(b.gpa) || 0)),
              color: String(b.color ?? 'slate').slice(0, 20),
            }))
            .filter((b) => b.letter.length > 0)
            .sort((a, b) => b.min - a.min)
        : current.scale;

    const next = { weights, scale };
    await this.cache.set(CONFIG_CACHE_KEY, next);
    return next;
  }

  async getMyGradebook(actor: ActorContext) {
    const config = await this.getConfig();
    const enrollments = await this.prisma.enrollment.findMany({
      where: { userId: actor.userId, status: { in: ['active', 'completed'] } },
      include: {
        lessonProgress: { where: { completedAt: { not: null } }, select: { lessonId: true } },
        quizAttempts: { where: { submittedAt: { not: null }, gradingStatus: 'graded' }, select: { quizId: true, score: true } },
        assignmentSubmissions: { select: { assignmentId: true, grade: true } },
      },
      orderBy: { id: 'desc' },
    });

    const rows = await this.evaluateBatch(enrollments, config);
    const avgGpa =
      rows.length > 0
        ? Number((rows.reduce((sum, r) => sum + r.gpa, 0) / rows.length).toFixed(2))
        : 0;
    const avgScore =
      rows.length > 0
        ? Math.round(rows.reduce((sum, r) => sum + r.finalScore, 0) / rows.length)
        : 0;

    return { config, summary: { courseCount: rows.length, avgScore, avgGpa }, rows };
  }

  async getAdminGradebook(actor: ActorContext, query: { courseId: number; search: string }) {
    const config = await this.getConfig();
    const managedIds = await this.remote.getManagedCourseIds(actor);
    if (managedIds.length === 0) return { config, rows: [] };

    const courseFilter =
      query.courseId > 0
        ? managedIds.includes(query.courseId)
          ? query.courseId
          : -1
        : { in: managedIds };

    const enrollments = await this.prisma.enrollment.findMany({
      where: { courseId: courseFilter, status: { in: ['active', 'completed'] } },
      include: {
        lessonProgress: { where: { completedAt: { not: null } }, select: { lessonId: true } },
        quizAttempts: { where: { submittedAt: { not: null }, gradingStatus: 'graded' }, select: { quizId: true, score: true } },
        assignmentSubmissions: { select: { assignmentId: true, grade: true } },
      },
      orderBy: { id: 'desc' },
      take: 300,
    });

    const users = await this.remote.getUsersByIds(enrollments.map((e) => e.userId));
    const evaluated = await this.evaluateBatch(enrollments, config);
    const search = query.search?.trim().toLowerCase();

    const rows = evaluated
      .map((row) => {
        const u = users.get(row.userId);
        return {
          ...row,
          userName: u?.name ?? `User #${row.userId}`,
          userEmail: u?.email ?? '',
        };
      })
      .filter((row) => {
        if (!search) return true;
        return (
          row.userName.toLowerCase().includes(search) ||
          row.userEmail.toLowerCase().includes(search) ||
          row.courseTitle.toLowerCase().includes(search)
        );
      });

    return { config, rows };
  }

  private async evaluateBatch(
    enrollments: Array<{
      id: number;
      userId: number;
      courseId: number;
      completedAt: Date | null;
      certificateCode: string | null;
      lessonProgress: Array<{ lessonId: number }>;
      quizAttempts: Array<{ quizId: number; score: number | null }>;
      assignmentSubmissions: Array<{ assignmentId: number; grade: number | null }>;
    }>,
    config: GradebookConfig,
  ) {
    const courseIds = [...new Set(enrollments.map((e) => e.courseId))];
    const courseMap = new Map<number, CourseDetailDto>();
    await Promise.all(
      courseIds.map(async (cid) => {
        const detail = await this.remote.getCourseCurriculum(cid).catch(() => null);
        if (detail) courseMap.set(cid, detail);
      }),
    );

    const assignments = courseIds.length
      ? await this.prisma.assignment.findMany({
          where: { courseId: { in: courseIds } },
          select: { id: true, courseId: true },
        })
      : [];
    const assignmentIdsByCourse = new Map<number, number[]>();
    for (const a of assignments) {
      const list = assignmentIdsByCourse.get(a.courseId) ?? [];
      list.push(a.id);
      assignmentIdsByCourse.set(a.courseId, list);
    }

    return enrollments
      .map((e) => {
        const course = courseMap.get(e.courseId);
        if (!course) return null;
        const publishedLessonIds = new Set(orderedPublishedLessons(course).map((l) => l.id));
        const completedLessons = e.lessonProgress.filter((p) => publishedLessonIds.has(p.lessonId)).length;
        const publishedQuizIds = course.quizzes.filter((q) => q.status === 'published').map((q) => q.id);
        const evaluation = evaluateGradebookRow({
          totalLessons: publishedLessonIds.size,
          completedLessons,
          publishedQuizIds,
          gradedAttempts: e.quizAttempts,
          assignmentIds: assignmentIdsByCourse.get(course.id) ?? [],
          submissions: e.assignmentSubmissions,
          weights: config.weights,
          scale: config.scale,
        });
        return {
          enrollmentId: e.id,
          userId: e.userId,
          courseId: course.id,
          courseTitle: course.title,
          courseSlug: course.slug,
          completedAt: e.completedAt?.toISOString() ?? null,
          certificateCode: e.certificateCode,
          ...evaluation,
        };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null);
  }
}
