import { Inject, Injectable } from '@nestjs/common';
import { DomainException } from '@lokshala/common';
import type {
  ActorContext,
  AiStudioStatusDto,
  CourseDetailDto,
  CourseLevel,
  GeneratedLessonDto,
  GeneratedOutlineDto,
  GeneratedQuizDto,
  LessonDto,
  QuizDto,
} from '@lokshala/contracts';
import { COURSE_TOKENS } from '../course.tokens';
import { VALID_COURSE_LEVELS, validateQuestionPayload } from '../domain/course.helpers';
import { courseDetailInclude, mapCourseDetail, mapLesson, mapQuiz } from '../domain/mappers';
import type { AiRuntimeConfig, IAiProvider } from '../domain/ports';
import { CatalogCacheService } from '../infrastructure/catalog-cache.service';
import { PrismaService } from '../prisma.service';
import { CourseService } from './course.service';

@Injectable()
export class AiStudioService {
  private readonly providerMap: Map<string, IAiProvider>;

  constructor(
    @Inject(COURSE_TOKENS.AI_PROVIDERS) providers: IAiProvider[],
    @Inject(COURSE_TOKENS.AI_CONFIG) private readonly config: AiRuntimeConfig,
    private readonly prisma: PrismaService,
    private readonly courseService: CourseService,
    private readonly catalogCache: CatalogCacheService,
  ) {
    this.providerMap = new Map(providers.map((p) => [p.key, p]));
  }

  getStatus(): AiStudioStatusDto {
    const active = this.resolveActiveProvider();
    return {
      configuredProvider: this.config.configuredProvider,
      activeProvider: active.key,
      model: this.config.model || (active.key === 'heuristic' ? 'deterministic-v1' : 'default'),
      providers: [...this.providerMap.values()].map((p) => ({
        key: p.key,
        name: p.displayName,
        configured: p.isConfigured(),
      })),
    };
  }

  async generateOutline(input: {
    topic?: string;
    level?: string;
    modules?: number;
    audience?: string;
  }): Promise<GeneratedOutlineDto> {
    const topic = String(input.topic ?? '').trim();
    if (topic.length < 3) {
      throw DomainException.invalidArgument('Provide a topic (at least 3 characters).');
    }
    const level = (
      VALID_COURSE_LEVELS.has(String(input.level ?? 'beginner').toLowerCase())
        ? String(input.level ?? 'beginner').toLowerCase()
        : 'beginner'
    ) as CourseLevel;
    const modules = Math.max(2, Math.min(8, Math.trunc(Number(input.modules ?? 4)) || 4));
    const audience = String(input.audience ?? '').trim().slice(0, 200);

    const active = this.resolveActiveProvider();
    const generated = await active.generateOutline({ topic, level, modules, audience });
    if (generated) return generated;
    return (await this.fallbackProvider().generateOutline({ topic, level, modules, audience }))!;
  }

  async createCourseFromOutline(
    actor: ActorContext,
    outline: GeneratedOutlineDto,
  ): Promise<{ course: CourseDetailDto }> {
    const title = String(outline?.title ?? '').trim().slice(0, 180);
    const summary = String(outline?.summary ?? '').trim().slice(0, 1000);
    if (!title || !summary) {
      throw DomainException.invalidArgument('Outline must contain title and summary.');
    }
    const slug = await this.courseService.uniqueCourseSlug(title);
    const level = VALID_COURSE_LEVELS.has(outline.level) ? outline.level : 'beginner';
    const sections = Array.isArray(outline.sections) ? outline.sections.slice(0, 12) : [];

    const created = await this.prisma.$transaction(async (tx) => {
      const course = await tx.course.create({
        data: {
          instructorId: actor.userId,
          title,
          slug,
          summary,
          description: outline.description || null,
          level,
          status: 'draft',
          targetAudience: outline.targetAudience || null,
          requirements: outline.requirements || null,
          keyFeatures: outline.keyFeatures || null,
        },
      });

      for (let sIdx = 0; sIdx < sections.length; sIdx++) {
        const sec = sections[sIdx];
        if (!sec?.title?.trim()) continue;
        const createdSec = await tx.section.create({
          data: { courseId: course.id, title: sec.title.trim().slice(0, 180), position: sIdx },
        });
        const lessons = Array.isArray(sec.lessons) ? sec.lessons.slice(0, 20) : [];
        for (let lIdx = 0; lIdx < lessons.length; lIdx++) {
          const l = lessons[lIdx];
          if (!l?.title?.trim()) continue;
          await tx.lesson.create({
            data: {
              sectionId: createdSec.id,
              authorId: actor.userId,
              title: l.title.trim().slice(0, 180),
              content: l.summary || null,
              durationMinutes: Math.max(1, Math.min(180, Number(l.durationMinutes) || 12)),
              position: lIdx,
              isPreview: sIdx === 0 && lIdx === 0,
              status: 'draft',
            },
          });
        }
      }

      return tx.course.findUniqueOrThrow({ where: { id: course.id }, include: courseDetailInclude });
    });

    await this.catalogCache.invalidate();
    return { course: mapCourseDetail(created, false) };
  }

  async generateLesson(input: {
    title?: string;
    objectives?: string;
    tone?: string;
  }): Promise<GeneratedLessonDto> {
    const title = String(input.title ?? '').trim();
    if (title.length < 3) {
      throw DomainException.invalidArgument('Provide a lesson title (at least 3 characters).');
    }
    const objectives = String(input.objectives ?? '').trim().slice(0, 1000);
    const tone = String(input.tone ?? 'practical').trim().slice(0, 40) || 'practical';

    const active = this.resolveActiveProvider();
    const generated = await active.generateLesson({ title, objectives, tone });
    if (generated) return generated;
    return (await this.fallbackProvider().generateLesson({ title, objectives, tone }))!;
  }

  async saveGeneratedLesson(
    actor: ActorContext,
    input: { title: string; content: string; durationMinutes?: number; sectionId?: number | null },
  ): Promise<{ lesson: LessonDto }> {
    const title = String(input.title ?? '').trim().slice(0, 180);
    if (!title) throw DomainException.invalidArgument('Lesson title is required.');

    let sectionId: number | null = null;
    if (input.sectionId) {
      const section = await this.prisma.section.findUnique({ where: { id: Number(input.sectionId) } });
      if (!section) throw DomainException.notFound('Target section not found.');
      await this.courseService.assertCanManageCourse(actor, section.courseId);
      sectionId = section.id;
    }

    const lesson = await this.prisma.lesson.create({
      data: {
        sectionId,
        authorId: actor.userId,
        title,
        content: String(input.content ?? '').slice(0, 100_000),
        durationMinutes: Math.max(1, Math.min(180, Number(input.durationMinutes) || 15)),
        status: 'draft',
      },
      include: {
        section: { select: { title: true, courseId: true, course: { select: { title: true } } } },
        mediaAssets: true,
      },
    });
    if (sectionId) await this.catalogCache.invalidate();
    return { lesson: mapLesson(lesson, false) };
  }

  async generateQuiz(input: {
    topic?: string;
    count?: number;
    difficulty?: string;
  }): Promise<GeneratedQuizDto> {
    const topic = String(input.topic ?? '').trim();
    if (topic.length < 3) {
      throw DomainException.invalidArgument('Provide a quiz topic (at least 3 characters).');
    }
    const count = Math.max(1, Math.min(15, Math.trunc(Number(input.count ?? 5)) || 5));
    const difficulty = String(input.difficulty ?? 'intermediate').trim().slice(0, 30) || 'intermediate';

    const active = this.resolveActiveProvider();
    const generated = await active.generateQuiz({ topic, count, difficulty });
    if (generated) return generated;
    return (await this.fallbackProvider().generateQuiz({ topic, count, difficulty }))!;
  }

  async saveGeneratedQuiz(
    actor: ActorContext,
    input: GeneratedQuizDto & { courseId?: number | null },
  ): Promise<{ quiz: QuizDto }> {
    const title = String(input?.title ?? '').trim().slice(0, 180);
    if (!title || !Array.isArray(input?.questions) || input.questions.length === 0) {
      throw DomainException.invalidArgument('Generated quiz must include a title and at least one question.');
    }

    let courseId: number | null = null;
    if (input.courseId) {
      await this.courseService.assertCanManageCourse(actor, Number(input.courseId));
      courseId = Number(input.courseId);
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const qIds: number[] = [];
      for (const raw of input.questions.slice(0, 20)) {
        const validated = validateQuestionPayload(raw);
        const q = await tx.question.create({ data: { authorId: actor.userId, ...validated } });
        qIds.push(q.id);
      }
      return tx.quiz.create({
        data: {
          courseId,
          authorId: actor.userId,
          title,
          description: input.description || null,
          status: 'draft',
          passPercent: Math.max(1, Math.min(100, Number(input.passPercent) || 70)),
          durationMinutes: Math.max(5, Math.min(180, Number(input.durationMinutes) || 10)),
          questions: {
            createMany: { data: qIds.map((questionId) => ({ questionId })), skipDuplicates: true },
          },
        },
        include: { course: { select: { title: true } }, questions: { include: { question: true } } },
      });
    });

    if (courseId) await this.catalogCache.invalidate();
    return { quiz: mapQuiz(created) };
  }

  private resolveActiveProvider(): IAiProvider {
    const preferred = this.providerMap.get(this.config.configuredProvider.toLowerCase());
    if (preferred && preferred.isConfigured()) {
      return preferred;
    }
    return this.fallbackProvider();
  }

  private fallbackProvider(): IAiProvider {
    const heuristic = this.providerMap.get('heuristic');
    if (!heuristic) throw DomainException.unavailable('Heuristic AI provider is not registered.');
    return heuristic;
  }
}
