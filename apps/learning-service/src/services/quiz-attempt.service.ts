import { Injectable } from '@nestjs/common';
import { DomainException } from '@lokshala/common';
import type { ActorContext } from '@lokshala/contracts';
import type { Prisma } from '../../generated/prisma';
import {
  evaluateQuizQuestion,
  scoreQuizAttempt,
  shuffleArray,
  type QuizAttemptSnapshot,
} from '../domain/learning.helpers';
import { RemoteClientsService } from '../infrastructure/remote-clients.service';
import { PrismaService } from '../prisma.service';
import { EnrollmentService } from './enrollment.service';

@Injectable()
export class QuizAttemptService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly remote: RemoteClientsService,
    private readonly enrollmentService: EnrollmentService,
  ) {}

  async startAttempt(actor: ActorContext, courseId: number, quizId: number) {
    const course = await this.remote.getCourseCurriculum(courseId);
    const enrollment = await this.enrollmentService.requireActiveEnrollment(actor.userId, course);
    const quiz = course.quizzes.find((q) => q.id === quizId && q.status === 'published');
    if (!quiz) throw DomainException.notFound('Published quiz not found in this course.');

    const existingActive = await this.prisma.quizAttempt.findFirst({
      where: { enrollmentId: enrollment.id, quizId, submittedAt: null },
      orderBy: { id: 'desc' },
    });
    if (existingActive) {
      return this.formatForLearner(existingActive, course.slug, course.title);
    }

    const retakeLimit = quiz.retakeLimit ?? Math.max(0, quiz.maxAttempts - 1);
    const attemptLimit = retakeLimit < 0 ? null : retakeLimit + 1;
    const used = await this.prisma.quizAttempt.count({
      where: { enrollmentId: enrollment.id, quizId },
    });
    if (attemptLimit !== null && used >= attemptLimit) {
      throw DomainException.failedPrecondition('Maximum quiz attempts reached.');
    }

    let pool = quiz.questions ?? [];
    if (pool.length === 0) {
      throw DomainException.failedPrecondition('This quiz has no questions yet.');
    }
    if (quiz.questionPoolCount && quiz.questionPoolCount < pool.length) {
      pool = shuffleArray(pool).slice(0, quiz.questionPoolCount);
    } else if (quiz.shuffle) {
      pool = shuffleArray(pool);
    }

    const snapshot: QuizAttemptSnapshot = {
      title: quiz.title,
      description: quiz.description,
      durationMinutes: quiz.durationMinutes,
      passPercent: quiz.passPercent,
      retakeLimit,
      instantCheck: quiz.instantCheck,
      negativeMarking: quiz.negativeMarking,
      minusForSkip: quiz.minusForSkip,
      partialMarking: quiz.partialMarking,
      questionsPerPage: quiz.questionsPerPage || 1,
      allowReview: quiz.allowReview,
      showCorrectAnswers: quiz.showCorrectAnswers,
      showExplanations: quiz.showExplanations,
      items: pool.map((q) => ({
        id: q.id,
        prompt: q.prompt,
        type: q.type,
        options: q.options,
        correctAnswers: q.correctAnswers,
        points: q.points,
        hint: q.hint,
        explanation: q.explanation,
      })),
    };

    const created = await this.prisma.quizAttempt.create({
      data: {
        enrollmentId: enrollment.id,
        quizId,
        questions: snapshot as unknown as Prisma.InputJsonValue,
        startedAt: new Date(),
        gradingStatus: 'in_progress',
      },
    });

    return this.formatForLearner(created, course.slug, course.title);
  }

  async getAttempt(actor: ActorContext, attemptId: number) {
    const attempt = await this.prisma.quizAttempt.findUnique({
      where: { id: attemptId },
      include: { enrollment: true },
    });
    if (!attempt) throw DomainException.notFound('Quiz attempt not found.');
    const course = await this.remote.getCourseCurriculum(attempt.enrollment.courseId);
    const isOwner = attempt.enrollment.userId === actor.userId;
    if (!isOwner && !actor.canManageAll && course.instructorId !== actor.userId) {
      throw DomainException.permissionDenied('You cannot view this quiz attempt.');
    }
    if (!isOwner) {
      return { attempt, courseSlug: course.slug, courseTitle: course.title, canReview: true };
    }
    return this.formatForLearner(attempt, course.slug, course.title);
  }

  async checkQuestion(
    actor: ActorContext,
    attemptId: number,
    input: { questionId: number; answer: (string | number | boolean)[] },
  ) {
    const attempt = await this.prisma.quizAttempt.findUnique({
      where: { id: attemptId },
      include: { enrollment: true },
    });
    if (!attempt || attempt.enrollment.userId !== actor.userId) {
      throw DomainException.notFound('Quiz attempt not found.');
    }
    if (attempt.submittedAt) {
      throw DomainException.failedPrecondition('Attempt is already submitted.');
    }
    const snapshot = attempt.questions as unknown as QuizAttemptSnapshot;
    if (!snapshot.instantCheck) {
      throw DomainException.permissionDenied('Instant answer check is disabled for this quiz.');
    }
    const question = snapshot.items.find((q) => q.id === Number(input.questionId));
    if (!question) throw DomainException.notFound('Question not found in this attempt.');

    const res = evaluateQuizQuestion(question, input.answer ?? [], snapshot.partialMarking);
    return {
      questionId: question.id,
      manual: res.manual,
      isCorrect: res.isCorrect,
      fraction: res.fraction,
      explanation: snapshot.showExplanations ? question.explanation : null,
      hint: question.hint,
    };
  }

  async submitAttempt(
    actor: ActorContext,
    attemptId: number,
    input: { answers: Record<string, (string | number | boolean)[]> },
  ) {
    const attempt = await this.prisma.quizAttempt.findUnique({
      where: { id: attemptId },
      include: { enrollment: true },
    });
    if (!attempt || attempt.enrollment.userId !== actor.userId) {
      throw DomainException.notFound('Quiz attempt not found.');
    }
    if (attempt.submittedAt) {
      throw DomainException.failedPrecondition('This attempt has already been submitted.');
    }

    const course = await this.remote.getCourseCurriculum(attempt.enrollment.courseId);
    await this.enrollmentService.requireActiveEnrollment(actor.userId, course);

    const snapshot = attempt.questions as unknown as QuizAttemptSnapshot;
    const deadlineMs =
      snapshot.durationMinutes > 0
        ? attempt.startedAt.getTime() + snapshot.durationMinutes * 60_000
        : null;
    const expired = deadlineMs !== null && Date.now() > deadlineMs + 15_000;
    const answers = expired ? {} : (input.answers ?? {});

    const graded = scoreQuizAttempt({ snapshot, answers, expired });
    const now = new Date();

    const updated = await this.prisma.quizAttempt.update({
      where: { id: attempt.id },
      data: {
        answers: answers as unknown as Prisma.InputJsonValue,
        score: graded.score,
        passed: graded.passed,
        gradingStatus: graded.gradingStatus,
        submittedAt: now,
        ...(graded.gradingStatus === 'graded' ? { gradedAt: now } : {}),
      },
    });

    await this.enrollmentService.refreshCompletion(attempt.enrollmentId, course);
    return {
      ...this.formatForLearner(updated, course.slug, course.title),
      expired,
    };
  }

  async listGradingQueue(
    actor: ActorContext,
    query: { courseId: number; status: string; page: number; limit: number },
  ) {
    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 25));
    const managedIds = await this.remote.getManagedCourseIds(actor);
    if (managedIds.length === 0) return { items: [], total: 0, page, limit };

    const courseFilter =
      query.courseId > 0
        ? managedIds.includes(query.courseId)
          ? query.courseId
          : -1
        : { in: managedIds };

    const statusFilter =
      query.status === 'pending'
        ? 'pending_review'
        : query.status === 'graded'
          ? 'graded'
          : { in: ['pending_review', 'graded'] };

    const where: Prisma.QuizAttemptWhereInput = {
      submittedAt: { not: null },
      gradingStatus: statusFilter,
      enrollment: { courseId: courseFilter },
    };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.quizAttempt.findMany({
        where,
        include: { enrollment: { select: { userId: true, courseId: true } } },
        orderBy: [{ gradingStatus: 'desc' }, { submittedAt: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.quizAttempt.count({ where }),
    ]);

    const [users, courses] = await Promise.all([
      this.remote.getUsersByIds(rows.map((r) => r.enrollment.userId)),
      this.remote.getCoursesByIds(rows.map((r) => r.enrollment.courseId)),
    ]);

    return {
      total,
      page,
      limit,
      items: rows.map((row) => {
        const snap = row.questions as unknown as QuizAttemptSnapshot;
        const answers = (row.answers ?? {}) as Record<string, (string | number | boolean)[]>;
        const manualScores = (row.manualScores ?? {}) as Record<string, number>;
        const user = users.get(row.enrollment.userId);
        const course = courses.get(row.enrollment.courseId);
        return {
          id: row.id,
          quizId: row.quizId,
          quizTitle: snap.title,
          passPercent: snap.passPercent,
          courseId: row.enrollment.courseId,
          courseTitle: course?.title ?? `Course #${row.enrollment.courseId}`,
          userId: row.enrollment.userId,
          userName: user?.name ?? `User #${row.enrollment.userId}`,
          userEmail: user?.email ?? '',
          score: row.score,
          passed: row.passed,
          gradingStatus: row.gradingStatus,
          submittedAt: row.submittedAt?.toISOString() ?? null,
          gradedAt: row.gradedAt?.toISOString() ?? null,
          manualScores,
          essayQuestions: snap.items
            .filter((q) => q.type === 'essay')
            .map((q) => ({
              id: q.id,
              prompt: q.prompt,
              points: q.points,
              answer: String(answers[String(q.id)]?.[0] ?? ''),
              awarded: manualScores[String(q.id)] ?? 0,
            })),
        };
      }),
    };
  }

  async gradeAttempt(
    actor: ActorContext,
    attemptId: number,
    input: { manualScores: Record<string, number> },
  ) {
    const attempt = await this.prisma.quizAttempt.findUnique({
      where: { id: attemptId },
      include: { enrollment: true },
    });
    if (!attempt || !attempt.submittedAt) {
      throw DomainException.notFound('Submitted quiz attempt not found.');
    }
    const course = await this.remote.assertCanManageCourse(actor, attempt.enrollment.courseId);

    const snapshot = attempt.questions as unknown as QuizAttemptSnapshot;
    const answers = (attempt.answers ?? {}) as Record<string, (string | number | boolean)[]>;
    const sanitized: Record<string, number> = {};
    for (const q of snapshot.items.filter((i) => i.type === 'essay')) {
      const val = Number(input.manualScores?.[String(q.id)] ?? 0);
      sanitized[String(q.id)] = Math.min(q.points, Math.max(0, Number.isFinite(val) ? val : 0));
    }

    const graded = scoreQuizAttempt({ snapshot, answers, manualScores: sanitized, expired: false });
    const updated = await this.prisma.quizAttempt.update({
      where: { id: attempt.id },
      data: {
        manualScores: sanitized as unknown as Prisma.InputJsonValue,
        score: graded.score,
        passed: graded.passed,
        gradingStatus: 'graded',
        gradedBy: actor.userId,
        gradedAt: new Date(),
      },
    });

    await this.enrollmentService.refreshCompletion(attempt.enrollmentId, course);
    return {
      attempt: {
        id: updated.id,
        score: updated.score,
        passed: updated.passed,
        gradingStatus: updated.gradingStatus,
      },
      message: `Quiz graded (${updated.score}%).`,
    };
  }

  private formatForLearner(
    attempt: {
      id: number;
      enrollmentId: number;
      quizId: number;
      questions: unknown;
      answers: unknown;
      manualScores: unknown;
      score: number | null;
      passed: boolean;
      gradingStatus: string;
      startedAt: Date;
      submittedAt: Date | null;
      gradedAt: Date | null;
    },
    courseSlug: string,
    courseTitle: string,
  ) {
    const snapshot = attempt.questions as QuizAttemptSnapshot;
    const submitted = attempt.submittedAt !== null;
    const canReview = submitted && snapshot.allowReview;
    const deadline =
      snapshot.durationMinutes > 0
        ? new Date(attempt.startedAt.getTime() + snapshot.durationMinutes * 60_000).toISOString()
        : null;

    const items =
      submitted && !snapshot.allowReview
        ? []
        : snapshot.items.map((q) => ({
            id: q.id,
            prompt: q.prompt,
            type: q.type,
            options: q.options,
            points: q.points,
            hint: q.hint,
            ...(canReview && snapshot.showCorrectAnswers ? { correctAnswers: q.correctAnswers } : {}),
            ...(canReview && snapshot.showExplanations ? { explanation: q.explanation } : {}),
          }));

    return {
      courseSlug,
      courseTitle,
      canReview,
      deadline,
      settings: {
        title: snapshot.title,
        description: snapshot.description,
        durationMinutes: snapshot.durationMinutes,
        passPercent: snapshot.passPercent,
        instantCheck: snapshot.instantCheck,
        negativeMarking: snapshot.negativeMarking,
        minusForSkip: snapshot.minusForSkip,
        partialMarking: snapshot.partialMarking,
        questionsPerPage: snapshot.questionsPerPage,
        allowReview: snapshot.allowReview,
        showCorrectAnswers: snapshot.showCorrectAnswers,
        showExplanations: snapshot.showExplanations,
      },
      attempt: {
        id: attempt.id,
        quizId: attempt.quizId,
        score: attempt.score,
        passed: attempt.passed,
        gradingStatus: attempt.gradingStatus,
        answers: (attempt.answers ?? {}) as Record<string, (string | number | boolean)[]>,
        manualScores: (attempt.manualScores ?? {}) as Record<string, number>,
        startedAt: attempt.startedAt.toISOString(),
        submittedAt: attempt.submittedAt?.toISOString() ?? null,
        gradedAt: attempt.gradedAt?.toISOString() ?? null,
      },
      questionCount: snapshot.items.length,
      items,
    };
  }
}
