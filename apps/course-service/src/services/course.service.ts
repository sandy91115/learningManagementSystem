import { Inject, Injectable } from '@nestjs/common';
import { COMMON_TOKENS, DomainException, type IEventBusPort } from '@lokshala/common';
import {
  EVENT_ROUTING_KEYS,
  type ActorContext,
  type CourseDetailDto,
  type CourseSummaryDto,
  type CourseUpsertPayload,
  type LessonDto,
  type MessageResponse,
  type PaginatedResult,
} from '@lokshala/contracts';
import type { Prisma } from '../../generated/prisma';
import {
  VALID_COURSE_LEVELS,
  VALID_COURSE_STATUSES,
  canActorManageCourse,
  generateUniqueSlug,
  normalizeFaqs,
  normalizeOptionalHttpUrl,
  parseOptionalDate,
} from '../domain/course.helpers';
import {
  courseDetailInclude,
  courseSummaryInclude,
  mapCourseDetail,
  mapCourseSummary,
  mapLesson,
} from '../domain/mappers';
import { CatalogCacheService } from '../infrastructure/catalog-cache.service';
import { PrismaService } from '../prisma.service';

@Injectable()
export class CourseService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalogCache: CatalogCacheService,
    @Inject(COMMON_TOKENS.EVENT_BUS_PORT) private readonly eventBus: IEventBusPort,
  ) {}

  async listPublicCatalog(query: {
    page: number;
    limit: number;
    search: string;
    category: string;
    tag: string;
    level: string;
    price: string;
    featuredOnly: boolean;
    sort: string;
  }): Promise<PaginatedResult<CourseSummaryDto>> {
    const page = Math.max(1, query.page || 1);
    const limit = Math.min(48, Math.max(1, query.limit || 9));
    const key = `list:${JSON.stringify({ ...query, page, limit })}`;

    return this.catalogCache.getOrSet(key, async () => {
      const where: Prisma.CourseWhereInput = {
        status: 'published',
        deletedAt: null,
      };
      const search = query.search?.trim();
      if (search) {
        where.OR = [
          { title: { contains: search, mode: 'insensitive' } },
          { summary: { contains: search, mode: 'insensitive' } },
        ];
      }
      if (query.category?.trim()) {
        where.categories = { some: { category: { slug: query.category.trim() } } };
      }
      if (query.tag?.trim()) {
        where.tags = { some: { tag: { slug: query.tag.trim() } } };
      }
      if (query.level?.trim() && query.level !== 'all') {
        where.level = query.level.trim();
      }
      if (query.price === 'free') {
        where.price = 0;
      } else if (query.price === 'paid') {
        where.price = { gt: 0 };
      }
      if (query.featuredOnly) {
        where.featured = true;
      }

      const orderBy: Prisma.CourseOrderByWithRelationInput[] =
        query.sort === 'price_asc'
          ? [{ price: 'asc' }, { id: 'desc' }]
          : query.sort === 'price_desc'
            ? [{ price: 'desc' }, { id: 'desc' }]
            : query.sort === 'title'
              ? [{ title: 'asc' }]
              : [{ featured: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }];

      const [rows, total] = await this.prisma.$transaction([
        this.prisma.course.findMany({
          where,
          include: courseSummaryInclude,
          orderBy,
          skip: (page - 1) * limit,
          take: limit,
        }),
        this.prisma.course.count({ where }),
      ]);

      return {
        items: rows.map((row) => mapCourseSummary(row, true)),
        total,
        page,
        limit,
      };
    });
  }

  async getPublicCourseBySlug(slug: string): Promise<{ course: CourseDetailDto }> {
    const clean = slug.trim();
    if (!clean) {
      throw DomainException.invalidArgument('Course slug is required.');
    }

    return this.catalogCache.getOrSet(`detail:${clean}`, async () => {
      const row = await this.prisma.course.findFirst({
        where: { slug: clean, status: 'published', deletedAt: null },
        include: courseDetailInclude,
      });
      if (!row) {
        throw DomainException.notFound('Course not found.');
      }
      return { course: mapCourseDetail(row, true) };
    });
  }

  async getPublicLessonPreview(slug: string, lessonId: number): Promise<{ lesson: LessonDto; courseTitle: string }> {
    const course = await this.prisma.course.findFirst({
      where: { slug: slug.trim(), status: 'published', deletedAt: null },
      select: { id: true, title: true },
    });
    if (!course) {
      throw DomainException.notFound('Course not found.');
    }

    const lesson = await this.prisma.lesson.findFirst({
      where: {
        id: lessonId,
        status: 'published',
        section: { courseId: course.id },
      },
      include: {
        section: { select: { title: true, courseId: true, course: { select: { title: true } } } },
        mediaAssets: true,
      },
    });
    if (!lesson) {
      throw DomainException.notFound('Lesson not found.');
    }
    if (!lesson.isPreview) {
      throw DomainException.permissionDenied('Enroll in this course to access this lesson.');
    }

    return { lesson: mapLesson(lesson, false), courseTitle: course.title };
  }

  async getCoursesByIds(ids: number[]): Promise<{ items: CourseSummaryDto[] }> {
    const unique = [...new Set(ids.filter((id) => Number.isInteger(id) && id > 0))];
    if (unique.length === 0) return { items: [] };
    const rows = await this.prisma.course.findMany({
      where: { id: { in: unique }, deletedAt: null },
      include: courseSummaryInclude,
    });
    return { items: rows.map((row) => mapCourseSummary(row, false)) };
  }

  async getInternalCourseCurriculum(id: number): Promise<{ course: CourseDetailDto }> {
    const row = await this.prisma.course.findFirst({
      where: { id, deletedAt: null },
      include: {
        ...courseDetailInclude,
        quizzes: {
          orderBy: { id: 'asc' },
          include: { questions: { include: { question: true } } },
        },
      },
    });
    if (!row) throw DomainException.notFound('Course not found.');
    return { course: mapCourseDetail(row, false) };
  }

  async getInternalCourseBySlug(slug: string): Promise<{ course: CourseDetailDto }> {
    const row = await this.prisma.course.findFirst({
      where: { slug: slug.trim(), deletedAt: null },
      include: {
        ...courseDetailInclude,
        quizzes: {
          orderBy: { id: 'asc' },
          include: { questions: { include: { question: true } } },
        },
      },
    });
    if (!row) throw DomainException.notFound('Course not found.');
    return { course: mapCourseDetail(row, false) };
  }

  async getManagedCourseIds(actor: ActorContext): Promise<{ courseIds: number[] }> {
    const where: Prisma.CourseWhereInput = { deletedAt: null };
    if (!actor.canManageAll) {
      where.OR = [
        { instructorId: actor.userId },
        { coInstructors: { some: { userId: actor.userId } } },
      ];
    }
    const rows = await this.prisma.course.findMany({ where, select: { id: true } });
    return { courseIds: rows.map((r) => r.id) };
  }

  async listAdminCourses(
    actor: ActorContext,
    query: { page: number; limit: number; search: string; status: string; level: string },
  ): Promise<PaginatedResult<CourseSummaryDto>> {
    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 20));
    const andFilters: Prisma.CourseWhereInput[] = [{ deletedAt: null }];

    if (!actor.canManageAll) {
      andFilters.push({
        OR: [
          { instructorId: actor.userId },
          { coInstructors: { some: { userId: actor.userId } } },
        ],
      });
    }
    const search = query.search?.trim();
    if (search) {
      andFilters.push({
        OR: [
          { title: { contains: search, mode: 'insensitive' } },
          { slug: { contains: search, mode: 'insensitive' } },
          { summary: { contains: search, mode: 'insensitive' } },
        ],
      });
    }
    if (query.status?.trim() && query.status !== 'all') {
      andFilters.push({ status: query.status.trim() });
    }
    if (query.level?.trim() && query.level !== 'all') {
      andFilters.push({ level: query.level.trim() });
    }

    const where: Prisma.CourseWhereInput = { AND: andFilters };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.course.findMany({
        where,
        include: courseSummaryInclude,
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.course.count({ where }),
    ]);

    return {
      items: rows.map((row) => mapCourseSummary(row, false)),
      total,
      page,
      limit,
    };
  }

  async getAdminCourse(actor: ActorContext, id: number): Promise<{ course: CourseDetailDto }> {
    const row = await this.prisma.course.findFirst({
      where: { id, deletedAt: null },
      include: courseDetailInclude,
    });
    if (!row) {
      throw DomainException.notFound('Course not found.');
    }
    const coIds = row.coInstructors.map((ci) => ci.userId);
    if (!canActorManageCourse(actor, row.instructorId, coIds)) {
      throw DomainException.permissionDenied('You do not have permission to view this course.');
    }
    return { course: mapCourseDetail(row, false) };
  }

  async createCourse(actor: ActorContext, input: CourseUpsertPayload): Promise<{ course: CourseDetailDto }> {
    const normalized = this.validateCourseInput(input);
    const slug = await this.uniqueCourseSlug(input.slug?.trim() || normalized.title);

    const categoryIds = this.collectCategoryIds(input.categoryId, input.categoryIds);
    const tagIds = this.uniqueIntIds(input.tagIds);
    const coInstructorIds = this.uniqueIntIds(input.coInstructorIds).filter((id) => id !== actor.userId);
    const prerequisiteIds = this.uniqueIntIds(input.prerequisiteIds);

    const created = await this.prisma.course.create({
      data: {
        ...normalized,
        slug,
        instructorId: actor.userId,
        categoryId: categoryIds[0] ?? null,
        categories: categoryIds.length
          ? { createMany: { data: categoryIds.map((categoryId) => ({ categoryId })), skipDuplicates: true } }
          : undefined,
        tags: tagIds.length
          ? { createMany: { data: tagIds.map((tagId) => ({ tagId })), skipDuplicates: true } }
          : undefined,
        coInstructors: coInstructorIds.length
          ? { createMany: { data: coInstructorIds.map((userId) => ({ userId })), skipDuplicates: true } }
          : undefined,
        prerequisites: prerequisiteIds.length
          ? { createMany: { data: prerequisiteIds.map((prerequisiteId) => ({ prerequisiteId })), skipDuplicates: true } }
          : undefined,
      },
      include: courseDetailInclude,
    });

    await this.catalogCache.invalidate();
    if (created.status === 'published') {
      await this.emitCoursePublished(created);
    }

    return { course: mapCourseDetail(created, false) };
  }

  async updateCourse(
    actor: ActorContext,
    id: number,
    input: CourseUpsertPayload,
  ): Promise<{ course: CourseDetailDto }> {
    const existing = await this.assertCanManageCourse(actor, id);
    const normalized = this.validateCourseInput(input);

    const slugBase = input.slug?.trim() || existing.slug;
    const slug =
      slugBase === existing.slug
        ? existing.slug
        : await this.uniqueCourseSlug(slugBase, existing.id);

    const updated = await this.prisma.$transaction(async (tx) => {
      let primaryCategoryId = existing.categoryId;
      if (input.categoryIds !== undefined || input.categoryId !== undefined) {
        const categoryIds = this.collectCategoryIds(input.categoryId, input.categoryIds);
        primaryCategoryId = categoryIds[0] ?? null;
        await tx.courseCategory.deleteMany({ where: { courseId: id } });
        if (categoryIds.length > 0) {
          await tx.courseCategory.createMany({
            data: categoryIds.map((categoryId) => ({ courseId: id, categoryId })),
            skipDuplicates: true,
          });
        }
      }

      if (input.tagIds !== undefined) {
        const tagIds = this.uniqueIntIds(input.tagIds);
        await tx.courseTag.deleteMany({ where: { courseId: id } });
        if (tagIds.length > 0) {
          await tx.courseTag.createMany({
            data: tagIds.map((tagId) => ({ courseId: id, tagId })),
            skipDuplicates: true,
          });
        }
      }

      if (input.coInstructorIds !== undefined) {
        const coIds = this.uniqueIntIds(input.coInstructorIds).filter((uid) => uid !== existing.instructorId);
        await tx.courseInstructor.deleteMany({ where: { courseId: id } });
        if (coIds.length > 0) {
          await tx.courseInstructor.createMany({
            data: coIds.map((userId) => ({ courseId: id, userId })),
            skipDuplicates: true,
          });
        }
      }

      if (input.prerequisiteIds !== undefined) {
        const prereqIds = this.uniqueIntIds(input.prerequisiteIds).filter((pid) => pid !== id);
        await tx.coursePrerequisite.deleteMany({ where: { courseId: id } });
        if (prereqIds.length > 0) {
          await tx.coursePrerequisite.createMany({
            data: prereqIds.map((prerequisiteId) => ({ courseId: id, prerequisiteId })),
            skipDuplicates: true,
          });
        }
      }

      return tx.course.update({
        where: { id },
        data: {
          ...normalized,
          slug,
          categoryId: primaryCategoryId,
          ...(input.coverMediaId !== undefined ? { coverMediaId: input.coverMediaId } : {}),
        },
        include: courseDetailInclude,
      });
    });

    await this.catalogCache.invalidate();
    if (existing.status !== 'published' && updated.status === 'published') {
      await this.emitCoursePublished(updated);
    }

    return { course: mapCourseDetail(updated, false) };
  }

  async deleteCourse(actor: ActorContext, id: number): Promise<MessageResponse> {
    await this.assertCanManageCourse(actor, id);
    await this.prisma.course.update({
      where: { id },
      data: { deletedAt: new Date(), status: 'archived' },
    });
    await this.catalogCache.invalidate();
    return { success: true, message: 'Course archived and removed from catalog.' };
  }

  async assertCanManageCourse(actor: ActorContext, courseId: number) {
    const course = await this.prisma.course.findFirst({
      where: { id: courseId, deletedAt: null },
      include: { coInstructors: { select: { userId: true } } },
    });
    if (!course) {
      throw DomainException.notFound('Course not found.');
    }
    const coIds = course.coInstructors.map((ci) => ci.userId);
    if (!canActorManageCourse(actor, course.instructorId, coIds)) {
      throw DomainException.permissionDenied('You do not have permission to modify this course.');
    }
    return course;
  }

  async uniqueCourseSlug(base: string, ignoreId?: number): Promise<string> {
    return generateUniqueSlug(base, 'course', async (candidate) => {
      const found = await this.prisma.course.findFirst({
        where: {
          slug: candidate,
          ...(ignoreId ? { id: { not: ignoreId } } : {}),
        },
        select: { id: true },
      });
      return Boolean(found);
    });
  }

  private validateCourseInput(input: CourseUpsertPayload) {
    const title = String(input.title ?? '').trim();
    const summary = String(input.summary ?? '').trim();
    if (title.length < 3 || title.length > 180) {
      throw DomainException.invalidArgument('Course title must be between 3 and 180 characters.');
    }
    if (summary.length < 5 || summary.length > 1000) {
      throw DomainException.invalidArgument('Course summary must be between 5 and 1000 characters.');
    }

    const level = (input.level ?? 'beginner').trim().toLowerCase();
    if (!VALID_COURSE_LEVELS.has(level)) {
      throw DomainException.invalidArgument('Level must be beginner, intermediate, or advanced.');
    }

    const status = (input.status ?? 'draft').trim().toLowerCase();
    if (!VALID_COURSE_STATUSES.has(status)) {
      throw DomainException.invalidArgument('Status must be draft, published, or archived.');
    }

    const price = Math.max(0, Math.min(100_000_000, Math.trunc(Number(input.price ?? 0)) || 0));
    const salePrice =
      input.salePrice === null || input.salePrice === undefined
        ? null
        : Math.max(0, Math.min(100_000_000, Math.trunc(Number(input.salePrice))));
    if (salePrice !== null && salePrice >= price && price > 0) {
      throw DomainException.invalidArgument('Sale price must be strictly lower than regular price.');
    }

    const saleStartsAt = parseOptionalDate(input.saleStartsAt, 'saleStartsAt');
    const saleEndsAt = parseOptionalDate(input.saleEndsAt, 'saleEndsAt');
    if (saleStartsAt && saleEndsAt && saleEndsAt.getTime() <= saleStartsAt.getTime()) {
      throw DomainException.invalidArgument('saleEndsAt must be after saleStartsAt.');
    }

    const durationUnits = new Set(['minute', 'hour', 'day', 'week', 'month']);
    const durationUnit = durationUnits.has(String(input.durationUnit ?? 'week'))
      ? String(input.durationUnit ?? 'week')
      : 'week';

    return {
      title,
      summary,
      description: input.description ? String(input.description).slice(0, 100_000) : null,
      level,
      language: String(input.language ?? 'English').trim().slice(0, 80) || 'English',
      status,
      price,
      salePrice,
      saleStartsAt,
      saleEndsAt,
      featured: Boolean(input.featured),
      certificateEnabled: input.certificateEnabled !== false,
      sequential: Boolean(input.sequential),
      accessDays: input.accessDays ? Math.max(1, Math.min(3650, Math.trunc(input.accessDays))) : null,
      capacity: input.capacity ? Math.max(1, Math.min(100_000, Math.trunc(input.capacity))) : null,
      durationValue: Math.max(0, Math.min(5000, Math.trunc(Number(input.durationValue ?? 0)) || 0)),
      durationUnit,
      blockContentAfterExpiry: Boolean(input.blockContentAfterExpiry),
      blockAfterCompletion: input.blockAfterCompletion !== false,
      allowRepurchase: Boolean(input.allowRepurchase),
      repurchaseAction: input.repurchaseAction === 'keep' ? 'keep' : 'reset',
      retakeLimit: Math.max(0, Math.min(100, Math.trunc(Number(input.retakeLimit ?? 0)) || 0)),
      allowFinishButton: input.allowFinishButton !== false,
      featuredReview: input.featuredReview ? String(input.featuredReview).trim().slice(0, 2000) : null,
      externalLink: normalizeOptionalHttpUrl(input.externalLink, 'externalLink'),
      offlineCourse: Boolean(input.offlineCourse),
      requireEnrollment: input.requireEnrollment !== false,
      requirements: input.requirements ? String(input.requirements).slice(0, 20_000) : null,
      targetAudience: input.targetAudience ? String(input.targetAudience).slice(0, 20_000) : null,
      keyFeatures: input.keyFeatures ? String(input.keyFeatures).slice(0, 20_000) : null,
      faqs: input.faqs !== undefined ? (normalizeFaqs(input.faqs) as unknown as Prisma.InputJsonValue) : undefined,
      assessmentMethod: String(input.assessmentMethod ?? 'all_requirements').slice(0, 32),
      passingGrade: Math.max(1, Math.min(100, Math.trunc(Number(input.passingGrade ?? 70)) || 70)),
      allowComments: input.allowComments !== false,
    };
  }

  private collectCategoryIds(primary: number | null | undefined, list: number[] | undefined): number[] {
    const out: number[] = [];
    if (primary && Number.isInteger(primary) && primary > 0) out.push(primary);
    for (const id of this.uniqueIntIds(list)) {
      if (!out.includes(id)) out.push(id);
    }
    return out;
  }

  private uniqueIntIds(ids: number[] | undefined): number[] {
    if (!Array.isArray(ids)) return [];
    return [...new Set(ids.map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  }

  private async emitCoursePublished(course: { id: number; slug: string; instructorId: number; title: string }): Promise<void> {
    await this.eventBus.publish(EVENT_ROUTING_KEYS.COURSE_PUBLISHED, {
      courseId: course.id,
      slug: course.slug,
      instructorId: course.instructorId,
      title: course.title,
    });
  }
}
