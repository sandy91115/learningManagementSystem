import { describe, expect, it } from 'vitest';
import type { CourseDetailDto, LessonDto } from '@lokshala/contracts';
import {
  buildIcsCalendar,
  checkLessonUnlock,
  evaluateCourseCompletion,
  evaluateGradebookRow,
  resolveMeetingJoinUrl,
  scoreQuizAttempt,
  type QuizAttemptSnapshot,
} from './domain/learning.helpers';

describe('learning-service grading, completion & unlock rules', () => {
  const baseSnapshot: QuizAttemptSnapshot = {
    title: 'Microservices Exam',
    description: null,
    durationMinutes: 15,
    passPercent: 70,
    retakeLimit: 2,
    instantCheck: true,
    negativeMarking: false,
    minusForSkip: false,
    partialMarking: true,
    questionsPerPage: 1,
    allowReview: true,
    showCorrectAnswers: true,
    showExplanations: true,
    items: [
      { id: 1, prompt: 'HTTP/2 RPC?', type: 'single', options: ['gRPC', 'FTP'], correctAnswers: ['gRPC'], points: 2, hint: null, explanation: null },
      { id: 2, prompt: 'Select caches', type: 'multiple', options: ['Redis', 'Memcached', 'SMTP'], correctAnswers: ['Redis', 'Memcached'], points: 2, hint: null, explanation: null },
      { id: 3, prompt: 'Boolean check', type: 'boolean', options: ['True', 'False'], correctAnswers: ['True'], points: 1, hint: null, explanation: null },
    ],
  };

  it('scores partial marking for multiple-choice and applies negative/skip penalties when enabled', () => {
    // 2 (single) + 1 (half of 2-pt multi) + 1 (bool) = 4/5 = 80%
    const res = scoreQuizAttempt({
      snapshot: baseSnapshot,
      answers: { '1': ['gRPC'], '2': ['Redis'], '3': ['true'] },
    });
    expect(res).toMatchObject({ score: 80, passed: true, gradingStatus: 'graded' });

    const strict = scoreQuizAttempt({
      snapshot: { ...baseSnapshot, partialMarking: false, negativeMarking: true, minusForSkip: true },
      answers: { '1': ['FTP'], '2': ['Redis', 'Memcached'], '3': [] },
    });
    // -2 + 2 - 1 = -1 -> floored at 0%
    expect(strict).toMatchObject({ score: 0, passed: false });
  });

  it('marks attempts containing essay questions as pending_review until manually scored', () => {
    const withEssay: QuizAttemptSnapshot = {
      ...baseSnapshot,
      items: [
        baseSnapshot.items[0],
        { id: 9, prompt: 'Explain Saga pattern', type: 'essay', options: [], correctAnswers: [], points: 3, hint: null, explanation: null },
      ],
    };

    const pending = scoreQuizAttempt({
      snapshot: withEssay,
      answers: { '1': ['gRPC'], '9': ['Use compensating transactions over RabbitMQ.'] },
    });
    expect(pending.gradingStatus).toBe('pending_review');
    expect(pending.passed).toBe(false);

    const finalized = scoreQuizAttempt({
      snapshot: withEssay,
      answers: { '1': ['gRPC'], '9': ['Use compensating transactions over RabbitMQ.'] },
      manualScores: { '9': 2.5 },
    });
    // (2 + 2.5) / 5 = 90%
    expect(finalized).toMatchObject({ score: 90, passed: true, gradingStatus: 'graded' });
  });

  it('enforces drip schedule and sequential lock while honoring preview flag', () => {
    const l1 = { id: 10, status: 'published', isPreview: false, dripDays: 0, availableAt: null } as LessonDto;
    const l2 = { id: 11, status: 'published', isPreview: false, dripDays: 5, availableAt: null } as LessonDto;
    const course = {
      offlineCourse: false,
      requireEnrollment: true,
      blockContentAfterExpiry: true,
      blockAfterCompletion: false,
      sequential: true,
      sections: [{ id: 1, courseId: 1, title: 'S1', position: 0, lessons: [l1, l2], createdAt: '', updatedAt: '' }],
    } as CourseDetailDto;
    const enrolledAt = new Date('2026-12-01T00:00:00Z');
    const enrollment = { status: 'active', createdAt: enrolledAt, expiresAt: null, completedAt: null };

    // Blocked by drip on day 2
    expect(
      checkLessonUnlock({ course, lesson: l2, enrollment, completedLessonIds: new Set([10]), now: new Date('2026-12-03T00:00:00Z') }).allowed,
    ).toBe(false);

    // Blocked by sequential on day 7 if l1 incomplete
    expect(
      checkLessonUnlock({ course, lesson: l2, enrollment, completedLessonIds: new Set(), now: new Date('2026-12-08T00:00:00Z') }).reason,
    ).toContain('previous lessons');

    // Allowed once l1 completed and drip passed
    expect(
      checkLessonUnlock({ course, lesson: l2, enrollment, completedLessonIds: new Set([10]), now: new Date('2026-12-08T00:00:00Z') }).allowed,
    ).toBe(true);
  });

  it('evaluates weighted gradebook ignoring absent component categories', () => {
    // 100% lessons (w=20), 80% quizzes (w=50), no assignments -> (2000 + 4000) / 70 = 86 (A)
    const row = evaluateGradebookRow({
      totalLessons: 5,
      completedLessons: 5,
      publishedQuizIds: [1],
      gradedAttempts: [{ quizId: 1, score: 60 }, { quizId: 1, score: 80 }],
      assignmentIds: [],
      submissions: [],
    });
    expect(row).toMatchObject({ lessonPercent: 100, quizPercent: 80, assignmentPercent: null, finalScore: 86, letter: 'A', gpa: 3.7 });
  });

  it('evaluates course completion across assessment methods and manual finish button', () => {
    const res = evaluateCourseCompletion({
      assessmentMethod: 'all_requirements',
      passingGrade: 70,
      allowFinishButton: false,
      finishedManually: false,
      publishedLessonIds: [1, 2],
      completedLessonIds: new Set([1, 2]),
      publishedQuizIds: [10],
      submittedAttempts: [{ quizId: 10, score: 85, passed: true, submittedAt: new Date(), possiblePoints: 10 }],
      assignments: [{ id: 20, passPercent: 60 }],
      submissionsByAssignment: new Map([[20, { grade: 75 }]]),
    });
    expect(res).toEqual({ lessonsDone: true, assessmentPassed: true, complete: true });

    const manualOnly = evaluateCourseCompletion({
      assessmentMethod: 'all_quizzes',
      passingGrade: 70,
      allowFinishButton: true,
      finishedManually: true,
      publishedLessonIds: [1],
      completedLessonIds: new Set([1]),
      publishedQuizIds: [10],
      submittedAttempts: [],
      assignments: [],
      submissionsByAssignment: new Map(),
    });
    expect(manualOnly).toEqual({ lessonsDone: true, assessmentPassed: false, complete: true });
  });

  it('generates RFC 5545 calendar exports and automatic Jitsi room URLs', () => {
    const url = resolveMeetingJoinUrl('jitsi', '', 'nestjs-grpc');
    expect(url).toMatch(/^https:\/\/meet\.jit\.si\/lokshala-nestjs-grpc-[a-f0-9]{10}$/);

    const ics = buildIcsCalendar([
      {
        uid: 'live-1',
        type: 'live',
        label: 'Live session',
        title: 'Q&A, Architecture; Review',
        courseId: 1,
        courseTitle: 'NestJS Pro',
        courseSlug: 'nestjs-pro',
        startsAt: '2026-12-15T14:00:00.000Z',
        durationMinutes: 60,
        url,
      },
    ]);
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('SUMMARY:Q&A\\, Architecture\\; Review — NestJS Pro');
    expect(ics).toContain('END:VEVENT');
  });
});
