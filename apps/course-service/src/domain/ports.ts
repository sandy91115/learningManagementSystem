import type { CourseLevel, GeneratedLessonDto, GeneratedOutlineDto, GeneratedQuizDto } from '@lokshala/contracts';

export interface AiRuntimeConfig {
  configuredProvider: string;
  model: string;
}

export interface OutlinePromptInput {
  topic: string;
  level: CourseLevel;
  modules: number;
  audience: string;
}

export interface LessonPromptInput {
  title: string;
  objectives: string;
  tone: string;
}

export interface QuizPromptInput {
  topic: string;
  count: number;
  difficulty: string;
}

/**
 * Open/Closed strategy port for AI Studio generators.
 * Register new providers via COURSE_TOKENS.AI_PROVIDERS without altering AiStudioService.
 */
export interface IAiProvider {
  readonly key: string;
  readonly displayName: string;
  isConfigured(): boolean;
  generateOutline(input: OutlinePromptInput): Promise<GeneratedOutlineDto | null>;
  generateLesson(input: LessonPromptInput): Promise<GeneratedLessonDto | null>;
  generateQuiz(input: QuizPromptInput): Promise<GeneratedQuizDto | null>;
}
