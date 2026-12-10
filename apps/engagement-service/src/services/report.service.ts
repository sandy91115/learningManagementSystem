import { Injectable } from '@nestjs/common';
import type { ActorContext } from '@lokshala/contracts';
import { bucketEnrollmentTrend, resolveDateRange } from '../domain/engagement.helpers';
import { RemoteClientsService } from '../infrastructure/remote-clients.service';

@Injectable()
export class ReportService {
  constructor(private readonly remote: RemoteClientsService) {}

  async getAnalytics(
    actor: ActorContext,
    query: { range?: string; from?: string; to?: string; courseId?: number },
  ) {
    const { range, start, end } = resolveDateRange(query.range || '7d', query.from, query.to);
    const managedIds = await this.remote.getManagedCourseIds(actor);
    const requestedCourseId = Number(query.courseId || 0);
    const funnelCourseId =
      requestedCourseId > 0 && managedIds.includes(requestedCourseId)
        ? requestedCourseId
        : (managedIds[0] ?? 0);

    const [courseMap, learning, revenue, funnelCourse] = await Promise.all([
      this.remote.getCoursesByIds(managedIds),
      this.remote.getLearningAnalytics({
        courseIds: managedIds,
        startIso: start.toISOString(),
        endIso: end.toISOString(),
        funnelCourseId,
      }),
      actor.canManageAll ? this.remote.getRevenueAnalytics(start.toISOString(), end.toISOString()) : Promise.resolve(null),
      funnelCourseId > 0 ? this.remote.getCourseDetail(funnelCourseId) : Promise.resolve(null),
    ]);

    const perCourseMap = new Map(learning.perCourse.map((p) => [p.courseId, p]));
    const courses = managedIds
      .map((id) => {
        const c = courseMap.get(id);
        const stats = perCourseMap.get(id) ?? { total: 0, completed: 0 };
        return {
          id,
          title: c?.title ?? `Course #${id}`,
          slug: c?.slug ?? '',
          status: c?.status ?? 'draft',
          enrollments: stats.total,
          completed: stats.completed,
          completionRate: stats.total > 0 ? Math.round((stats.completed / stats.total) * 100) : 0,
        };
      })
      .sort((a, b) => b.enrollments - a.enrollments || a.id - b.id);

    const funnelTotal = funnelCourse ? (perCourseMap.get(funnelCourse.id)?.total ?? 0) : 0;
    const funnel = funnelCourse
      ? {
          courseId: funnelCourse.id,
          courseTitle: funnelCourse.title,
          totalEnrollments: funnelTotal,
          steps: funnelCourse.sections
            .slice()
            .sort((a, b) => a.position - b.position)
            .flatMap((sec) =>
              sec.lessons
                .filter((l) => l.status === 'published')
                .sort((a, b) => a.position - b.position)
                .map((lesson) => {
                  const completed = learning.lessonCompletions[String(lesson.id)] ?? 0;
                  return {
                    lessonId: lesson.id,
                    title: lesson.title,
                    sectionTitle: sec.title,
                    completed,
                    rate: funnelTotal > 0 ? Math.min(100, Math.round((completed / funnelTotal) * 100)) : 0,
                  };
                }),
            ),
        }
      : null;

    const trend = bucketEnrollmentTrend(learning.periodEnrollmentDates, start, end, 14);
    const completionRate =
      learning.totalEnrollments > 0
        ? Math.round((learning.completedEnrollments / learning.totalEnrollments) * 100)
        : 0;
    const quizPassRate =
      learning.quizSubmitted > 0 ? Math.round((learning.quizPassed / learning.quizSubmitted) * 100) : 0;

    return {
      range,
      from: start.toISOString().slice(0, 10),
      to: end.toISOString().slice(0, 10),
      kpis: {
        managedCourses: managedIds.length,
        totalEnrollments: learning.totalEnrollments,
        activeEnrollments: learning.activeEnrollments,
        completedEnrollments: learning.completedEnrollments,
        periodEnrollments: learning.periodEnrollmentDates.length,
        completionRate,
        quizSubmitted: learning.quizSubmitted,
        quizPassed: learning.quizPassed,
        quizPassRate,
      },
      revenue,
      trend,
      courses,
      funnel,
    };
  }
}
