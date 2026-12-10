import { Injectable } from '@nestjs/common';
import { DomainException } from '@lokshala/common';
import type {
  ActorContext,
  ContentCollectionDto,
  ContentItemType,
  MessageResponse,
} from '@lokshala/contracts';
import { generateUniqueSlug } from '../domain/course.helpers';
import { CatalogCacheService } from '../infrastructure/catalog-cache.service';
import { PrismaService } from '../prisma.service';
import { CourseService } from './course.service';
import { CurriculumService } from './curriculum.service';
import { QuestionBankService } from './question-bank.service';

const VALID_ITEM_TYPES = new Set<ContentItemType>(['lesson', 'quiz', 'question']);

@Injectable()
export class ContentBankService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly courseService: CourseService,
    private readonly curriculumService: CurriculumService,
    private readonly questionBankService: QuestionBankService,
    private readonly catalogCache: CatalogCacheService,
  ) {}

  async list(actor: ActorContext): Promise<{ collections: ContentCollectionDto[] }> {
    const collections = await this.prisma.contentCollection.findMany({
      where: actor.canManageAll ? undefined : { authorId: actor.userId },
      include: { items: { orderBy: [{ position: 'asc' }, { id: 'asc' }] } },
      orderBy: { id: 'desc' },
    });

    const lessonIds = new Set<number>();
    const quizIds = new Set<number>();
    const questionIds = new Set<number>();
    for (const c of collections) {
      for (const item of c.items) {
        if (item.itemType === 'lesson') lessonIds.add(item.itemId);
        else if (item.itemType === 'quiz') quizIds.add(item.itemId);
        else if (item.itemType === 'question') questionIds.add(item.itemId);
      }
    }

    const [lessons, quizzes, questions] = await Promise.all([
      lessonIds.size
        ? this.prisma.lesson.findMany({
            where: { id: { in: [...lessonIds] } },
            select: { id: true, title: true, durationMinutes: true, status: true },
          })
        : [],
      quizIds.size
        ? this.prisma.quiz.findMany({
            where: { id: { in: [...quizIds] } },
            select: { id: true, title: true, status: true, _count: { select: { questions: true } } },
          })
        : [],
      questionIds.size
        ? this.prisma.question.findMany({
            where: { id: { in: [...questionIds] } },
            select: { id: true, prompt: true, type: true, points: true },
          })
        : [],
    ]);

    const lessonMap = new Map(lessons.map((l) => [l.id, l]));
    const quizMap = new Map(quizzes.map((q) => [q.id, q]));
    const questionMap = new Map(questions.map((q) => [q.id, q]));

    return {
      collections: collections.map((c) => ({
        id: c.id,
        authorId: c.authorId,
        name: c.name,
        slug: c.slug,
        description: c.description,
        items: c.items.map((item) => {
          if (item.itemType === 'lesson') {
            const found = lessonMap.get(item.itemId);
            return {
              id: item.id,
              collectionId: item.collectionId,
              itemType: 'lesson',
              itemId: item.itemId,
              position: item.position,
              label: found ? found.title : `Deleted lesson #${item.itemId}`,
              meta: found ? `${found.durationMinutes} min · ${found.status}` : 'Missing',
              missing: !found,
            };
          }
          if (item.itemType === 'quiz') {
            const found = quizMap.get(item.itemId);
            return {
              id: item.id,
              collectionId: item.collectionId,
              itemType: 'quiz',
              itemId: item.itemId,
              position: item.position,
              label: found ? found.title : `Deleted quiz #${item.itemId}`,
              meta: found ? `${found._count.questions} questions · ${found.status}` : 'Missing',
              missing: !found,
            };
          }
          const found = questionMap.get(item.itemId);
          return {
            id: item.id,
            collectionId: item.collectionId,
            itemType: 'question',
            itemId: item.itemId,
            position: item.position,
            label: found ? found.prompt.slice(0, 110) : `Deleted question #${item.itemId}`,
            meta: found ? `${found.type} · ${found.points} pt` : 'Missing',
            missing: !found,
          };
        }),
        createdAt: c.createdAt.toISOString(),
        updatedAt: c.updatedAt.toISOString(),
      })),
    };
  }

  async create(actor: ActorContext, input: { name?: string; description?: string }) {
    const name = String(input.name ?? '').trim().slice(0, 140);
    if (name.length < 2) throw DomainException.invalidArgument('Collection name is required.');
    const slug = await generateUniqueSlug(name, 'collection', async (candidate) => {
      const exists = await this.prisma.contentCollection.findUnique({ where: { slug: candidate }, select: { id: true } });
      return Boolean(exists);
    });
    const created = await this.prisma.contentCollection.create({
      data: {
        authorId: actor.userId,
        name,
        slug,
        description: input.description?.trim().slice(0, 2000) || null,
      },
    });
    return { collection: { ...created, items: [], createdAt: created.createdAt.toISOString(), updatedAt: created.updatedAt.toISOString() } };
  }

  async update(actor: ActorContext, id: number, input: { name?: string; description?: string }) {
    const existing = await this.assertCanManage(actor, id);
    const name = String(input.name ?? '').trim().slice(0, 140);
    if (name.length < 2) throw DomainException.invalidArgument('Collection name is required.');
    const slug =
      existing.name === name
        ? existing.slug
        : await generateUniqueSlug(name, 'collection', async (candidate) => {
            const found = await this.prisma.contentCollection.findFirst({
              where: { slug: candidate, id: { not: id } },
              select: { id: true },
            });
            return Boolean(found);
          });
    const updated = await this.prisma.contentCollection.update({
      where: { id },
      data: { name, slug, description: input.description?.trim().slice(0, 2000) || null },
    });
    return { collection: { ...updated, createdAt: updated.createdAt.toISOString(), updatedAt: updated.updatedAt.toISOString() } };
  }

  async remove(actor: ActorContext, id: number): Promise<MessageResponse> {
    await this.assertCanManage(actor, id);
    await this.prisma.contentCollection.delete({ where: { id } });
    return {
      success: true,
      message: 'Content collection deleted. Original lessons, quizzes, and questions were preserved.',
    };
  }

  async addItem(
    actor: ActorContext,
    collectionId: number,
    input: { itemType?: string; itemId?: number },
  ) {
    await this.assertCanManage(actor, collectionId);
    const itemType = String(input.itemType ?? '').trim() as ContentItemType;
    const itemId = Number(input.itemId);
    if (!VALID_ITEM_TYPES.has(itemType) || !Number.isInteger(itemId) || itemId <= 0) {
      throw DomainException.invalidArgument('Valid itemType (lesson|quiz|question) and itemId are required.');
    }

    if (itemType === 'lesson') await this.curriculumService.assertCanManageLesson(actor, itemId);
    else if (itemType === 'quiz') await this.curriculumService.assertCanManageQuiz(actor, itemId);
    else await this.questionBankService.assertCanManage(actor, itemId);

    const existing = await this.prisma.contentCollectionItem.findUnique({
      where: { collectionId_itemType_itemId: { collectionId, itemType, itemId } },
    });
    if (existing) return { item: existing };

    const maxPos = await this.prisma.contentCollectionItem.aggregate({
      where: { collectionId },
      _max: { position: true },
    });
    const created = await this.prisma.contentCollectionItem.create({
      data: {
        collectionId,
        itemType,
        itemId,
        position: (maxPos._max.position ?? 0) + 1,
      },
    });
    return { item: created };
  }

  async removeItem(actor: ActorContext, collectionId: number, itemRowId: number): Promise<MessageResponse> {
    await this.assertCanManage(actor, collectionId);
    const row = await this.prisma.contentCollectionItem.findFirst({
      where: { id: itemRowId, collectionId },
    });
    if (!row) throw DomainException.notFound('Collection item not found.');
    await this.prisma.contentCollectionItem.delete({ where: { id: itemRowId } });
    return { success: true, message: 'Item removed from collection.' };
  }

  /**
   * Non-destructively clones collection lessons & quizzes (and packages loose questions into a quiz)
   * inside the target course so the original reusable bank stays intact.
   */
  async deploy(
    actor: ActorContext,
    collectionId: number,
    input: { courseId?: number; sectionId?: number | null; newSectionTitle?: string },
  ): Promise<{ deployedLessons: number; deployedQuizzes: number; message: string }> {
    const collection = await this.assertCanManage(actor, collectionId);
    const courseId = Number(input.courseId);
    if (!Number.isInteger(courseId) || courseId <= 0) {
      throw DomainException.invalidArgument('Target courseId is required.');
    }
    await this.courseService.assertCanManageCourse(actor, courseId);

    const items = await this.prisma.contentCollectionItem.findMany({
      where: { collectionId },
      orderBy: [{ position: 'asc' }, { id: 'asc' }],
    });
    if (items.length === 0) {
      throw DomainException.failedPrecondition('Collection has no items to deploy.');
    }

    const lessonIds = items.filter((i) => i.itemType === 'lesson').map((i) => i.itemId);
    const quizIds = items.filter((i) => i.itemType === 'quiz').map((i) => i.itemId);
    const questionIds = items.filter((i) => i.itemType === 'question').map((i) => i.itemId);

    const [lessons, quizzes] = await Promise.all([
      lessonIds.length ? this.prisma.lesson.findMany({ where: { id: { in: lessonIds } } }) : [],
      quizIds.length
        ? this.prisma.quiz.findMany({
            where: { id: { in: quizIds } },
            include: { questions: { select: { questionId: true } } },
          })
        : [],
    ]);

    let deployedLessons = 0;
    let deployedQuizzes = 0;

    await this.prisma.$transaction(async (tx) => {
      if (lessons.length > 0) {
        let targetSectionId = input.sectionId ? Number(input.sectionId) : null;
        if (targetSectionId) {
          const sec = await tx.section.findFirst({ where: { id: targetSectionId, courseId } });
          if (!sec) throw DomainException.notFound('Target section not found in course.');
        } else {
          const maxSec = await tx.section.aggregate({ where: { courseId }, _max: { position: true } });
          const createdSec = await tx.section.create({
            data: {
              courseId,
              title: (input.newSectionTitle?.trim() || collection.name).slice(0, 180),
              position: (maxSec._max.position ?? -1) + 1,
            },
          });
          targetSectionId = createdSec.id;
        }

        const maxLesson = await tx.lesson.aggregate({
          where: { sectionId: targetSectionId },
          _max: { position: true },
        });
        let pos = (maxLesson._max.position ?? -1) + 1;
        for (const lesson of lessons) {
          await tx.lesson.create({
            data: {
              sectionId: targetSectionId,
              authorId: actor.userId,
              title: lesson.title,
              content: lesson.content,
              videoUrl: lesson.videoUrl,
              durationMinutes: lesson.durationMinutes,
              position: pos++,
              dripDays: lesson.dripDays,
              isPreview: lesson.isPreview,
              status: lesson.status,
            },
          });
          deployedLessons++;
        }
      }

      for (const quiz of quizzes) {
        await tx.quiz.create({
          data: {
            courseId,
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
        deployedQuizzes++;
      }

      if (questionIds.length > 0) {
        const existingQuestions = await tx.question.findMany({
          where: { id: { in: questionIds } },
          select: { id: true },
        });
        if (existingQuestions.length > 0) {
          await tx.quiz.create({
            data: {
              courseId,
              authorId: actor.userId,
              title: `${collection.name} — Practice Quiz`.slice(0, 180),
              description: `Deployed from Content Bank collection "${collection.name}".`,
              status: 'draft',
              questions: {
                createMany: {
                  data: existingQuestions.map((q) => ({ questionId: q.id })),
                  skipDuplicates: true,
                },
              },
            },
          });
          deployedQuizzes++;
        }
      }
    });

    await this.catalogCache.invalidate();
    return {
      deployedLessons,
      deployedQuizzes,
      message: `Deployed ${deployedLessons} lesson(s) and ${deployedQuizzes} quiz(zes) into course.`,
    };
  }

  private async assertCanManage(actor: ActorContext, id: number) {
    const row = await this.prisma.contentCollection.findUnique({ where: { id } });
    if (!row) throw DomainException.notFound('Content collection not found.');
    if (!actor.canManageAll && row.authorId !== actor.userId) {
      throw DomainException.permissionDenied('You do not have permission to manage this collection.');
    }
    return row;
  }
}
