import { Injectable } from '@nestjs/common';
import { DomainException } from '@lokshala/common';
import type { ActorContext, CourseDetailDto, CourseExportV1 } from '@lokshala/contracts';
import type { Prisma } from '../../generated/prisma';
import {
  VALID_CONTENT_STATUSES,
  VALID_COURSE_LEVELS,
  normalizeOptionalHttpUrl,
  validateQuestionPayload,
} from '../domain/course.helpers';
import { courseDetailInclude, mapCourseDetail } from '../domain/mappers';
import { CatalogCacheService } from '../infrastructure/catalog-cache.service';
import { PrismaService } from '../prisma.service';
import { CourseService } from './course.service';

@Injectable()
export class CourseTransferService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly courseService: CourseService,
    private readonly catalogCache: CatalogCacheService,
  ) {}

  async exportCourse(actor: ActorContext, courseId: number): Promise<CourseExportV1> {
    await this.courseService.assertCanManageCourse(actor, courseId);
    const course = await this.prisma.course.findUniqueOrThrow({
      where: { id: courseId },
      include: {
        sections: {
          orderBy: [{ position: 'asc' }, { id: 'asc' }],
          include: { lessons: { orderBy: [{ position: 'asc' }, { id: 'asc' }] } },
        },
        quizzes: {
          orderBy: { id: 'asc' },
          include: { questions: { include: { question: true } } },
        },
      },
    });

    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      course: {
        title: course.title,
        slug: course.slug,
        summary: course.summary,
        description: course.description,
        level: course.level,
        language: course.language,
        price: course.price,
        certificate_enabled: course.certificateEnabled,
        sequential: course.sequential,
        access_days: course.accessDays,
        capacity: course.capacity,
      },
      sections: course.sections.map((section) => ({
        title: section.title,
        position: section.position,
        lessons: section.lessons.map((lesson) => ({
          title: lesson.title,
          content: lesson.content,
          video_url: lesson.videoUrl,
          duration_minutes: lesson.durationMinutes,
          position: lesson.position,
          drip_days: lesson.dripDays,
          is_preview: lesson.isPreview,
          status: lesson.status,
        })),
      })),
      quizzes: course.quizzes.map((quiz) => ({
        title: quiz.title,
        description: quiz.description,
        status: quiz.status,
        duration_minutes: quiz.durationMinutes,
        pass_percent: quiz.passPercent,
        max_attempts: quiz.maxAttempts,
        retake_limit: quiz.retakeLimit,
        shuffle: quiz.shuffle,
        instant_check: quiz.instantCheck,
        negative_marking: quiz.negativeMarking,
        minus_for_skip: quiz.minusForSkip,
        partial_marking: quiz.partialMarking,
        question_pool_count: quiz.questionPoolCount,
        questions_per_page: quiz.questionsPerPage,
        allow_review: quiz.allowReview,
        show_correct_answers: quiz.showCorrectAnswers,
        show_explanations: quiz.showExplanations,
        questions: quiz.questions.map(({ question }) => ({
          prompt: question.prompt,
          type: question.type,
          options: Array.isArray(question.options) ? question.options.map(String) : [],
          correct_answers: Array.isArray(question.correctAnswers)
            ? (question.correctAnswers as (string | number | boolean)[])
            : [],
          hint: question.hint,
          explanation: question.explanation,
          points: question.points,
        })),
      })),
    };
  }

  async duplicateCourse(actor: ActorContext, courseId: number): Promise<{ course: CourseDetailDto }> {
    await this.courseService.assertCanManageCourse(actor, courseId);
    const source = await this.prisma.course.findUniqueOrThrow({
      where: { id: courseId },
      include: {
        categories: { select: { categoryId: true } },
        tags: { select: { tagId: true } },
        sections: {
          orderBy: [{ position: 'asc' }, { id: 'asc' }],
          include: { lessons: { orderBy: [{ position: 'asc' }, { id: 'asc' }] } },
        },
        quizzes: {
          orderBy: { id: 'asc' },
          include: { questions: { select: { questionId: true } } },
        },
      },
    });

    const slug = await this.courseService.uniqueCourseSlug(`${source.slug}-copy`);
    const title = `${source.title} (Copy)`.slice(0, 180);

    const copy = await this.prisma.$transaction(async (tx) => {
      const created = await tx.course.create({
        data: {
          instructorId: actor.canManageAll ? source.instructorId : actor.userId,
          categoryId: source.categoryId,
          title,
          slug,
          summary: source.summary,
          description: source.description,
          level: source.level,
          language: source.language,
          status: 'draft',
          price: source.price,
          salePrice: source.salePrice,
          saleStartsAt: source.saleStartsAt,
          saleEndsAt: source.saleEndsAt,
          featured: false,
          certificateEnabled: source.certificateEnabled,
          sequential: source.sequential,
          accessDays: source.accessDays,
          capacity: source.capacity,
          durationValue: source.durationValue,
          durationUnit: source.durationUnit,
          blockContentAfterExpiry: source.blockContentAfterExpiry,
          blockAfterCompletion: source.blockAfterCompletion,
          allowRepurchase: source.allowRepurchase,
          repurchaseAction: source.repurchaseAction,
          retakeLimit: source.retakeLimit,
          allowFinishButton: source.allowFinishButton,
          requirements: source.requirements,
          targetAudience: source.targetAudience,
          keyFeatures: source.keyFeatures,
          faqs: source.faqs === null ? undefined : (source.faqs as Prisma.InputJsonValue),
          assessmentMethod: source.assessmentMethod,
          passingGrade: source.passingGrade,
          allowComments: source.allowComments,
          categories: {
            createMany: {
              data: source.categories.map((c) => ({ categoryId: c.categoryId })),
              skipDuplicates: true,
            },
          },
          tags: {
            createMany: {
              data: source.tags.map((t) => ({ tagId: t.tagId })),
              skipDuplicates: true,
            },
          },
        },
      });

      for (const section of source.sections) {
        const newSection = await tx.section.create({
          data: { courseId: created.id, title: section.title, position: section.position },
        });
        if (section.lessons.length > 0) {
          await tx.lesson.createMany({
            data: section.lessons.map((l) => ({
              sectionId: newSection.id,
              authorId: actor.userId,
              title: l.title,
              content: l.content,
              videoUrl: l.videoUrl,
              durationMinutes: l.durationMinutes,
              position: l.position,
              dripDays: l.dripDays,
              isPreview: l.isPreview,
              status: l.status,
            })),
          });
        }
      }

      for (const quiz of source.quizzes) {
        await tx.quiz.create({
          data: {
            courseId: created.id,
            authorId: actor.userId,
            title: quiz.title,
            description: quiz.description,
            status: quiz.status,
            durationMinutes: quiz.durationMinutes,
            passPercent: quiz.passPercent,
            maxAttempts: quiz.maxAttempts,
            retakeLimit: quiz.retakeLimit,
            shuffle: quiz.shuffle,
            instantCheck: quiz.instantCheck,
            negativeMarking: quiz.negativeMarking,
            minusForSkip: quiz.minusForSkip,
            partialMarking: quiz.partialMarking,
            questionPoolCount: quiz.questionPoolCount,
            questionsPerPage: quiz.questionsPerPage,
            allowReview: quiz.allowReview,
            showCorrectAnswers: quiz.showCorrectAnswers,
            showExplanations: quiz.showExplanations,
            questions: {
              createMany: {
                data: quiz.questions.map((q) => ({ questionId: q.questionId })),
                skipDuplicates: true,
              },
            },
          },
        });
      }

      return tx.course.findUniqueOrThrow({
        where: { id: created.id },
        include: courseDetailInclude,
      });
    });

    await this.catalogCache.invalidate();
    return { course: mapCourseDetail(copy, false) };
  }

  async importCourse(actor: ActorContext, payload: Partial<CourseExportV1>): Promise<{ course: CourseDetailDto }> {
    const rawCourse = payload?.course;
    const title = String(rawCourse?.title ?? '').trim().slice(0, 180);
    const summary = String(rawCourse?.summary ?? '').trim().slice(0, 1000);
    if (!title || !summary) {
      throw DomainException.invalidArgument('Import JSON must include course.title and course.summary.');
    }

    const level = VALID_COURSE_LEVELS.has(String(rawCourse?.level ?? 'beginner'))
      ? String(rawCourse?.level ?? 'beginner')
      : 'beginner';
    const slug = await this.courseService.uniqueCourseSlug(rawCourse?.slug || title);
    const sections = Array.isArray(payload.sections) ? payload.sections.slice(0, 100) : [];
    const quizzes = Array.isArray(payload.quizzes) ? payload.quizzes.slice(0, 50) : [];

    const imported = await this.prisma.$transaction(async (tx) => {
      const course = await tx.course.create({
        data: {
          instructorId: actor.userId,
          title,
          slug,
          summary,
          description: rawCourse?.description ? String(rawCourse.description).slice(0, 100_000) : null,
          level,
          language: String(rawCourse?.language ?? 'English').slice(0, 80) || 'English',
          status: 'draft',
          price: Math.max(0, Math.trunc(Number(rawCourse?.price ?? 0)) || 0),
          certificateEnabled: rawCourse?.certificate_enabled !== false,
          sequential: Boolean(rawCourse?.sequential),
          accessDays: rawCourse?.access_days ? Math.max(1, Math.min(3650, Math.trunc(rawCourse.access_days))) : null,
          capacity: rawCourse?.capacity ? Math.max(1, Math.min(100_000, Math.trunc(rawCourse.capacity))) : null,
        },
      });

      for (let sIdx = 0; sIdx < sections.length; sIdx++) {
        const sec = sections[sIdx];
        const secTitle = String(sec?.title ?? '').trim().slice(0, 180);
        if (!secTitle) continue;
        const createdSec = await tx.section.create({
          data: { courseId: course.id, title: secTitle, position: Number(sec.position ?? sIdx) },
        });
        const lessons = Array.isArray(sec.lessons) ? sec.lessons.slice(0, 200) : [];
        for (let lIdx = 0; lIdx < lessons.length; lIdx++) {
          const l = lessons[lIdx];
          const lTitle = String(l?.title ?? '').trim().slice(0, 180);
          if (!lTitle) continue;
          const status = VALID_CONTENT_STATUSES.has(String(l.status ?? 'published'))
            ? String(l.status ?? 'published')
            : 'published';
          await tx.lesson.create({
            data: {
              sectionId: createdSec.id,
              authorId: actor.userId,
              title: lTitle,
              content: l.content ? String(l.content).slice(0, 100_000) : null,
              videoUrl: normalizeOptionalHttpUrl(l.video_url, 'video_url'),
              durationMinutes: Math.max(1, Math.min(10_000, Math.trunc(Number(l.duration_minutes ?? 10)) || 10)),
              position: Number(l.position ?? lIdx),
              dripDays: Math.max(0, Math.min(3650, Math.trunc(Number(l.drip_days ?? 0)) || 0)),
              isPreview: Boolean(l.is_preview),
              status,
            },
          });
        }
      }

      for (const qz of quizzes) {
        const qzTitle = String(qz?.title ?? '').trim().slice(0, 180);
        if (!qzTitle) continue;
        const rawQuestions = Array.isArray(qz.questions) ? qz.questions.slice(0, 100) : [];
        const createdQuestionIds: number[] = [];
        for (const rq of rawQuestions) {
          const validated = validateQuestionPayload({
            prompt: rq.prompt,
            type: rq.type,
            options: rq.options,
            correctAnswers: rq.correct_answers,
            hint: rq.hint,
            explanation: rq.explanation,
            points: rq.points,
          });
          const qRow = await tx.question.create({
            data: {
              authorId: actor.userId,
              prompt: validated.prompt,
              type: validated.type,
              options: validated.options,
              correctAnswers: validated.correctAnswers,
              hint: validated.hint,
              explanation: validated.explanation,
              points: validated.points,
            },
          });
          createdQuestionIds.push(qRow.id);
        }

        await tx.quiz.create({
          data: {
            courseId: course.id,
            authorId: actor.userId,
            title: qzTitle,
            description: qz.description ? String(qz.description).slice(0, 10_000) : null,
            status: VALID_CONTENT_STATUSES.has(String(qz.status ?? 'published')) ? String(qz.status ?? 'published') : 'published',
            durationMinutes: Math.max(0, Math.min(10_000, Math.trunc(Number(qz.duration_minutes ?? 15)) || 15)),
            passPercent: Math.max(1, Math.min(100, Math.trunc(Number(qz.pass_percent ?? 70)) || 70)),
            maxAttempts: Math.max(0, Math.min(101, Math.trunc(Number(qz.max_attempts ?? 3)) || 3)),
            retakeLimit: Math.max(-1, Math.min(100, Math.trunc(Number(qz.retake_limit ?? 2)))),
            shuffle: qz.shuffle !== false,
            instantCheck: Boolean(qz.instant_check),
            negativeMarking: Boolean(qz.negative_marking),
            minusForSkip: Boolean(qz.minus_for_skip),
            partialMarking: Boolean(qz.partial_marking),
            questionPoolCount: qz.question_pool_count ? Math.max(1, Math.trunc(qz.question_pool_count)) : null,
            questionsPerPage: Math.max(1, Math.min(100, Math.trunc(Number(qz.questions_per_page ?? 1)) || 1)),
            allowReview: qz.allow_review !== false,
            showCorrectAnswers: qz.show_correct_answers !== false,
            showExplanations: qz.show_explanations !== false,
            questions: {
              createMany: {
                data: createdQuestionIds.map((questionId) => ({ questionId })),
                skipDuplicates: true,
              },
            },
          },
        });
      }

      return tx.course.findUniqueOrThrow({
        where: { id: course.id },
        include: courseDetailInclude,
      });
    });

    await this.catalogCache.invalidate();
    return { course: mapCourseDetail(imported, false) };
  }
}
