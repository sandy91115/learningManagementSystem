import { DomainException } from '@lokshala/common';
import type {
  ActorContext,
  CourseFaqItem,
  JsonPayload,
  MediaKind,
  QuestionType,
} from '@lokshala/contracts';

export const VALID_COURSE_LEVELS = new Set(['beginner', 'intermediate', 'advanced']);
export const VALID_COURSE_STATUSES = new Set(['draft', 'published', 'archived']);
export const VALID_CONTENT_STATUSES = new Set(['draft', 'published']);
export const VALID_QUESTION_TYPES = new Set<QuestionType>([
  'single',
  'multiple',
  'boolean',
  'fill_blanks',
  'essay',
]);
export const VALID_MEDIA_KINDS = new Set<MediaKind>([
  'image',
  'video',
  'audio',
  'document',
  'archive',
]);

export function slugify(raw: string, fallback = 'item'): string {
  const cleaned = raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 140);
  return cleaned || fallback;
}

export async function generateUniqueSlug(
  baseInput: string,
  fallback: string,
  exists: (candidate: string) => Promise<boolean>,
): Promise<string> {
  const base = slugify(baseInput, fallback);
  let candidate = base;
  let counter = 2;
  while (await exists(candidate)) {
    candidate = `${base.slice(0, 132)}-${counter++}`;
  }
  return candidate;
}

export function computeEffectivePrice(
  price: number,
  salePrice: number | null,
  saleStartsAt: Date | null,
  saleEndsAt: Date | null,
  now = new Date(),
): { effectivePrice: number; onSale: boolean } {
  const safePrice = Math.max(0, Math.trunc(price));
  if (salePrice === null || salePrice === undefined || salePrice < 0 || salePrice >= safePrice) {
    return { effectivePrice: safePrice, onSale: false };
  }
  if (saleStartsAt && now.getTime() < saleStartsAt.getTime()) {
    return { effectivePrice: safePrice, onSale: false };
  }
  if (saleEndsAt && now.getTime() > saleEndsAt.getTime()) {
    return { effectivePrice: safePrice, onSale: false };
  }
  return { effectivePrice: Math.trunc(salePrice), onSale: true };
}

export function parseOptionalDate(raw: string | null | undefined, label: string): Date | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    throw DomainException.invalidArgument(`${label} must be a valid ISO-8601 date string.`);
  }
  return parsed;
}

export function normalizeOptionalHttpUrl(raw: string | null | undefined, label: string): string | null {
  const value = (raw ?? '').trim();
  if (!value) return null;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('bad protocol');
    }
    return value.slice(0, 2000);
  } catch {
    throw DomainException.invalidArgument(`${label} must be a valid http(s) URL.`);
  }
}

export function normalizeFaqs(raw: unknown): CourseFaqItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      const obj = item as { question?: unknown; answer?: unknown };
      return {
        question: String(obj?.question ?? '').trim().slice(0, 400),
        answer: String(obj?.answer ?? '').trim().slice(0, 4000),
      };
    })
    .filter((item) => item.question.length > 0 && item.answer.length > 0)
    .slice(0, 30);
}

export function normalizeQuestionType(raw: string | undefined): QuestionType {
  const value = (raw ?? 'single').trim().toLowerCase();
  if (value === 'multi') return 'multiple';
  if (value === 'true_false') return 'boolean';
  if (VALID_QUESTION_TYPES.has(value as QuestionType)) {
    return value as QuestionType;
  }
  throw DomainException.invalidArgument(
    `Invalid question type "${raw}". Allowed: single, multiple, boolean, fill_blanks, essay.`,
  );
}

export function validateQuestionPayload(input: {
  prompt?: string;
  type?: string;
  options?: unknown;
  correctAnswers?: unknown;
  hint?: string | null;
  explanation?: string | null;
  points?: number;
}): {
  prompt: string;
  type: QuestionType;
  options: string[];
  correctAnswers: (string | number | boolean)[];
  hint: string | null;
  explanation: string | null;
  points: number;
} {
  const prompt = String(input.prompt ?? '').trim();
  if (!prompt || prompt.length > 4000) {
    throw DomainException.invalidArgument('Question prompt is required (max 4000 chars).');
  }

  const type = normalizeQuestionType(input.type);
  const rawOptions = Array.isArray(input.options)
    ? input.options.map((o) => String(o ?? '').trim()).filter(Boolean).slice(0, 8)
    : [];
  const rawAnswers = Array.isArray(input.correctAnswers)
    ? (input.correctAnswers.filter(
        (a) => typeof a === 'string' || typeof a === 'number' || typeof a === 'boolean',
      ) as (string | number | boolean)[])
    : [];

  let options = rawOptions;
  let correctAnswers = rawAnswers;

  if (type === 'single' || type === 'multiple') {
    if (options.length < 2) {
      throw DomainException.invalidArgument('Choice questions require at least 2 options.');
    }
    if (correctAnswers.length === 0) {
      throw DomainException.invalidArgument('Provide at least one correct answer.');
    }
    if (type === 'single') {
      correctAnswers = [correctAnswers[0]];
    }
  } else if (type === 'boolean') {
    options = options.length === 2 ? options : ['True', 'False'];
    const first = String(correctAnswers[0] ?? 'true').toLowerCase();
    correctAnswers = [first === 'true' || first === '0' || first === options[0].toLowerCase() ? options[0] : options[1]];
  } else if (type === 'fill_blanks') {
    const cleaned = correctAnswers.map((a) => String(a).trim()).filter(Boolean);
    if (cleaned.length === 0) {
      throw DomainException.invalidArgument('Fill-in-the-blanks questions require at least one expected answer.');
    }
    options = [];
    correctAnswers = cleaned;
  } else {
    // essay
    options = [];
    correctAnswers = correctAnswers.map((a) => String(a).trim()).filter(Boolean);
  }

  const points = Math.min(100, Math.max(1, Math.trunc(Number(input.points ?? 1)) || 1));

  return {
    prompt,
    type,
    options,
    correctAnswers,
    hint: input.hint ? String(input.hint).trim().slice(0, 4000) : null,
    explanation: input.explanation ? String(input.explanation).trim().slice(0, 4000) : null,
    points,
  };
}

export function canActorManageCourse(
  actor: ActorContext,
  instructorId: number,
  coInstructorIds: number[],
): boolean {
  if (actor.canManageAll) return true;
  return instructorId === actor.userId || coInstructorIds.includes(actor.userId);
}

export function normalizeActor(actor: ActorContext | undefined): ActorContext {
  if (!actor || !actor.userId) {
    throw DomainException.unauthenticated('Missing authenticated actor context.');
  }
  return { userId: Number(actor.userId), canManageAll: Boolean(actor.canManageAll) };
}

export function parseJsonPayload<T>(raw: string | undefined): T {
  if (!raw || !raw.trim()) {
    return {} as T;
  }
  try {
    return JSON.parse(raw) as T;
  } catch {
    throw DomainException.invalidArgument('Malformed JSON request payload.');
  }
}

export function toJsonPayload(data: unknown): JsonPayload {
  return {
    json: JSON.stringify(data, (_key, value) => (typeof value === 'bigint' ? Number(value) : value)),
  };
}
