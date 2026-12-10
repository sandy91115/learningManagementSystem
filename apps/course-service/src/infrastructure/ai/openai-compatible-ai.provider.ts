import type {
  GeneratedLessonDto,
  GeneratedOutlineDto,
  GeneratedQuizDto,
} from '@lokshala/contracts';
import { normalizeQuestionType } from '../../domain/course.helpers';
import type {
  IAiProvider,
  LessonPromptInput,
  OutlinePromptInput,
  QuizPromptInput,
} from '../../domain/ports';

export interface OpenAiCompatibleOptions {
  key: 'openai' | 'gemini';
  displayName: string;
  endpointUrl: string;
  apiKey: string;
  model: string;
}

export class OpenAiCompatibleAiProvider implements IAiProvider {
  readonly key: string;
  readonly displayName: string;

  constructor(private readonly options: OpenAiCompatibleOptions) {
    this.key = options.key;
    this.displayName = options.displayName;
  }

  isConfigured(): boolean {
    return Boolean(this.options.apiKey.trim());
  }

  async generateOutline(input: OutlinePromptInput): Promise<GeneratedOutlineDto | null> {
    const prompt =
      `Create a JSON course outline for topic "${input.topic}" at ${input.level} level ` +
      `${input.audience ? `for ${input.audience} ` : ''}with ${input.modules} modules and 3 lessons per module. ` +
      `Return valid JSON matching: { "title": string, "summary": string, "description": string, ` +
      `"targetAudience": string, "requirements": string, "keyFeatures": string, ` +
      `"sections": [{ "title": string, "lessons": [{ "title": string, "durationMinutes": number, "summary": string }] }] }.`;

    const raw = await this.completeJson<Partial<GeneratedOutlineDto>>(prompt);
    if (!raw?.title || !Array.isArray(raw.sections) || raw.sections.length === 0) {
      return null;
    }

    return {
      provider: this.key,
      title: String(raw.title).slice(0, 180),
      summary: String(raw.summary ?? `Structured ${input.level} course on ${input.topic}.`),
      description: String(raw.description ?? ''),
      level: input.level,
      targetAudience: String(raw.targetAudience ?? ''),
      requirements: String(raw.requirements ?? ''),
      keyFeatures: String(raw.keyFeatures ?? ''),
      sections: raw.sections.slice(0, 8).map((sec, idx) => ({
        title: String(sec?.title ?? `Module ${idx + 1}`).slice(0, 180),
        lessons: Array.isArray(sec?.lessons)
          ? sec.lessons.slice(0, 10).map((l, lIdx) => ({
              title: String(l?.title ?? `Lesson ${lIdx + 1}`).slice(0, 180),
              durationMinutes: Math.max(5, Math.min(180, Number(l?.durationMinutes) || 15)),
              summary: String(l?.summary ?? ''),
            }))
          : [],
      })),
    };
  }

  async generateLesson(input: LessonPromptInput): Promise<GeneratedLessonDto | null> {
    const prompt =
      `Write a structured LMS lesson titled "${input.title}" in a ${input.tone} tone. ` +
      `Objectives: ${input.objectives || 'Core concepts and applied exercise'}. ` +
      `Return valid JSON: { "title": string, "durationMinutes": number, "content": string (markdown) }.`;

    const raw = await this.completeJson<Partial<GeneratedLessonDto>>(prompt);
    if (!raw?.content) return null;

    return {
      provider: this.key,
      title: String(raw.title ?? input.title).slice(0, 180),
      durationMinutes: Math.max(5, Math.min(180, Number(raw.durationMinutes) || 15)),
      content: String(raw.content),
    };
  }

  async generateQuiz(input: QuizPromptInput): Promise<GeneratedQuizDto | null> {
    const prompt =
      `Create a ${input.count}-question ${input.difficulty} LMS quiz on "${input.topic}". ` +
      `Use question types from: single, multiple, boolean. ` +
      `Return valid JSON: { "title": string, "description": string, "passPercent": number, "durationMinutes": number, ` +
      `"questions": [{ "prompt": string, "type": "single"|"multiple"|"boolean", "options": string[], "correctAnswers": string[], "hint": string, "explanation": string, "points": number }] }.`;

    const raw = await this.completeJson<Partial<GeneratedQuizDto>>(prompt);
    if (!Array.isArray(raw?.questions) || raw.questions.length === 0) return null;

    return {
      provider: this.key,
      title: String(raw.title ?? `${input.topic} Quiz`).slice(0, 180),
      description: String(raw.description ?? ''),
      passPercent: Math.max(1, Math.min(100, Number(raw.passPercent) || 70)),
      durationMinutes: Math.max(5, Math.min(180, Number(raw.durationMinutes) || input.count * 2)),
      questions: raw.questions.slice(0, 15).map((q) => ({
        prompt: String(q.prompt ?? '').trim(),
        type: normalizeQuestionType(q.type),
        options: Array.isArray(q.options) ? q.options.map(String) : ['True', 'False'],
        correctAnswers: Array.isArray(q.correctAnswers) ? q.correctAnswers : [],
        hint: String(q.hint ?? ''),
        explanation: String(q.explanation ?? ''),
        points: Math.max(1, Math.min(100, Number(q.points) || 1)),
      })).filter((q) => q.prompt.length > 0 && q.correctAnswers.length > 0),
    };
  }

  private async completeJson<T>(userPrompt: string): Promise<T | null> {
    if (!this.isConfigured()) return null;
    try {
      const response = await fetch(this.options.endpointUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.options.apiKey}`,
        },
        body: JSON.stringify({
          model: this.options.model,
          temperature: 0.4,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: 'You are an expert LMS instructional designer. Always reply with strictly valid JSON only.' },
            { role: 'user', content: userPrompt },
          ],
        }),
        signal: AbortSignal.timeout(25_000),
      });

      if (!response.ok) return null;
      const body = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const text = body.choices?.[0]?.message?.content?.trim();
      if (!text) return null;
      const unwrapped = text.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      return JSON.parse(unwrapped) as T;
    } catch {
      return null;
    }
  }
}
