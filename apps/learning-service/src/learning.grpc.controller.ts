import { Controller } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  GRPC_SERVICES,
  type ActorContext,
  type JsonPayload,
  type MessageResponse,
} from '@lokshala/contracts';
import { normalizeActor, parseJsonPayload, toJsonPayload } from './domain/learning.helpers';
import { AssignmentService } from './services/assignment.service';
import { CommunityService } from './services/community.service';
import { EnrollmentService } from './services/enrollment.service';
import { GradebookService } from './services/gradebook.service';
import { QuizAttemptService } from './services/quiz-attempt.service';
import { ScheduleService } from './services/schedule.service';

@Controller()
export class LearningGrpcController {
  constructor(
    private readonly enrollments: EnrollmentService,
    private readonly quizzes: QuizAttemptService,
    private readonly assignments: AssignmentService,
    private readonly gradebook: GradebookService,
    private readonly schedule: ScheduleService,
    private readonly community: CommunityService,
  ) {}

  // ---- Enrollments & Player ----

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'EnrollCourse')
  async enrollCourse(req: { actor: ActorContext; id: number }): Promise<JsonPayload> {
    return toJsonPayload(await this.enrollments.enrollFreeCourse(normalizeActor(req.actor), req.id));
  }

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'GetMyLearning')
  async getMyLearning(req: { actor: ActorContext }): Promise<JsonPayload> {
    return toJsonPayload(await this.enrollments.getMyLearning(normalizeActor(req.actor)));
  }

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'GetEnrollmentStatus')
  async getEnrollmentStatus(req: { actor: ActorContext; id: number }): Promise<JsonPayload> {
    return toJsonPayload(await this.enrollments.getEnrollmentStatus(normalizeActor(req.actor), req.id));
  }

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'GetCoursePlayer')
  async getCoursePlayer(req: { actor: ActorContext; courseSlug: string; lessonId: number }): Promise<JsonPayload> {
    return toJsonPayload(
      await this.enrollments.getCoursePlayer(normalizeActor(req.actor), req.courseSlug, req.lessonId),
    );
  }

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'CompleteLesson')
  async completeLesson(req: { actor: ActorContext; courseId: number; lessonId: number; json: string }): Promise<JsonPayload> {
    return toJsonPayload(
      await this.enrollments.completeLesson(
        normalizeActor(req.actor),
        req.courseId,
        req.lessonId,
        parseJsonPayload(req.json),
      ),
    );
  }

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'TrackVideoProgress')
  async trackVideoProgress(req: { actor: ActorContext; courseId: number; lessonId: number; json: string }): Promise<JsonPayload> {
    return toJsonPayload(
      await this.enrollments.trackVideoProgress(
        normalizeActor(req.actor),
        req.courseId,
        req.lessonId,
        parseJsonPayload(req.json),
      ),
    );
  }

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'FinishCourse')
  async finishCourse(req: { actor: ActorContext; id: number }): Promise<JsonPayload> {
    return toJsonPayload(await this.enrollments.finishCourse(normalizeActor(req.actor), req.id));
  }

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'RetakeCourse')
  async retakeCourse(req: { actor: ActorContext; id: number }): Promise<JsonPayload> {
    return toJsonPayload(await this.enrollments.retakeCourse(normalizeActor(req.actor), req.id));
  }

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'GetCertificateByCode')
  async getCertificateByCode(req: { code: string }): Promise<JsonPayload> {
    return toJsonPayload(await this.enrollments.getCertificateByCode(req.code));
  }

  // ---- Quiz Attempts & Grading ----

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'StartQuizAttempt')
  async startQuizAttempt(req: { actor: ActorContext; courseId: number; childId: number }): Promise<JsonPayload> {
    return toJsonPayload(
      await this.quizzes.startAttempt(normalizeActor(req.actor), req.courseId, req.childId),
    );
  }

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'GetQuizAttempt')
  async getQuizAttempt(req: { actor: ActorContext; id: number }): Promise<JsonPayload> {
    return toJsonPayload(await this.quizzes.getAttempt(normalizeActor(req.actor), req.id));
  }

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'CheckQuizQuestion')
  async checkQuizQuestion(req: { actor: ActorContext; id: number; json: string }): Promise<JsonPayload> {
    return toJsonPayload(
      await this.quizzes.checkQuestion(normalizeActor(req.actor), req.id, parseJsonPayload(req.json)),
    );
  }

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'SubmitQuizAttempt')
  async submitQuizAttempt(req: { actor: ActorContext; id: number; json: string }): Promise<JsonPayload> {
    return toJsonPayload(
      await this.quizzes.submitAttempt(normalizeActor(req.actor), req.id, parseJsonPayload(req.json)),
    );
  }

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'ListQuizGradingQueue')
  async listQuizGradingQueue(req: { actor: ActorContext; courseId: number; status: string; page: number; limit: number }): Promise<JsonPayload> {
    return toJsonPayload(await this.quizzes.listGradingQueue(normalizeActor(req.actor), req));
  }

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'GradeQuizAttempt')
  async gradeQuizAttempt(req: { actor: ActorContext; id: number; json: string }): Promise<JsonPayload> {
    return toJsonPayload(
      await this.quizzes.gradeAttempt(normalizeActor(req.actor), req.id, parseJsonPayload(req.json)),
    );
  }

  // ---- Assignments ----

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'ListCourseAssignments')
  async listCourseAssignments(req: { actor: ActorContext; id: number }): Promise<JsonPayload> {
    return toJsonPayload(await this.assignments.listForCourse(normalizeActor(req.actor), req.id));
  }

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'CreateAssignment')
  async createAssignment(req: { actor: ActorContext; id: number; json: string }): Promise<JsonPayload> {
    return toJsonPayload(
      await this.assignments.create(normalizeActor(req.actor), req.id, parseJsonPayload(req.json)),
    );
  }

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'UpdateAssignment')
  async updateAssignment(req: { actor: ActorContext; courseId: number; childId: number; json: string }): Promise<JsonPayload> {
    return toJsonPayload(
      await this.assignments.update(
        normalizeActor(req.actor),
        req.courseId,
        req.childId,
        parseJsonPayload(req.json),
      ),
    );
  }

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'DeleteAssignment')
  deleteAssignment(req: { actor: ActorContext; courseId: number; childId: number }): Promise<MessageResponse> {
    return this.assignments.remove(normalizeActor(req.actor), req.courseId, req.childId);
  }

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'SubmitAssignment')
  async submitAssignment(req: { actor: ActorContext; courseId: number; childId: number; json: string }): Promise<JsonPayload> {
    return toJsonPayload(
      await this.assignments.submit(
        normalizeActor(req.actor),
        req.courseId,
        req.childId,
        parseJsonPayload(req.json),
      ),
    );
  }

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'GetAssignmentReference')
  async getAssignmentReference(req: { actor: ActorContext; courseId: number; childId: number }): Promise<JsonPayload> {
    return toJsonPayload(
      await this.assignments.getReference(normalizeActor(req.actor), req.courseId, req.childId),
    );
  }

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'GetSubmissionFile')
  async getSubmissionFile(req: { actor: ActorContext; id: number }): Promise<JsonPayload> {
    return toJsonPayload(await this.assignments.getSubmissionFile(normalizeActor(req.actor), req.id));
  }

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'DeleteSubmissionFile')
  async deleteSubmissionFile(req: { actor: ActorContext; id: number }): Promise<JsonPayload> {
    return toJsonPayload(await this.assignments.deleteSubmissionFile(normalizeActor(req.actor), req.id));
  }

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'ListAdminSubmissions')
  async listAdminSubmissions(req: { actor: ActorContext; courseId: number; status: string; page: number; limit: number }): Promise<JsonPayload> {
    return toJsonPayload(await this.assignments.listAdminSubmissions(normalizeActor(req.actor), req));
  }

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'GradeSubmission')
  async gradeSubmission(req: { actor: ActorContext; id: number; json: string }): Promise<JsonPayload> {
    return toJsonPayload(
      await this.assignments.gradeSubmission(normalizeActor(req.actor), req.id, parseJsonPayload(req.json)),
    );
  }

  // ---- Gradebook ----

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'GetMyGradebook')
  async getMyGradebook(req: { actor: ActorContext }): Promise<JsonPayload> {
    return toJsonPayload(await this.gradebook.getMyGradebook(normalizeActor(req.actor)));
  }

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'GetAdminGradebook')
  async getAdminGradebook(req: { actor: ActorContext; courseId: number; search: string }): Promise<JsonPayload> {
    return toJsonPayload(await this.gradebook.getAdminGradebook(normalizeActor(req.actor), req));
  }

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'GetGradebookConfig')
  async getGradebookConfig(): Promise<JsonPayload> {
    return toJsonPayload(await this.gradebook.getConfig());
  }

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'UpdateGradebookConfig')
  async updateGradebookConfig(req: { actor: ActorContext; json: string }): Promise<JsonPayload> {
    normalizeActor(req.actor);
    return toJsonPayload(await this.gradebook.updateConfig(parseJsonPayload(req.json)));
  }

  // ---- Live Sessions, Announcements & Calendar ----

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'ListCourseLiveSessions')
  async listCourseLiveSessions(req: { id: number }): Promise<JsonPayload> {
    return toJsonPayload(await this.schedule.listLiveSessions(req.id));
  }

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'CreateLiveSession')
  async createLiveSession(req: { actor: ActorContext; id: number; json: string }): Promise<JsonPayload> {
    return toJsonPayload(
      await this.schedule.createLiveSession(normalizeActor(req.actor), req.id, parseJsonPayload(req.json)),
    );
  }

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'UpdateLiveSession')
  async updateLiveSession(req: { actor: ActorContext; courseId: number; childId: number; json: string }): Promise<JsonPayload> {
    return toJsonPayload(
      await this.schedule.updateLiveSession(
        normalizeActor(req.actor),
        req.courseId,
        req.childId,
        parseJsonPayload(req.json),
      ),
    );
  }

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'DeleteLiveSession')
  deleteLiveSession(req: { actor: ActorContext; courseId: number; childId: number }): Promise<MessageResponse> {
    return this.schedule.deleteLiveSession(normalizeActor(req.actor), req.courseId, req.childId);
  }

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'GetMyCalendar')
  async getMyCalendar(req: { actor: ActorContext; month: string }): Promise<JsonPayload> {
    return toJsonPayload(await this.schedule.getMyCalendar(normalizeActor(req.actor), req.month));
  }

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'ListCourseAnnouncements')
  async listCourseAnnouncements(req: { id: number }): Promise<JsonPayload> {
    return toJsonPayload(await this.schedule.listAnnouncements(req.id));
  }

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'CreateAnnouncement')
  async createAnnouncement(req: { actor: ActorContext; id: number; json: string }): Promise<JsonPayload> {
    return toJsonPayload(
      await this.schedule.createAnnouncement(normalizeActor(req.actor), req.id, parseJsonPayload(req.json)),
    );
  }

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'UpdateAnnouncement')
  async updateAnnouncement(req: { actor: ActorContext; courseId: number; childId: number; json: string }): Promise<JsonPayload> {
    return toJsonPayload(
      await this.schedule.updateAnnouncement(
        normalizeActor(req.actor),
        req.courseId,
        req.childId,
        parseJsonPayload(req.json),
      ),
    );
  }

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'DeleteAnnouncement')
  deleteAnnouncement(req: { actor: ActorContext; courseId: number; childId: number }): Promise<MessageResponse> {
    return this.schedule.deleteAnnouncement(normalizeActor(req.actor), req.courseId, req.childId);
  }

  // ---- Community ----

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'GetMyWishlist')
  async getMyWishlist(req: { actor: ActorContext }): Promise<JsonPayload> {
    return toJsonPayload(await this.community.getMyWishlist(normalizeActor(req.actor)));
  }

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'ToggleWishlist')
  async toggleWishlist(req: { actor: ActorContext; id: number }): Promise<JsonPayload> {
    return toJsonPayload(await this.community.toggleWishlist(normalizeActor(req.actor), req.id));
  }

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'GetCourseCommunity')
  async getCourseCommunity(req: { viewerUserId: number; courseId: number; lessonId: number }): Promise<JsonPayload> {
    return toJsonPayload(
      await this.community.getCourseCommunity(req.viewerUserId || 0, req.courseId, req.lessonId || 0),
    );
  }

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'UpsertReview')
  async upsertReview(req: { actor: ActorContext; id: number; json: string }): Promise<JsonPayload> {
    return toJsonPayload(
      await this.community.upsertReview(normalizeActor(req.actor), req.id, parseJsonPayload(req.json)),
    );
  }

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'DeleteReview')
  deleteReview(req: { actor: ActorContext; courseId: number; childId: number }): Promise<MessageResponse> {
    return this.community.deleteReview(normalizeActor(req.actor), req.courseId, req.childId);
  }

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'CreateDiscussion')
  async createDiscussion(req: { actor: ActorContext; id: number; json: string }): Promise<JsonPayload> {
    return toJsonPayload(
      await this.community.createDiscussion(normalizeActor(req.actor), req.id, parseJsonPayload(req.json)),
    );
  }

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'UpdateDiscussion')
  async updateDiscussion(req: { actor: ActorContext; courseId: number; childId: number; json: string }): Promise<JsonPayload> {
    return toJsonPayload(
      await this.community.updateDiscussion(
        normalizeActor(req.actor),
        req.courseId,
        req.childId,
        parseJsonPayload(req.json),
      ),
    );
  }

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'DeleteDiscussion')
  deleteDiscussion(req: { actor: ActorContext; courseId: number; childId: number }): Promise<MessageResponse> {
    return this.community.deleteDiscussion(normalizeActor(req.actor), req.courseId, req.childId);
  }

  // ---- Admin Students & Enrollments ----

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'ListAdminEnrollments')
  async listAdminEnrollments(req: { actor: ActorContext; courseId: number; status: string; search: string; page: number; limit: number }): Promise<JsonPayload> {
    return toJsonPayload(await this.enrollments.listAdminEnrollments(normalizeActor(req.actor), req));
  }

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'AdminGrantEnrollment')
  async adminGrantEnrollment(req: { actor: ActorContext; json: string }): Promise<JsonPayload> {
    return toJsonPayload(
      await this.enrollments.adminGrantEnrollment(normalizeActor(req.actor), parseJsonPayload(req.json)),
    );
  }

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'AdminBulkEnroll')
  async adminBulkEnroll(req: { actor: ActorContext; json: string }): Promise<JsonPayload> {
    return toJsonPayload(
      await this.enrollments.adminBulkEnroll(normalizeActor(req.actor), parseJsonPayload(req.json)),
    );
  }

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'AdminUpdateEnrollment')
  async adminUpdateEnrollment(req: { actor: ActorContext; id: number; json: string }): Promise<JsonPayload> {
    return toJsonPayload(
      await this.enrollments.adminUpdateEnrollment(normalizeActor(req.actor), req.id, parseJsonPayload(req.json)),
    );
  }

  // ---- Internal service-to-service sync ----

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'InternalProvisionEnrollments')
  async internalProvisionEnrollments(req: JsonPayload): Promise<JsonPayload> {
    const payload = parseJsonPayload<{
      userId: number;
      courseIds: number[];
      expiresAt?: string | null;
      repurchaseAction?: string | null;
      onlyMissing?: boolean;
    }>(req.json);
    const result = await this.enrollments.provisionFromOrder(
      Number(payload.userId),
      Array.isArray(payload.courseIds) ? payload.courseIds.map(Number) : [],
      {
        expiresAt: payload.expiresAt ?? null,
        repurchaseAction: payload.repurchaseAction ?? null,
        onlyMissing: Boolean(payload.onlyMissing),
      },
    );
    return toJsonPayload(result);
  }

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'InternalRevokeEnrollments')
  async internalRevokeEnrollments(req: JsonPayload): Promise<MessageResponse> {
    const payload = parseJsonPayload<{ userId: number; courseIds: number[] }>(req.json);
    await this.enrollments.revokeFromRefund(
      Number(payload.userId),
      Array.isArray(payload.courseIds) ? payload.courseIds.map(Number) : [],
    );
    return { success: true, message: 'Enrollments revoked.' };
  }

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'InternalGetUserCourseStates')
  async internalGetUserCourseStates(req: JsonPayload): Promise<JsonPayload> {
    const payload = parseJsonPayload<{ userId: number; courseIds?: number[] }>(req.json);
    const courseIds = Array.isArray(payload.courseIds) ? payload.courseIds.map(Number) : [];
    return toJsonPayload(await this.enrollments.getInternalUserCourseStates(Number(payload.userId), courseIds));
  }

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'InternalGetAnalytics')
  async internalGetAnalytics(req: JsonPayload): Promise<JsonPayload> {
    return toJsonPayload(await this.enrollments.getInternalAnalytics(parseJsonPayload(req.json)));
  }

  @GrpcMethod(GRPC_SERVICES.LEARNING, 'InternalGetPendingReminders')
  async internalGetPendingReminders(): Promise<JsonPayload> {
    return toJsonPayload(await this.enrollments.getInternalPendingReminders());
  }
}
