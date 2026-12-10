import { Inject, Injectable } from '@nestjs/common';
import { COMMON_TOKENS, DomainException, type IEventBusPort } from '@lokshala/common';
import { EVENT_ROUTING_KEYS, type ActorContext } from '@lokshala/contracts';
import type { Prisma } from '../../generated/prisma';
import { canManageCourse, parseOptionalDate } from '../domain/learning.helpers';
import { RemoteClientsService } from '../infrastructure/remote-clients.service';
import { PrismaService } from '../prisma.service';
import { EnrollmentService } from './enrollment.service';

export interface UploadedFileMeta {
  path: string;
  originalName: string;
  mime: string;
  size: number;
}

@Injectable()
export class AssignmentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly remote: RemoteClientsService,
    private readonly enrollmentService: EnrollmentService,
    @Inject(COMMON_TOKENS.EVENT_BUS_PORT) private readonly eventBus: IEventBusPort,
  ) {}

  async listForCourse(actor: ActorContext, courseId: number) {
    const course = await this.remote.getCourseCurriculum(courseId);
    const manager = canManageCourse(actor, course);
    const enrollment = await this.prisma.enrollment.findUnique({
      where: { userId_courseId: { userId: actor.userId, courseId } },
    });
    if (!manager && (!enrollment || enrollment.status !== 'active')) {
      throw DomainException.permissionDenied('Enroll in this course to view assignments.');
    }

    const [rows, mySubs] = await Promise.all([
      this.prisma.assignment.findMany({
        where: { courseId },
        include: { _count: { select: { submissions: true } } },
        orderBy: { id: 'asc' },
      }),
      enrollment
        ? this.prisma.assignmentSubmission.findMany({
            where: { enrollmentId: enrollment.id, assignment: { courseId } },
            include: { files: true },
          })
        : Promise.resolve([]),
    ]);
    const mySubByAssignment = new Map(mySubs.map((s) => [s.assignmentId, s]));

    return {
      items: rows.map((a) => {
        const mySub = mySubByAssignment.get(a.id) ?? null;
        return {
          id: a.id,
          courseId: a.courseId,
          title: a.title,
          instructions: a.instructions,
          passPercent: a.passPercent,
          dueAt: a.dueAt?.toISOString() ?? null,
          allowFileUpload: a.allowFileUpload,
          maxFiles: a.maxFiles,
          maxFileMb: a.maxFileMb,
          maxAttempts: a.maxAttempts,
          referenceName: a.referenceName,
          referenceUrl: a.referencePath ? `/api/v1/courses/${courseId}/assignments/${a.id}/reference` : null,
          submissionCount: a._count.submissions,
          submission: mySub
            ? {
                ...mySub,
                files: mySub.files.map((f) => ({
                  ...f,
                  size: Number(f.size),
                  url: `/api/v1/submission-files/${f.id}`,
                })),
              }
            : null,
        };
      }),
    };
  }

  async create(
    actor: ActorContext,
    courseId: number,
    input: {
      title: string;
      instructions: string;
      passPercent?: number;
      dueAt?: string | null;
      allowFileUpload?: boolean;
      maxFiles?: number;
      maxFileMb?: number;
      maxAttempts?: number;
      reference?: UploadedFileMeta | null;
    },
  ) {
    await this.remote.assertCanManageCourse(actor, courseId);
    const title = String(input.title ?? '').trim().slice(0, 180);
    const instructions = String(input.instructions ?? '').trim().slice(0, 15_000);
    if (!title || !instructions) {
      throw DomainException.invalidArgument('Assignment title and instructions are required.');
    }

    const created = await this.prisma.assignment.create({
      data: {
        courseId,
        title,
        instructions,
        passPercent: Math.max(1, Math.min(100, Math.trunc(Number(input.passPercent ?? 60)) || 60)),
        dueAt: parseOptionalDate(input.dueAt, 'dueAt'),
        allowFileUpload: input.allowFileUpload !== false,
        maxFiles: Math.max(1, Math.min(10, Math.trunc(Number(input.maxFiles ?? 3)) || 3)),
        maxFileMb: Math.max(1, Math.min(100, Math.trunc(Number(input.maxFileMb ?? 10)) || 10)),
        maxAttempts: Math.max(1, Math.min(20, Math.trunc(Number(input.maxAttempts ?? 1)) || 1)),
        ...(input.reference
          ? {
              referencePath: input.reference.path,
              referenceName: input.reference.originalName,
              referenceMime: input.reference.mime,
              referenceSize: BigInt(input.reference.size),
            }
          : {}),
      },
    });
    return {
      assignment: {
        ...created,
        referenceSize: created.referenceSize !== null ? Number(created.referenceSize) : null,
      },
    };
  }

  async update(
    actor: ActorContext,
    courseId: number,
    assignmentId: number,
    input: Parameters<AssignmentService['create']>[2],
  ) {
    await this.remote.assertCanManageCourse(actor, courseId);
    const existing = await this.prisma.assignment.findFirst({ where: { id: assignmentId, courseId } });
    if (!existing) throw DomainException.notFound('Assignment not found.');

    const title = input.title !== undefined ? input.title.trim().slice(0, 180) : existing.title;
    const instructions =
      input.instructions !== undefined ? input.instructions.trim().slice(0, 15_000) : existing.instructions;
    if (!title || !instructions) {
      throw DomainException.invalidArgument('Assignment title and instructions cannot be empty.');
    }

    const updated = await this.prisma.assignment.update({
      where: { id: assignmentId },
      data: {
        title,
        instructions,
        ...(input.passPercent !== undefined
          ? { passPercent: Math.max(1, Math.min(100, Math.trunc(input.passPercent))) }
          : {}),
        ...(input.dueAt !== undefined ? { dueAt: parseOptionalDate(input.dueAt, 'dueAt') } : {}),
        ...(input.allowFileUpload !== undefined ? { allowFileUpload: Boolean(input.allowFileUpload) } : {}),
        ...(input.maxFiles !== undefined ? { maxFiles: Math.max(1, Math.min(10, Math.trunc(input.maxFiles))) } : {}),
        ...(input.maxFileMb !== undefined ? { maxFileMb: Math.max(1, Math.min(100, Math.trunc(input.maxFileMb))) } : {}),
        ...(input.maxAttempts !== undefined ? { maxAttempts: Math.max(1, Math.min(20, Math.trunc(input.maxAttempts))) } : {}),
        ...(input.reference
          ? {
              referencePath: input.reference.path,
              referenceName: input.reference.originalName,
              referenceMime: input.reference.mime,
              referenceSize: BigInt(input.reference.size),
            }
          : {}),
      },
    });
    return {
      assignment: {
        ...updated,
        referenceSize: updated.referenceSize !== null ? Number(updated.referenceSize) : null,
      },
      previousReferencePath: input.reference ? existing.referencePath : null,
    };
  }

  async remove(actor: ActorContext, courseId: number, assignmentId: number) {
    await this.remote.assertCanManageCourse(actor, courseId);
    const existing = await this.prisma.assignment.findFirst({
      where: { id: assignmentId, courseId },
      include: { _count: { select: { submissions: true } } },
    });
    if (!existing) throw DomainException.notFound('Assignment not found.');
    if (existing._count.submissions > 0) {
      throw DomainException.failedPrecondition('Cannot delete an assignment that already has student submissions.');
    }
    await this.prisma.assignment.delete({ where: { id: assignmentId } });
    return { success: true, message: 'Assignment deleted.' };
  }

  async submit(
    actor: ActorContext,
    courseId: number,
    assignmentId: number,
    input: { body: string; files?: UploadedFileMeta[] },
  ) {
    const course = await this.remote.getCourseCurriculum(courseId);
    const enrollment = await this.enrollmentService.requireActiveEnrollment(actor.userId, course);
    const assignment = await this.prisma.assignment.findFirst({ where: { id: assignmentId, courseId } });
    if (!assignment) throw DomainException.notFound('Assignment not found.');

    const body = String(input.body ?? '').trim().slice(0, 30_000);
    const incomingFiles = Array.isArray(input.files) ? input.files : [];
    if (!body && incomingFiles.length === 0) {
      throw DomainException.invalidArgument('Provide submission text or attach at least one file.');
    }
    if (incomingFiles.length > 0 && !assignment.allowFileUpload) {
      throw DomainException.invalidArgument('File uploads are disabled for this assignment.');
    }

    const existing = await this.prisma.assignmentSubmission.findUnique({
      where: { assignmentId_enrollmentId: { assignmentId, enrollmentId: enrollment.id } },
      include: { _count: { select: { files: true } } },
    });

    if (existing) {
      if (existing.attemptCount >= assignment.maxAttempts) {
        throw DomainException.failedPrecondition(
          `Maximum submission attempts (${assignment.maxAttempts}) reached.`,
        );
      }
      if (existing._count.files + incomingFiles.length > assignment.maxFiles) {
        throw DomainException.invalidArgument(`You can attach at most ${assignment.maxFiles} file(s).`);
      }
    } else if (incomingFiles.length > assignment.maxFiles) {
      throw DomainException.invalidArgument(`You can attach at most ${assignment.maxFiles} file(s).`);
    }

    const maxBytes = assignment.maxFileMb * 1024 * 1024;
    for (const file of incomingFiles) {
      if (file.size > maxBytes) {
        throw DomainException.invalidArgument(`File "${file.originalName}" exceeds ${assignment.maxFileMb} MB limit.`);
      }
    }

    const saved = await this.prisma.$transaction(async (tx) => {
      const sub = existing
        ? await tx.assignmentSubmission.update({
            where: { id: existing.id },
            data: {
              body,
              attemptCount: { increment: 1 },
              submittedAt: new Date(),
              grade: null,
              gradedAt: null,
            },
          })
        : await tx.assignmentSubmission.create({
            data: {
              assignmentId,
              enrollmentId: enrollment.id,
              body,
              attemptCount: 1,
              submittedAt: new Date(),
            },
          });

      if (incomingFiles.length > 0) {
        await tx.assignmentSubmissionFile.createMany({
          data: incomingFiles.map((f) => ({
            submissionId: sub.id,
            path: f.path,
            originalName: f.originalName,
            mime: f.mime,
            size: BigInt(f.size),
          })),
        });
      }

      return tx.assignmentSubmission.findUniqueOrThrow({
        where: { id: sub.id },
        include: { files: true },
      });
    });

    return {
      submission: {
        ...saved,
        files: saved.files.map((f) => ({
          ...f,
          size: Number(f.size),
          url: `/api/v1/submission-files/${f.id}`,
        })),
      },
      message: existing ? 'Assignment resubmitted.' : 'Assignment submitted.',
    };
  }

  async getReference(actor: ActorContext, courseId: number, assignmentId: number) {
    const course = await this.remote.getCourseCurriculum(courseId);
    const manager = canManageCourse(actor, course);
    if (!manager) {
      await this.enrollmentService.requireActiveEnrollment(actor.userId, course);
    }
    const assignment = await this.prisma.assignment.findFirst({ where: { id: assignmentId, courseId } });
    if (!assignment?.referencePath) {
      throw DomainException.notFound('Reference file not found.');
    }
    return {
      path: assignment.referencePath,
      originalName: assignment.referenceName || 'reference',
      mime: assignment.referenceMime || 'application/octet-stream',
      size: Number(assignment.referenceSize ?? 0),
    };
  }

  async getSubmissionFile(actor: ActorContext, fileId: number) {
    const file = await this.prisma.assignmentSubmissionFile.findUnique({
      where: { id: fileId },
      include: { submission: { include: { enrollment: true } } },
    });
    if (!file) throw DomainException.notFound('Submission file not found.');
    const isOwner = file.submission.enrollment.userId === actor.userId;
    if (!isOwner) {
      await this.remote.assertCanManageCourse(actor, file.submission.enrollment.courseId);
    }
    return {
      path: file.path,
      originalName: file.originalName,
      mime: file.mime,
      size: Number(file.size),
    };
  }

  async deleteSubmissionFile(actor: ActorContext, fileId: number) {
    const file = await this.prisma.assignmentSubmissionFile.findUnique({
      where: { id: fileId },
      include: { submission: { include: { enrollment: true } } },
    });
    if (!file || file.submission.enrollment.userId !== actor.userId) {
      throw DomainException.notFound('Submission file not found.');
    }
    if (file.submission.grade !== null) {
      throw DomainException.failedPrecondition('Cannot delete files from a graded submission.');
    }
    await this.prisma.assignmentSubmissionFile.delete({ where: { id: fileId } });
    return { success: true, message: 'Submission file removed.', deletedPath: file.path };
  }

  async listAdminSubmissions(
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

    const where: Prisma.AssignmentSubmissionWhereInput = {
      assignment: { courseId: courseFilter },
      ...(query.status === 'pending'
        ? { grade: null }
        : query.status === 'graded'
          ? { grade: { not: null } }
          : {}),
    };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.assignmentSubmission.findMany({
        where,
        include: {
          assignment: { select: { id: true, title: true, courseId: true, passPercent: true } },
          enrollment: { select: { userId: true } },
          files: true,
        },
        orderBy: [{ grade: 'asc' }, { updatedAt: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.assignmentSubmission.count({ where }),
    ]);

    const [users, courses] = await Promise.all([
      this.remote.getUsersByIds(rows.map((r) => r.enrollment.userId)),
      this.remote.getCoursesByIds(rows.map((r) => r.assignment.courseId)),
    ]);

    return {
      total,
      page,
      limit,
      items: rows.map((r) => {
        const user = users.get(r.enrollment.userId);
        const course = courses.get(r.assignment.courseId);
        return {
          id: r.id,
          assignmentId: r.assignment.id,
          assignmentTitle: r.assignment.title,
          passPercent: r.assignment.passPercent,
          courseId: r.assignment.courseId,
          courseTitle: course?.title ?? `Course #${r.assignment.courseId}`,
          userId: r.enrollment.userId,
          userName: user?.name ?? `User #${r.enrollment.userId}`,
          userEmail: user?.email ?? '',
          body: r.body,
          grade: r.grade,
          feedback: r.feedback,
          attemptCount: r.attemptCount,
          submittedAt: (r.submittedAt ?? r.createdAt).toISOString(),
          gradedAt: r.gradedAt?.toISOString() ?? null,
          files: r.files.map((f) => ({
            id: f.id,
            originalName: f.originalName,
            mime: f.mime,
            size: Number(f.size),
            url: `/api/v1/submission-files/${f.id}`,
          })),
        };
      }),
    };
  }

  async gradeSubmission(
    actor: ActorContext,
    submissionId: number,
    input: { grade: number; feedback?: string },
  ) {
    const existing = await this.prisma.assignmentSubmission.findUnique({
      where: { id: submissionId },
      include: { assignment: true, enrollment: true },
    });
    if (!existing) throw DomainException.notFound('Submission not found.');
    const course = await this.remote.assertCanManageCourse(actor, existing.assignment.courseId);

    const grade = Math.trunc(Number(input.grade));
    if (!Number.isFinite(grade) || grade < 0 || grade > 100) {
      throw DomainException.invalidArgument('Grade must be an integer between 0 and 100.');
    }

    const updated = await this.prisma.assignmentSubmission.update({
      where: { id: submissionId },
      data: {
        grade,
        feedback: input.feedback?.trim().slice(0, 5000) || null,
        gradedAt: new Date(),
      },
    });

    await this.enrollmentService.refreshCompletion(existing.enrollmentId, course);
    await this.eventBus.publish(EVENT_ROUTING_KEYS.SUBMISSION_GRADED, {
      submissionId: updated.id,
      assignmentId: existing.assignmentId,
      userId: existing.enrollment.userId,
      courseId: existing.assignment.courseId,
      grade,
    });

    return { submission: updated, message: `Submission graded (${grade}%).` };
  }
}
