import { Injectable } from '@nestjs/common';
import { DomainException } from '@lokshala/common';
import type { ActorContext, MediaAssetDto, MediaKind, PaginatedResult } from '@lokshala/contracts';
import type { Prisma } from '../../generated/prisma';
import { VALID_MEDIA_KINDS, canActorManageCourse } from '../domain/course.helpers';
import { mapMediaAsset } from '../domain/mappers';
import { CatalogCacheService } from '../infrastructure/catalog-cache.service';
import { PrismaService } from '../prisma.service';
import { CourseService } from './course.service';
import { CurriculumService } from './curriculum.service';

const mediaInclude = {
  course: { select: { title: true } },
  lesson: { select: { title: true } },
} satisfies Prisma.MediaAssetInclude;

@Injectable()
export class MediaAssetService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly courseService: CourseService,
    private readonly curriculumService: CurriculumService,
    private readonly catalogCache: CatalogCacheService,
  ) {}

  async list(
    actor: ActorContext,
    query: { page: number; limit: number; search: string; courseId: number; lessonId: number; kind: string },
  ): Promise<PaginatedResult<MediaAssetDto>> {
    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 20));
    const where: Prisma.MediaAssetWhereInput = {};

    if (!actor.canManageAll) {
      where.OR = [
        { uploadedBy: actor.userId },
        { course: { instructorId: actor.userId } },
        { course: { coInstructors: { some: { userId: actor.userId } } } },
      ];
    }
    if (query.courseId > 0) where.courseId = query.courseId;
    if (query.lessonId > 0) where.lessonId = query.lessonId;
    if (query.kind?.trim() && query.kind !== 'all') where.kind = query.kind.trim();
    if (query.search?.trim()) {
      where.title = { contains: query.search.trim(), mode: 'insensitive' };
    }

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.mediaAsset.findMany({
        where,
        include: mediaInclude,
        orderBy: { id: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.mediaAsset.count({ where }),
    ]);

    return { items: rows.map(mapMediaAsset), total, page, limit };
  }

  async getById(id: number): Promise<{ asset: MediaAssetDto }> {
    const row = await this.prisma.mediaAsset.findUnique({ where: { id }, include: mediaInclude });
    if (!row) throw DomainException.notFound('Media asset not found.');
    return { asset: mapMediaAsset(row) };
  }

  async register(
    actor: ActorContext,
    input: {
      courseId?: number | null;
      lessonId?: number | null;
      title: string;
      kind: string;
      path: string;
      originalName: string;
      mime: string;
      size: number;
      setAsCourseCover?: boolean;
    },
  ): Promise<{ asset: MediaAssetDto }> {
    const title = String(input.title ?? '').trim().slice(0, 180);
    if (!title) throw DomainException.invalidArgument('Media title is required.');
    const kind = String(input.kind ?? 'document').trim().toLowerCase() as MediaKind;
    if (!VALID_MEDIA_KINDS.has(kind)) {
      throw DomainException.invalidArgument('Media kind must be image, video, audio, document, or archive.');
    }

    let courseId = input.courseId ? Number(input.courseId) : null;
    const lessonId = input.lessonId ? Number(input.lessonId) : null;

    if (lessonId) {
      const lesson = await this.curriculumService.assertCanManageLesson(actor, lessonId);
      courseId = lesson.section?.courseId ?? courseId;
    }
    if (courseId) {
      await this.courseService.assertCanManageCourse(actor, courseId);
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const asset = await tx.mediaAsset.create({
        data: {
          courseId,
          lessonId,
          uploadedBy: actor.userId,
          title,
          kind,
          path: input.path,
          originalName: input.originalName.slice(0, 180),
          mime: input.mime.slice(0, 100),
          size: BigInt(Math.max(0, Math.trunc(input.size))),
        },
        include: mediaInclude,
      });

      if (input.setAsCourseCover && courseId && kind === 'image') {
        await tx.course.update({ where: { id: courseId }, data: { coverMediaId: asset.id } });
      }
      return asset;
    });

    if (courseId) await this.catalogCache.invalidate();
    return { asset: mapMediaAsset(created) };
  }

  async update(
    actor: ActorContext,
    id: number,
    input: { title?: string; courseId?: number | null; lessonId?: number | null; setAsCourseCover?: boolean },
  ): Promise<{ asset: MediaAssetDto }> {
    const existing = await this.assertCanManage(actor, id);
    const title = input.title !== undefined ? input.title.trim().slice(0, 180) : existing.title;
    if (!title) throw DomainException.invalidArgument('Media title cannot be empty.');

    if (input.courseId) {
      await this.courseService.assertCanManageCourse(actor, input.courseId);
    }
    if (input.lessonId) {
      await this.curriculumService.assertCanManageLesson(actor, input.lessonId);
    }

    const targetCourseId = input.courseId !== undefined ? input.courseId : existing.courseId;
    const updated = await this.prisma.$transaction(async (tx) => {
      const asset = await tx.mediaAsset.update({
        where: { id },
        data: {
          title,
          ...(input.courseId !== undefined ? { courseId: input.courseId } : {}),
          ...(input.lessonId !== undefined ? { lessonId: input.lessonId } : {}),
        },
        include: mediaInclude,
      });
      if (input.setAsCourseCover && targetCourseId && asset.kind === 'image') {
        await tx.course.update({ where: { id: targetCourseId }, data: { coverMediaId: asset.id } });
      }
      return asset;
    });

    await this.catalogCache.invalidate();
    return { asset: mapMediaAsset(updated) };
  }

  async remove(actor: ActorContext, id: number): Promise<{ success: boolean; message: string; deletedPath: string }> {
    const existing = await this.assertCanManage(actor, id);
    await this.prisma.mediaAsset.delete({ where: { id } });
    await this.catalogCache.invalidate();
    return { success: true, message: 'Media asset deleted.', deletedPath: existing.path };
  }

  private async assertCanManage(actor: ActorContext, id: number) {
    const asset = await this.prisma.mediaAsset.findUnique({
      where: { id },
      include: {
        course: { select: { instructorId: true, coInstructors: { select: { userId: true } } } },
      },
    });
    if (!asset) throw DomainException.notFound('Media asset not found.');
    const allowed =
      actor.canManageAll ||
      asset.uploadedBy === actor.userId ||
      (asset.course
        ? canActorManageCourse(
            actor,
            asset.course.instructorId,
            asset.course.coInstructors.map((c) => c.userId),
          )
        : false);
    if (!allowed) throw DomainException.permissionDenied('You do not have permission to manage this media asset.');
    return asset;
  }
}
