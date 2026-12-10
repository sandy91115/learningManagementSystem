import { randomBytes } from 'node:crypto';
import { DomainException } from '@lokshala/common';
import type {
  ActorContext,
  CalendarEventDto,
  CourseDetailDto,
  GradeBand,
  GradebookEvaluationDto,
  GradebookWeights,
  JsonPayload,
  LessonDto,
} from '@lokshala/contracts';

export const DEFAULT_GRADING_SCALE: GradeBand[] = [
  { letter: 'A+', min: 90, gpa: 4.0, color: 'emerald' },
  { letter: 'A', min: 80, gpa: 3.7, color: 'emerald' },
  { letter: 'B', min: 70, gpa: 3.0, color: 'violet' },
  { letter: 'C', min: 60, gpa: 2.0, color: 'amber' },
  { letter: 'D', min: 50, gpa: 1.0, color: 'amber' },
  { letter: 'F', min: 0, gpa: 0.0, color: 'rose' },
];

export const DEFAULT_GRADEBOOK_WEIGHTS: GradebookWeights = {
  lessons: 20,
  quizzes: 50,
  assignments: 30,
};

export interface SnapshotQuestion {
  id: number;
  prompt: string;
  type: string;
  options: string[];
  correctAnswers: (string | number | boolean)[];
  points: number;
  hint: string | null;
  explanation: string | null;
}

export interface QuizAttemptSnapshot {
  title: string;
  description: string | null;
  durationMinutes: number;
  passPercent: number;
  retakeLimit: number;
  instantCheck: boolean;
  negativeMarking: boolean;
  minusForSkip: boolean;
  partialMarking: boolean;
  questionsPerPage: number;
  allowReview: boolean;
  showCorrectAnswers: boolean;
  showExplanations: boolean;
  items: SnapshotQuestion[];
}

export function normalizeActor(actor: ActorContext | undefined): ActorContext {
  if (!actor || !actor.userId) {
    throw DomainException.unauthenticated('Missing authenticated actor context.');
  }
  return { userId: Number(actor.userId), canManageAll: Boolean(actor.canManageAll) };
}

export function canManageCourse(actor: ActorContext, course: CourseDetailDto): boolean {
  if (actor.canManageAll) return true;
  return course.instructorId === actor.userId || (course.coInstructorIds ?? []).includes(actor.userId);
}

export function parseJsonPayload<T>(raw: string | undefined): T {
  if (!raw || !raw.trim()) return {} as T;
  try {
    return JSON.parse(raw) as T;
  } catch {
    throw DomainException.invalidArgument('Malformed JSON payload.');
  }
}

export function toJsonPayload(data: unknown): JsonPayload {
  return {
    json: JSON.stringify(data, (_key, value) => (typeof value === 'bigint' ? Number(value) : value)),
  };
}

export function normalizeOptionalHttpUrl(raw: string | null | undefined, label: string): string | null {
  const value = (raw ?? '').trim();
  if (!value) return null;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('invalid');
    return value.slice(0, 2000);
  } catch {
    throw DomainException.invalidArgument(`${label} must be a valid http(s) URL.`);
  }
}

export function parseOptionalDate(raw: string | null | undefined, label: string): Date | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    throw DomainException.invalidArgument(`${label} must be a valid ISO-8601 date.`);
  }
  return parsed;
}

export function shuffleArray<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function orderedPublishedLessons(course: CourseDetailDto): LessonDto[] {
  return (course.sections ?? []).flatMap((sec) =>
    (sec.lessons ?? []).filter((l) => l.status === 'published'),
  );
}

export function checkLessonUnlock(params: {
  course: CourseDetailDto;
  lesson: LessonDto;
  enrollment: { status: string; createdAt: Date; expiresAt: Date | null; completedAt: Date | null } | null;
  completedLessonIds: Set<number>;
  now?: Date;
}): { allowed: boolean; reason: string; unlocksAt: string | null } {
  const { course, lesson, enrollment, completedLessonIds } = params;
  const now = params.now ?? new Date();

  if (course.offlineCourse) {
    return { allowed: false, reason: 'Offline courses do not have an online lesson player.', unlocksAt: null };
  }
  if (lesson.status !== 'published') {
    return { allowed: false, reason: 'This lesson is not published yet.', unlocksAt: null };
  }
  if (lesson.isPreview) {
    return { allowed: true, reason: '', unlocksAt: null };
  }
  if (!enrollment && !course.requireEnrollment) {
    return { allowed: true, reason: '', unlocksAt: null };
  }
  if (!enrollment || enrollment.status !== 'active') {
    return { allowed: false, reason: 'Enroll in this course to continue.', unlocksAt: null };
  }
  if (course.blockContentAfterExpiry && enrollment.expiresAt && enrollment.expiresAt.getTime() < now.getTime()) {
    return { allowed: false, reason: 'Your course access has expired.', unlocksAt: null };
  }
  if (course.blockAfterCompletion && enrollment.completedAt) {
    return { allowed: false, reason: 'This course is complete. Retake to reopen lessons.', unlocksAt: null };
  }
  if (lesson.dripDays > 0) {
    const unlockAt = new Date(enrollment.createdAt.getTime() + lesson.dripDays * 86_400_000);
    if (unlockAt.getTime() > now.getTime()) {
      return {
        allowed: false,
        reason: `This lesson unlocks on ${unlockAt.toISOString().slice(0, 10)}.`,
        unlocksAt: unlockAt.toISOString(),
      };
    }
  }
  if (lesson.availableAt) {
    const available = new Date(lesson.availableAt);
    if (!Number.isNaN(available.getTime()) && available.getTime() > now.getTime()) {
      return {
        allowed: false,
        reason: `This lesson unlocks on ${available.toISOString().slice(0, 16).replace('T', ' ')} UTC.`,
        unlocksAt: available.toISOString(),
      };
    }
  }
  if (course.sequential) {
    const ordered = orderedPublishedLessons(course);
    for (const item of ordered) {
      if (item.id === lesson.id) break;
      if (!completedLessonIds.has(item.id)) {
        return { allowed: false, reason: 'Complete the previous lessons first.', unlocksAt: null };
      }
    }
  }
  return { allowed: true, reason: '', unlocksAt: null };
}

function normAnswer(val: string | number | boolean): string {
  return String(val).trim().toLowerCase();
}

export function evaluateQuizQuestion(
  question: SnapshotQuestion,
  rawGiven: (string | number | boolean)[],
  partialMarking: boolean,
): { manual: boolean; fraction: number; isCorrect: boolean } {
  const given = rawGiven.map(normAnswer).filter((s) => s.length > 0);
  if (question.type === 'essay') {
    return { manual: true, fraction: 0, isCorrect: false };
  }

  const expected = question.correctAnswers.map(normAnswer).filter((s) => s.length > 0);
  if (expected.length === 0 || given.length === 0) {
    return { manual: false, fraction: 0, isCorrect: false };
  }

  if (question.type === 'single' || question.type === 'boolean') {
    const hit = given[0] === expected[0];
    return { manual: false, fraction: hit ? 1 : 0, isCorrect: hit };
  }

  if (question.type === 'fill_blanks') {
    const matches = expected.some((exp) => exp === given[0]);
    return { manual: false, fraction: matches ? 1 : 0, isCorrect: matches };
  }

  // multiple choice
  const expectedSet = new Set(expected);
  const givenSet = new Set(given);
  let correctHits = 0;
  let wrongHits = 0;
  for (const ans of givenSet) {
    if (expectedSet.has(ans)) correctHits++;
    else wrongHits++;
  }

  if (correctHits === expectedSet.size && wrongHits === 0) {
    return { manual: false, fraction: 1, isCorrect: true };
  }
  if (partialMarking && correctHits > 0) {
    const net = Math.max(0, (correctHits - wrongHits) / expectedSet.size);
    return { manual: false, fraction: net, isCorrect: false };
  }
  return { manual: false, fraction: 0, isCorrect: false };
}

export function scoreQuizAttempt(params: {
  snapshot: QuizAttemptSnapshot;
  answers: Record<string, (string | number | boolean)[]>;
  manualScores?: Record<string, number>;
  expired?: boolean;
}): {
  score: number;
  passed: boolean;
  gradingStatus: 'graded' | 'pending_review';
  earnedPoints: number;
  totalPoints: number;
} {
  const { snapshot, answers, manualScores, expired = false } = params;
  let earned = 0;
  let total = 0;
  let needsManual = false;

  for (const question of snapshot.items) {
    const pts = Math.max(0, Number(question.points) || 1);
    total += pts;
    if (expired) continue;

    const rawGiven = Array.isArray(answers[String(question.id)]) ? answers[String(question.id)] : [];
    const nonEmpty = rawGiven.filter((v) => v !== null && v !== undefined && String(v).trim() !== '');
    const result = evaluateQuizQuestion(question, rawGiven, snapshot.partialMarking);

    if (result.manual) {
      const manualKey = String(question.id);
      if (manualScores && typeof manualScores[manualKey] === 'number' && !Number.isNaN(manualScores[manualKey])) {
        earned += Math.min(pts, Math.max(0, manualScores[manualKey]));
      } else {
        needsManual = true;
      }
      continue;
    }

    if (result.fraction > 0) {
      earned += pts * result.fraction;
    } else if (nonEmpty.length === 0 ? snapshot.minusForSkip : snapshot.negativeMarking) {
      earned -= pts;
    }
  }

  const score = total > 0 ? Math.max(0, Math.min(100, Math.floor((earned / total) * 100))) : 0;
  const gradingStatus = !expired && needsManual ? 'pending_review' : 'graded';
  const passed = !expired && gradingStatus === 'graded' && score >= snapshot.passPercent;
  return { score, passed, gradingStatus, earnedPoints: Math.max(0, earned), totalPoints: total };
}

export function evaluateCourseCompletion(params: {
  assessmentMethod: string;
  passingGrade: number;
  allowFinishButton: boolean;
  finishedManually: boolean;
  publishedLessonIds: number[];
  completedLessonIds: Set<number>;
  publishedQuizIds: number[];
  submittedAttempts: Array<{
    quizId: number;
    score: number | null;
    passed: boolean;
    submittedAt: Date;
    possiblePoints: number;
  }>;
  assignments: Array<{ id: number; passPercent: number }>;
  submissionsByAssignment: Map<number, { grade: number | null }>;
}): { lessonsDone: boolean; assessmentPassed: boolean; complete: boolean } {
  const {
    assessmentMethod,
    passingGrade,
    allowFinishButton,
    finishedManually,
    publishedLessonIds,
    completedLessonIds,
    publishedQuizIds,
    submittedAttempts,
    assignments,
    submissionsByAssignment,
  } = params;

  const lessonsDone =
    publishedLessonIds.length > 0 && publishedLessonIds.every((id) => completedLessonIds.has(id));

  const attemptsByQuiz = new Map<number, typeof submittedAttempts>();
  for (const att of submittedAttempts) {
    const arr = attemptsByQuiz.get(att.quizId) ?? [];
    arr.push(att);
    attemptsByQuiz.set(att.quizId, arr);
  }

  const quizzesDone = publishedQuizIds.every((qid) =>
    (attemptsByQuiz.get(qid) ?? []).some((a) => a.passed),
  );
  const passedQuizCount = publishedQuizIds.filter((qid) =>
    (attemptsByQuiz.get(qid) ?? []).some((a) => a.passed),
  ).length;

  const latestAttempts = publishedQuizIds
    .map((qid) =>
      [...(attemptsByQuiz.get(qid) ?? [])].sort(
        (a, b) => b.submittedAt.getTime() - a.submittedAt.getTime(),
      )[0],
    )
    .filter((a): a is NonNullable<typeof a> => Boolean(a));

  let totalQuestionPts = 0;
  let earnedQuestionPts = 0;
  for (const att of latestAttempts) {
    totalQuestionPts += att.possiblePoints;
    earnedQuestionPts += Math.floor((att.possiblePoints * (att.score ?? 0)) / 100);
  }

  const assignmentsDone = assignments.every((a) => {
    const sub = submissionsByAssignment.get(a.id);
    return sub !== undefined && sub.grade !== null && sub.grade >= a.passPercent;
  });

  let assessmentPassed: boolean;
  switch (assessmentMethod) {
    case 'lessons':
      assessmentPassed = lessonsDone;
      break;
    case 'final_quiz': {
      const lastQuizId = publishedQuizIds[publishedQuizIds.length - 1];
      assessmentPassed =
        !lastQuizId || (attemptsByQuiz.get(lastQuizId) ?? []).some((a) => a.passed);
      break;
    }
    case 'all_quizzes':
      assessmentPassed = quizzesDone;
      break;
    case 'passed_quizzes':
      assessmentPassed =
        publishedQuizIds.length === 0 ||
        Math.floor((passedQuizCount / publishedQuizIds.length) * 100) >= passingGrade;
      break;
    case 'questions':
      assessmentPassed =
        publishedQuizIds.length === 0 ||
        (totalQuestionPts > 0 && Math.floor((earnedQuestionPts / totalQuestionPts) * 100) >= passingGrade);
      break;
    case 'quiz_grade': {
      const avg =
        latestAttempts.length > 0
          ? latestAttempts.reduce((acc, a) => acc + (a.score ?? 0), 0) / latestAttempts.length
          : 0;
      assessmentPassed =
        publishedQuizIds.length === 0 || (latestAttempts.length > 0 && Math.floor(avg) >= passingGrade);
      break;
    }
    default:
      assessmentPassed = quizzesDone && assignmentsDone;
      break;
  }

  const complete =
    publishedLessonIds.length > 0 &&
    lessonsDone &&
    (assessmentPassed || (allowFinishButton && finishedManually));

  return { lessonsDone, assessmentPassed, complete };
}

export function evaluateGradebookRow(params: {
  totalLessons: number;
  completedLessons: number;
  publishedQuizIds: number[];
  gradedAttempts: Array<{ quizId: number; score: number | null }>;
  assignmentIds: number[];
  submissions: Array<{ assignmentId: number; grade: number | null }>;
  weights?: GradebookWeights;
  scale?: GradeBand[];
}): GradebookEvaluationDto {
  const weights = params.weights ?? DEFAULT_GRADEBOOK_WEIGHTS;
  const scale = [...(params.scale?.length ? params.scale : DEFAULT_GRADING_SCALE)].sort(
    (a, b) => b.min - a.min,
  );

  const lessonPercent =
    params.totalLessons > 0
      ? Math.min(100, Math.round((params.completedLessons / params.totalLessons) * 100))
      : 0;

  let quizPercent: number | null = null;
  if (params.publishedQuizIds.length > 0) {
    const sumBest = params.publishedQuizIds.reduce((sum, qid) => {
      const best = params.gradedAttempts
        .filter((a) => a.quizId === qid && a.score !== null)
        .reduce((max, a) => Math.max(max, a.score ?? 0), 0);
      return sum + best;
    }, 0);
    quizPercent = Math.round(sumBest / params.publishedQuizIds.length);
  }

  let assignmentPercent: number | null = null;
  if (params.assignmentIds.length > 0) {
    const byId = new Map(params.submissions.map((s) => [s.assignmentId, s.grade ?? 0]));
    const sumGrades = params.assignmentIds.reduce((sum, aid) => sum + (byId.get(aid) ?? 0), 0);
    assignmentPercent = Math.round(sumGrades / params.assignmentIds.length);
  }

  let weightedSum = 0;
  let activeWeight = 0;
  if (params.totalLessons > 0 && weights.lessons > 0) {
    weightedSum += lessonPercent * weights.lessons;
    activeWeight += weights.lessons;
  }
  if (quizPercent !== null && weights.quizzes > 0) {
    weightedSum += quizPercent * weights.quizzes;
    activeWeight += weights.quizzes;
  }
  if (assignmentPercent !== null && weights.assignments > 0) {
    weightedSum += assignmentPercent * weights.assignments;
    activeWeight += weights.assignments;
  }

  const finalScore = activeWeight > 0 ? Math.round(weightedSum / activeWeight) : lessonPercent;
  const band = scale.find((b) => finalScore >= b.min) ?? {
    letter: 'F',
    min: 0,
    gpa: 0.0,
    color: 'rose',
  };

  return {
    lessonPercent,
    quizPercent,
    assignmentPercent,
    finalScore,
    letter: band.letter,
    gpa: band.gpa,
    color: band.color,
  };
}

export function resolveMeetingJoinUrl(provider: string, rawJoinUrl: string | undefined, courseSlug: string): string {
  const cleanProvider = provider.trim().toLowerCase();
  const provided = normalizeOptionalHttpUrl(rawJoinUrl, 'joinUrl');
  if (provided) return provided;
  if (cleanProvider === 'jitsi') {
    const token = randomBytes(5).toString('hex');
    const safeSlug = courseSlug.replace(/[^a-z0-9-]/gi, '').slice(0, 32) || 'class';
    return `https://meet.jit.si/lokshala-${safeSlug}-${token}`;
  }
  throw DomainException.invalidArgument('joinUrl is required for manual, zoom, and google_meet sessions.');
}

function escapeIcs(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function formatIcsUtc(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

export function buildIcsCalendar(events: CalendarEventDto[], stamp = new Date()): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Lokshala LMS//Learning Calendar//EN',
    'CALSCALE:GREGORIAN',
  ];
  const dtStamp = formatIcsUtc(stamp);
  for (const event of events) {
    const start = new Date(event.startsAt);
    const end = new Date(start.getTime() + Math.max(15, event.durationMinutes || 30) * 60_000);
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${event.uid}@lokshala-lms`);
    lines.push(`DTSTAMP:${dtStamp}`);
    lines.push(`DTSTART:${formatIcsUtc(start)}`);
    lines.push(`DTEND:${formatIcsUtc(end)}`);
    lines.push(`SUMMARY:${escapeIcs(`${event.title} — ${event.courseTitle}`)}`);
    lines.push(`DESCRIPTION:${escapeIcs(`${event.label}${event.url ? ` (${event.url})` : ''}`)}`);
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}
