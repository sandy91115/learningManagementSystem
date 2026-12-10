import { describe, expect, it, vi } from 'vitest';
import { InMemoryCacheAdapter } from '@lokshala/common';
import {
  canActorManageCourse,
  computeEffectivePrice,
  generateUniqueSlug,
  normalizeOptionalHttpUrl,
  slugify,
  validateQuestionPayload,
} from './domain/course.helpers';
import { mapLesson } from './domain/mappers';
import type { IAiProvider } from './domain/ports';
import { HeuristicAiProvider } from './infrastructure/ai/heuristic-ai.provider';
import { CatalogCacheService } from './infrastructure/catalog-cache.service';
import { AiStudioService } from './services/ai-studio.service';

describe('course-service domain rules', () => {
  it('computes effective price accurately across sale windows', () => {
    const now = new Date('2026-12-10T10:00:00Z');
    const past = new Date('2026-12-01T00:00:00Z');
    const future = new Date('2026-12-20T00:00:00Z');

    expect(computeEffectivePrice(4999, null, null, null, now)).toEqual({
      effectivePrice: 4999,
      onSale: false,
    });
    expect(computeEffectivePrice(4999, 2999, past, future, now)).toEqual({
      effectivePrice: 2999,
      onSale: true,
    });
    expect(computeEffectivePrice(4999, 2999, future, null, now)).toEqual({
      effectivePrice: 4999,
      onSale: false,
    });
    expect(computeEffectivePrice(4999, 2999, null, past, now)).toEqual({
      effectivePrice: 4999,
      onSale: false,
    });
    expect(computeEffectivePrice(4999, 5500, null, null, now)).toEqual({
      effectivePrice: 4999,
      onSale: false,
    });
  });

  it('normalizes slugs and resolves collisions sequentially', async () => {
    expect(slugify('NestJS & gRPC: Microservices 101!')).toBe('nestjs-grpc-microservices-101');
    const taken = new Set(['angular-pro', 'angular-pro-2']);
    const slug = await generateUniqueSlug('Angular Pro', 'course', async (c) => taken.has(c));
    expect(slug).toBe('angular-pro-3');
  });

  it('validates question payloads and rejects invalid types or missing options', () => {
    const qSingle = validateQuestionPayload({
      prompt: 'Which protocol runs over HTTP/2?',
      type: 'single',
      options: ['gRPC', 'FTP'],
      correctAnswers: ['gRPC', 'FTP'],
      points: 2,
    });
    expect(qSingle.correctAnswers).toEqual(['gRPC']);
    expect(qSingle.points).toBe(2);

    const qBool = validateQuestionPayload({
      prompt: 'Redis supports TTL expiry.',
      type: 'true_false',
      correctAnswers: [true],
    });
    expect(qBool.type).toBe('boolean');
    expect(qBool.options).toEqual(['True', 'False']);
    expect(qBool.correctAnswers).toEqual(['True']);

    expect(() =>
      validateQuestionPayload({ prompt: 'Bad MCQ', type: 'multiple', options: ['Only one'], correctAnswers: ['Only one'] }),
    ).toThrow('at least 2 options');

    expect(() =>
      validateQuestionPayload({ prompt: 'Bad type', type: 'drag_drop', options: [], correctAnswers: [] }),
    ).toThrow('Invalid question type');
  });

  it('enforces course ownership scoping and safe HTTP(S) URLs', () => {
    expect(canActorManageCourse({ userId: 1, canManageAll: false }, 1, [])).toBe(true);
    expect(canActorManageCourse({ userId: 2, canManageAll: false }, 1, [2, 3])).toBe(true);
    expect(canActorManageCourse({ userId: 9, canManageAll: false }, 1, [2, 3])).toBe(false);
    expect(canActorManageCourse({ userId: 9, canManageAll: true }, 1, [])).toBe(true);

    expect(normalizeOptionalHttpUrl('https://cdn.example/video.mp4', 'videoUrl')).toBe(
      'https://cdn.example/video.mp4',
    );
    expect(() => normalizeOptionalHttpUrl('javascript:alert(1)', 'videoUrl')).toThrow('http(s) URL');
  });

  it('redacts non-preview lesson content on public catalog mappings', () => {
    const now = new Date();
    const base = {
      id: 7,
      sectionId: 2,
      authorId: 1,
      title: 'Private Architecture Deep Dive',
      content: 'Secret lesson body',
      videoUrl: 'https://cdn.example/private.mp4',
      durationMinutes: 18,
      position: 1,
      dripDays: 0,
      availableAt: null,
      isPreview: false,
      status: 'published',
      createdAt: now,
      updatedAt: now,
    };

    const locked = mapLesson(base, true);
    expect(locked.content).toBeNull();
    expect(locked.videoUrl).toBeNull();

    const preview = mapLesson({ ...base, isPreview: true }, true);
    expect(preview.content).toBe('Secret lesson body');
    expect(preview.videoUrl).toBe('https://cdn.example/private.mp4');
  });

  it('invalidates versioned catalog cache cleanly without scanning keys', async () => {
    const cache = new CatalogCacheService(new InMemoryCacheAdapter());
    const loader = vi.fn().mockResolvedValueOnce(['v1']).mockResolvedValueOnce(['v2']);

    expect(await cache.getOrSet('list:all', loader)).toEqual(['v1']);
    expect(await cache.getOrSet('list:all', loader)).toEqual(['v1']);
    expect(loader).toHaveBeenCalledTimes(1);

    await cache.invalidate();
    expect(await cache.getOrSet('list:all', loader)).toEqual(['v2']);
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it('falls back cleanly to HeuristicAiProvider when configured remote provider returns null', async () => {
    const failingRemote: IAiProvider = {
      key: 'openai',
      displayName: 'OpenAI',
      isConfigured: () => true,
      generateOutline: async () => null,
      generateLesson: async () => null,
      generateQuiz: async () => null,
    };
    const studio = new AiStudioService(
      [new HeuristicAiProvider(), failingRemote],
      { configuredProvider: 'openai', model: 'gpt-4o-mini' },
      {} as never,
      {} as never,
      {} as never,
    );

    const outline = await studio.generateOutline({ topic: 'NestJS Microservices', level: 'intermediate', modules: 3 });
    expect(outline.provider).toBe('heuristic');
    expect(outline.sections).toHaveLength(3);
    expect(outline.sections[0].lessons).toHaveLength(3);

    const quiz = await studio.generateQuiz({ topic: 'Redis Caching', count: 4, difficulty: 'beginner' });
    expect(quiz.questions).toHaveLength(4);
  });
});
