import { Injectable } from '@nestjs/common';
import { DomainException } from '@lokshala/common';
import type {
  ActorContext,
  LessonDto,
  MessageResponse,
  PaginatedResult,
  QuizDto,
  SectionDto,
} from '@lokshala/contracts';
import type { Prisma } from '../../generated/prisma';
import {
  VALID_CONTENT_STATUSES,
  canActorManageCourse,
  normalizeOptionalHttpUrl,
  parseOptionalDate,
} from '../domain/course.helpers';
import { mapLesson, mapQuiz } from '../domain/mappers';
import { CatalogCacheService } from '../infrastructure/catalog-cache.service';
import { PrismaService } from '../prisma.service';
import { CourseService } from './course.service';

export interface LessonInput {
  title: string;
  content?: string | null;
  videoUrl?: string | null;
  durationMinutes?: number;
  position?: number;
  dripDays?: number;
  availableAt?: string | null;
  isPreview?: boolean;
  status?: string;
}

export interface QuizInput {
  title: string;
  description?: string | null;
  status?: string;
  durationMinutes?: number;
  passPercent?: number;
  maxAttempts?: number;
  retakeLimit?: number;
  shuffle?: boolean;
  instantCheck?: boolean;
  negativeMarking?: boolean;
  minusForSkip?: boolean;
  partialMarking?: boolean;
  questionPoolCount?: number | null;
  questionsPerPage?: number;
  allowReview?: boolean;
  showCorrectAnswers?: boolean;
  showExplanations?: boolean;
  questionIds?: number[];
}

const lessonInclude = {
  section: { select: { title: true, courseId: true, course: { select: { title: true } } } },
  mediaAssets: { orderBy: { id: 'asc' as const } },
} satisfies Prisma.LessonInclude;

const quizInclude = {
  course: { select: { title: true } },
  questions: { include: { question: true } },
} satisfies Prisma.QuizInclude;

@Injectable()
export class CurriculumService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly courseService: CourseService,
    private readonly catalogCache: CatalogCacheService,
  ) {}

  // ---- Sections ----

  async createSection(
    actor: ActorContext,
    courseId: number,
    input: { title?: string; position?: number },
  ): Promise<{ section: SectionDto }> {
    await this.courseService.assertCanManageCourse(actor, courseId);
    const title = String(input.title ?? '').trim().slice(0, 180);
    if (!title) throw DomainException.invalidArgument('Section title is required.');

    const maxPos = await this.prisma.section.aggregate({
      where: { courseId },
      _max: { position: true },
    });
    const position = input.position ?? (maxPos._max.position ?? -1) + 1;

    const section = await this.prisma.section.create({
      data: { courseId, title, position },
      include: { lessons: { include: { mediaAssets: true }, orderBy: { position: 'asc' } } },
    });
    await this.catalogCache.invalidate();
    return {
      section: {
        id: section.id,
        courseId: section.courseId,
        title: section.title,
        position: section.position,
        lessons: section.lessons.map((l) => mapLesson(l, false)),
        createdAt: section.createdAt.toISOString(),
        updatedAt: section.updatedAt.toISOString(),
      },
    };
  }

  async updateSection(
    actor: ActorContext,
    courseId: number,
    sectionId: number,
    input: { title?: string; position?: number },
  ): Promise<{ section: SectionDto }> {
    await this.courseService.assertCanManageCourse(actor, courseId);
    const existing = await this.prisma.section.findFirst({ where: { id: sectionId, courseId } });
    if (!existing) throw DomainException.notFound('Section not found in this course.');

    const title = input.title !== undefined ? input.title.trim().slice(0, 180) : existing.title;
    if (!title) throw DomainException.invalidArgument('Section title cannot be empty.');

    const section = await this.prisma.section.update({
      where: { id: sectionId },
      data: {
        title,
        ...(input.position !== undefined ? { position: Math.max(0, Math.trunc(input.position)) } : {}),
      },
      include: { lessons: { include: { mediaAssets: true }, orderBy: { position: 'asc' } } },
    });
    await this.catalogCache.invalidate();
    return {
      section: {
        id: section.id,
        courseId: section.courseId,
        title: section.title,
        position: section.position,
        lessons: section.lessons.map((l) => mapLesson(l, false)),
        createdAt: section.createdAt.toISOString(),
        updatedAt: section.updatedAt.toISOString(),
      },
    };
  }

  async deleteSection(actor: ActorContext, courseId: number, sectionId: number): Promise<MessageResponse> {
    await this.courseService.assertCanManageCourse(actor, courseId);
    const existing = await this.prisma.section.findFirst({ where: { id: sectionId, courseId } });
    if (!existing) throw DomainException.notFound('Section not found in this course.');

    // Schema sets lesson.sectionId to null on delete so standalone lesson assets remain recoverable.
    await this.prisma.section.delete({ where: { id: sectionId } });
    await this.catalogCache.invalidate();
    return { success: true, message: 'Section deleted. Its lessons were moved to the Lesson Library.' };
  }

  // ---- Course Lessons & Library ----

  async createCourseLesson(
    actor: ActorContext,
    courseId: number,
    sectionId: number,
    input: LessonInput,
  ): Promise<{ lesson: LessonDto }> {
    await this.assertSectionInCourse(actor, courseId, sectionId);
    const data = this.validateLessonInput(input);
    const maxPos = await this.prisma.lesson.aggregate({
      where: { sectionId },
      _max: { position: true },
    });
    const lesson = await this.prisma.lesson.create({
      data: {
        ...data,
        position: input.position ?? (maxPos._max.position ?? -1) + 1,
        sectionId,
        authorId: actor.userId,
      },
      include: lessonInclude,
    });
    await this.catalogCache.invalidate();
    return { lesson: mapLesson(lesson, false) };
  }

  async updateCourseLesson(
    actor: ActorContext,
    courseId: number,
    sectionId: number,
    lessonId: number,
    input: LessonInput,
  ): Promise<{ lesson: LessonDto }> {
    await this.assertSectionInCourse(actor, courseId, sectionId);
    const existing = await this.prisma.lesson.findFirst({ where: { id: lessonId, sectionId } });
    if (!existing) throw DomainException.notFound('Lesson not found in this section.');

    const data = this.validateLessonInput(input);
    const updated = await this.prisma.lesson.update({
      where: { id: lessonId },
      data: {
        ...data,
        position: input.position ?? existing.position,
      },
      include: lessonInclude,
    });
    await this.catalogCache.invalidate();
    return { lesson: mapLesson(updated, false) };
  }

  async deleteCourseLesson(
    actor: ActorContext,
    courseId: number,
    sectionId: number,
    lessonId: number,
  ): Promise<MessageResponse> {
    await this.assertSectionInCourse(actor, courseId, sectionId);
    const existing = await this.prisma.lesson.findFirst({ where: { id: lessonId, sectionId } });
    if (!existing) throw DomainException.notFound('Lesson not found in this section.');

    await this.prisma.lesson.delete({ where: { id: lessonId } });
    await this.catalogCache.invalidate();
    return { success: true, message: 'Lesson deleted.' };
  }

  async attachLessonToSection(
    actor: ActorContext,
    courseId: number,
    sectionId: number,
    lessonId: number,
  ): Promise<{ lesson: LessonDto }> {
    await this.assertSectionInCourse(actor, courseId, sectionId);
    const lesson = await this.assertCanManageLesson(actor, lessonId);
    if (lesson.sectionId !== null && lesson.sectionId !== sectionId) {
      throw DomainException.failedPrecondition(
        'Lesson is already assigned to another section. Detach or use Content Bank deploy to copy it.',
      );
    }

    const maxPos = await this.prisma.lesson.aggregate({
      where: { sectionId },
      _max: { position: true },
    });
    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.mediaAsset.updateMany({ where: { lessonId }, data: { courseId } });
      return tx.lesson.update({
        where: { id: lessonId },
        data: { sectionId, position: (maxPos._max.position ?? -1) + 1 },
        include: lessonInclude,
      });
    });

    await this.catalogCache.invalidate();
    return { lesson: mapLesson(updated, false) };
  }

  async listLessons(
    actor: ActorContext,
    query: { page: number; limit: number; search: string; status: string; scope: string },
  ): Promise<PaginatedResult<LessonDto>> {
    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 20));
    const where: Prisma.LessonWhereInput = {};

    if (!actor.canManageAll) {
      where.OR = [
        { authorId: actor.userId },
        { section: { course: { instructorId: actor.userId } } },
        { section: { course: { coInstructors: { some: { userId: actor.userId } } } } },
      ];
    }
    if (query.search?.trim()) {
      where.title = { contains: query.search.trim(), mode: 'insensitive' };
    }
    if (query.status?.trim() && query.status !== 'all') {
      where.status = query.status.trim();
    }
    if (query.scope === 'standalone') {
      where.sectionId = null;
    } else if (query.scope === 'assigned') {
      where.sectionId = { not: null };
    }

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.lesson.findMany({
        where,
        include: lessonInclude,
        orderBy: { id: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.lesson.count({ where }),
    ]);

    return { items: rows.map((l) => mapLesson(l, false)), total, page, limit };
  }

  async getLesson(actor: ActorContext, id: number): Promise<{ lesson: LessonDto }> {
    const lesson = await this.assertCanManageLesson(actor, id);
    return { lesson: mapLesson(lesson, false) };
  }

  async createStandaloneLesson(actor: ActorContext, input: LessonInput): Promise<{ lesson: LessonDto }> {
    const data = this.validateLessonInput(input);
    const created = await this.prisma.lesson.create({
      data: { ...data, sectionId: null, authorId: actor.userId },
      include: lessonInclude,
    });
    return { lesson: mapLesson(created, false) };
  }

  async updateStandaloneLesson(
    actor: ActorContext,
    id: number,
    input: LessonInput & { detach?: boolean },
  ): Promise<{ lesson: LessonDto }> {
    const existing = await this.assertCanManageLesson(actor, id);
    const data = this.validateLessonInput(input);
    const updated = await this.prisma.lesson.update({
      where: { id },
      data: {
        ...data,
        position: input.position ?? existing.position,
        ...(input.detach ? { sectionId: null } : {}),
      },
      include: lessonInclude,
    });
    await this.catalogCache.invalidate();
    return { lesson: mapLesson(updated, false) };
  }

  async deleteStandaloneLesson(actor: ActorContext, id: number): Promise<MessageResponse> {
    await this.assertCanManageLesson(actor, id);
    await this.prisma.lesson.delete({ where: { id } });
    await this.catalogCache.invalidate();
    return { success: true, message: 'Lesson deleted.' };
  }

  // ---- Course Quizzes & Library ----

  async createCourseQuiz(
    actor: ActorContext,
    courseId: number,
    input: QuizInput,
  ): Promise<{ quiz: QuizDto }> {
    await this.courseService.assertCanManageCourse(actor, courseId);
    return this.persistNewQuiz(actor.userId, courseId, input);
  }

  async updateCourseQuiz(
    actor: ActorContext,
    courseId: number,
    quizId: number,
    input: QuizInput,
  ): Promise<{ quiz: QuizDto }> {
    await this.courseService.assertCanManageCourse(actor, courseId);
    const existing = await this.prisma.quiz.findFirst({ where: { id: quizId, courseId } });
    if (!existing) throw DomainException.notFound('Quiz not found in this course.');
    return this.persistUpdatedQuiz(quizId, input);
  }

  async deleteCourseQuiz(actor: ActorContext, courseId: number, quizId: number): Promise<MessageResponse> {
    await this.courseService.assertCanManageCourse(actor, courseId);
    const existing = await this.prisma.quiz.findFirst({ where: { id: quizId, courseId } });
    if (!existing) throw DomainException.notFound('Quiz not found in this course.');
    await this.prisma.quiz.delete({ where: { id: quizId } });
    await this.catalogCache.invalidate();
    return { success: true, message: 'Quiz deleted.' };
  }

  async attachQuizToCourse(actor: ActorContext, courseId: number, quizId: number): Promise<{ quiz: QuizDto }> {
    await this.courseService.assertCanManageCourse(actor, courseId);
    const quiz = await this.assertCanManageQuiz(actor, quizId);
    if (quiz.courseId !== null && quiz.courseId !== courseId) {
      throw DomainException.failedPrecondition(
        'Quiz is already assigned to another course. Detach or deploy via Content Bank instead.',
      );
    }
    const updated = await this.prisma.quiz.update({
      where: { id: quizId },
      data: { courseId },
      include: quizInclude,
    });
    await this.catalogCache.invalidate();
    return { quiz: mapQuiz(updated) };
  }

  async listQuizzes(
    actor: ActorContext,
    query: { page: number; limit: number; search: string; status: string; scope: string },
  ): Promise<PaginatedResult<QuizDto>> {
    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 20));
    const where: Prisma.QuizWhereInput = {};

    if (!actor.canManageAll) {
      where.OR = [
        { authorId: actor.userId },
        { course: { instructorId: actor.userId } },
        { course: { coInstructors: { some: { userId: actor.userId } } } },
      ];
    }
    if (query.search?.trim()) {
      where.title = { contains: query.search.trim(), mode: 'insensitive' };
    }
    if (query.status?.trim() && query.status !== 'all') {
      where.status = query.status.trim();
    }
    if (query.scope === 'standalone') {
      where.courseId = null;
    } else if (query.scope === 'assigned') {
      where.courseId = { not: null };
    }

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.quiz.findMany({
        where,
        include: quizInclude,
        orderBy: { id: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.quiz.count({ where }),
    ]);

    return { items: rows.map(mapQuiz), total, page, limit };
  }

  async getQuiz(actor: ActorContext, id: number): Promise<{ quiz: QuizDto }> {
    const quiz = await this.assertCanManageQuiz(actor, id);
    return { quiz: mapQuiz(quiz) };
  }

  async createStandaloneQuiz(actor: ActorContext, input: QuizInput): Promise<{ quiz: QuizDto }> {
    return this.persistNewQuiz(actor.userId, null, input);
  }

  async updateStandaloneQuiz(
    actor: ActorContext,
    id: number,
    input: QuizInput & { detach?: boolean },
  ): Promise<{ quiz: QuizDto }> {
    await this.assertCanManageQuiz(actor, id);
    return this.persistUpdatedQuiz(id, input, input.detach);
  }

  async deleteStandaloneQuiz(actor: ActorContext, id: number): Promise<MessageResponse> {
    await this.assertCanManageQuiz(actor, id);
    await this.prisma.quiz.delete({ where: { id } });
    await this.catalogCache.invalidate();
    return { success: true, message: 'Quiz deleted.' };
  }

  async assertCanManageLesson(actor: ActorContext, lessonId: number) {
    const lesson = await this.prisma.lesson.findUnique({
      where: { id: lessonId },
      include: {
        ...lessonInclude,
        section: {
          include: {
            course: {
              select: {
                id: true,
                title: true,
                instructorId: true,
                coInstructors: { select: { userId: true } },
              },
            },
          },
        },
      },
    });
    if (!lesson) throw DomainException.notFound('Lesson not found.');
    const course = lesson.section?.course;
    const allowed =
      actor.canManageAll ||
      lesson.authorId === actor.userId ||
      (course
        ? canActorManageCourse(
            actor,
            course.instructorId,
            course.coInstructors.map((c) => c.userId),
          )
        : false);
    if (!allowed) throw DomainException.permissionDenied('You do not have permission to manage this lesson.');
    return lesson;
  }

  async assertCanManageQuiz(actor: ActorContext, quizId: number) {
    const quiz = await this.prisma.quiz.findUnique({
      where: { id: quizId },
      include: {
        ...quizInclude,
        course: {
          select: {
            id: true,
            title: true,
            instructorId: true,
            coInstructors: { select: { userId: true } },
          },
        },
      },
    });
    if (!quiz) throw DomainException.notFound('Quiz not found.');
    const course = quiz.course;
    const allowed =
      actor.canManageAll ||
      quiz.authorId === actor.userId ||
      (course
        ? canActorManageCourse(
            actor,
            course.instructorId,
            course.coInstructors.map((c) => c.userId),
          )
        : false);
    if (!allowed) throw DomainException.permissionDenied('You do not have permission to manage this quiz.');
    return quiz;
  }

  private async assertSectionInCourse(actor: ActorContext, courseId: number, sectionId: number) {
    await this.courseService.assertCanManageCourse(actor, courseId);
    const section = await this.prisma.section.findFirst({ where: { id: sectionId, courseId } });
    if (!section) throw DomainException.notFound('Section not found in this course.');
    return section;
  }

  private async persistNewQuiz(authorId: number, courseId: number | null, input: QuizInput): Promise<{ quiz: QuizDto }> {
    const data = this.validateQuizInput(input);
    const questionIds = this.uniqueIds(input.questionIds);
    const created = await this.prisma.quiz.create({
      data: {
        ...data,
        courseId,
        authorId,
        questions: questionIds.length
          ? { createMany: { data: questionIds.map((questionId) => ({ questionId })), skipDuplicates: true } }
          : undefined,
      },
      include: quizInclude,
    });
    if (courseId) await this.catalogCache.invalidate();
    return { quiz: mapQuiz(created) };
  }

  private async persistUpdatedQuiz(quizId: number, input: QuizInput, detach = false): Promise<{ quiz: QuizDto }> {
    const data = this.validateQuizInput(input);
    const updated = await this.prisma.$transaction(async (tx) => {
      if (input.questionIds !== undefined) {
        const questionIds = this.uniqueIds(input.questionIds);
        await tx.questionQuiz.deleteMany({ where: { quizId } });
        if (questionIds.length > 0) {
          await tx.questionQuiz.createMany({
            data: questionIds.map((questionId) => ({ quizId, questionId })),
            skipDuplicates: true,
          });
        }
      }
      return tx.quiz.update({
        where: { id: quizId },
        data: { ...data, ...(detach ? { courseId: null } : {}) },
        include: quizInclude,
      });
    });
    await this.catalogCache.invalidate();
    return { quiz: mapQuiz(updated) };
  }

  private validateLessonInput(input: LessonInput) {
    const title = String(input.title ?? '').trim().slice(0, 180);
    if (!title) throw DomainException.invalidArgument('Lesson title is required.');
    const status = (input.status ?? 'published').trim().toLowerCase();
    if (!VALID_CONTENT_STATUSES.has(status)) {
      throw DomainException.invalidArgument('Lesson status must be draft or published.');
    }
    return {
      title,
      content: input.content ? String(input.content).slice(0, 100_000) : null,
      videoUrl: normalizeOptionalHttpUrl(input.videoUrl, 'videoUrl'),
      durationMinutes: Math.max(1, Math.min(10_000, Math.trunc(Number(input.durationMinutes ?? 10)) || 10)),
      position: Math.max(0, Math.trunc(Number(input.position ?? 0)) || 0),
      dripDays: Math.max(0, Math.min(3650, Math.trunc(Number(input.dripDays ?? 0)) || 0)),
      availableAt: parseOptionalDate(input.availableAt, 'availableAt'),
      isPreview: Boolean(input.isPreview),
      status,
    };
  }

  private validateQuizInput(input: QuizInput) {
    const title = String(input.title ?? '').trim().slice(0, 180);
    if (!title) throw DomainException.invalidArgument('Quiz title is required.');
    const status = (input.status ?? 'published').trim().toLowerCase();
    if (!VALID_CONTENT_STATUSES.has(status)) {
      throw DomainException.invalidArgument('Quiz status must be draft or published.');
    }
    return {
      title,
      description: input.description ? String(input.description).slice(0, 10_000) : null,
      status,
      durationMinutes: Math.max(0, Math.min(10_000, Math.trunc(Number(input.durationMinutes ?? 15)) || 0)),
      passPercent: Math.max(1, Math.min(100, Math.trunc(Number(input.passPercent ?? 70)) || 70)),
      maxAttempts: Math.max(0, Math.min(101, Math.trunc(Number(input.maxAttempts ?? 3)))),
      retakeLimit: Math.max(-1, Math.min(100, Math.trunc(Number(input.retakeLimit ?? 2)))),
      shuffle: input.shuffle !== false,
      instantCheck: Boolean(input.instantCheck),
      negativeMarking: Boolean(input.negativeMarking),
      minusForSkip: Boolean(input.minusForSkip),
      partialMarking: Boolean(input.partialMarking),
      questionPoolCount: input.questionPoolCount ? Math.max(1, Math.trunc(input.questionPoolCount)) : null,
      questionsPerPage: Math.max(1, Math.min(100, Math.trunc(Number(input.questionsPerPage ?? 1)) || 1)),
      allowReview: input.allowReview !== false,
      showCorrectAnswers: input.showCorrectAnswers !== false,
      showExplanations: input.showExplanations !== false,
    };
  }

  private uniqueIds(ids: number[] | undefined): number[] {
    if (!Array.isArray(ids)) return [];
    return [...new Set(ids.map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  }
}
