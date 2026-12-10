import { Injectable } from '@nestjs/common';
import { DomainException } from '@lokshala/common';
import type { ActorContext, MessageResponse, PaginatedResult, QuestionDto } from '@lokshala/contracts';
import type { Prisma } from '../../generated/prisma';
import { validateQuestionPayload } from '../domain/course.helpers';
import { mapQuestion } from '../domain/mappers';
import { PrismaService } from '../prisma.service';

@Injectable()
export class QuestionBankService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    actor: ActorContext,
    query: { page: number; limit: number; search: string; type: string },
  ): Promise<PaginatedResult<QuestionDto>> {
    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 25));
    const where: Prisma.QuestionWhereInput = {};

    if (!actor.canManageAll) {
      where.authorId = actor.userId;
    }
    if (query.search?.trim()) {
      where.prompt = { contains: query.search.trim(), mode: 'insensitive' };
    }
    if (query.type?.trim() && query.type !== 'all') {
      where.type = query.type.trim();
    }

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.question.findMany({
        where,
        include: { _count: { select: { quizzes: true } } },
        orderBy: { id: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.question.count({ where }),
    ]);

    return { items: rows.map(mapQuestion), total, page, limit };
  }

  async get(actor: ActorContext, id: number): Promise<{ question: QuestionDto }> {
    const row = await this.assertCanManage(actor, id);
    return { question: mapQuestion(row) };
  }

  async create(
    actor: ActorContext,
    input: Parameters<typeof validateQuestionPayload>[0],
  ): Promise<{ question: QuestionDto }> {
    const data = validateQuestionPayload(input);
    const created = await this.prisma.question.create({
      data: { authorId: actor.userId, ...data },
      include: { _count: { select: { quizzes: true } } },
    });
    return { question: mapQuestion(created) };
  }

  async update(
    actor: ActorContext,
    id: number,
    input: Parameters<typeof validateQuestionPayload>[0],
  ): Promise<{ question: QuestionDto }> {
    await this.assertCanManage(actor, id);
    const data = validateQuestionPayload(input);
    const updated = await this.prisma.question.update({
      where: { id },
      data,
      include: { _count: { select: { quizzes: true } } },
    });
    return { question: mapQuestion(updated) };
  }

  async remove(actor: ActorContext, id: number): Promise<MessageResponse> {
    const existing = await this.assertCanManage(actor, id);
    if (existing._count.quizzes > 0) {
      throw DomainException.failedPrecondition(
        `Question is linked to ${existing._count.quizzes} quiz(zes). Detach it before deleting.`,
      );
    }
    await this.prisma.question.delete({ where: { id } });
    return { success: true, message: 'Question deleted.' };
  }

  async assertCanManage(actor: ActorContext, id: number) {
    const row = await this.prisma.question.findUnique({
      where: { id },
      include: { _count: { select: { quizzes: true } } },
    });
    if (!row) throw DomainException.notFound('Question not found.');
    if (!actor.canManageAll && row.authorId !== actor.userId) {
      throw DomainException.permissionDenied('You do not have permission to manage this question.');
    }
    return row;
  }
}
