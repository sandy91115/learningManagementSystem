import type { Observable } from 'rxjs';
import type { EmptyRequest, MessageResponse } from './auth.types';
import type { ActorContext, JsonPayload } from './course.types';
import type { HealthRequest, HealthResponse } from './health.types';

export interface GradeBand {
  letter: string;
  min: number;
  gpa: number;
  color: string;
}

export interface GradebookWeights {
  lessons: number;
  quizzes: number;
  assignments: number;
}

export interface GradebookEvaluationDto {
  lessonPercent: number;
  quizPercent: number | null;
  assignmentPercent: number | null;
  finalScore: number;
  letter: string;
  gpa: number;
  color: string;
}

export interface EnrollmentSummaryDto {
  id: number;
  userId: number;
  userName?: string;
  userEmail?: string;
  courseId: number;
  courseTitle: string;
  courseSlug: string;
  coverUrl: string | null;
  level: string;
  status: string;
  retakesUsed: number;
  retakeLimit: number;
  finishedManually: boolean;
  allowFinishButton: boolean;
  completedLessons: number;
  totalLessons: number;
  progressPercent: number;
  firstLessonId: number | null;
  nextLessonId: number | null;
  expiresAt: string | null;
  completedAt: string | null;
  certificateCode: string | null;
  createdAt: string;
}

export interface CertificateDto {
  certificateCode: string;
  studentName: string;
  studentEmail: string;
  courseId: number;
  courseTitle: string;
  courseSlug: string;
  level: string;
  durationMinutes: number;
  completedAt: string;
  issuedAt: string;
  verifyPath: string;
}

export interface CalendarEventDto {
  uid: string;
  type: 'live' | 'assignment' | 'drip';
  label: string;
  title: string;
  courseId: number;
  courseTitle: string;
  courseSlug: string;
  startsAt: string;
  durationMinutes: number;
  url: string;
  provider?: string;
}

export interface ILearningGrpcClient {
  health(req: HealthRequest): Observable<HealthResponse>;
  enrollCourse(req: { actor: ActorContext; id: number; json: string }): Observable<JsonPayload>;
  getMyLearning(req: { actor: ActorContext }): Observable<JsonPayload>;
  getEnrollmentStatus(req: { actor: ActorContext; id: number }): Observable<JsonPayload>;
  getCoursePlayer(req: { actor: ActorContext; courseSlug: string; lessonId: number }): Observable<JsonPayload>;
  completeLesson(req: { actor: ActorContext; courseId: number; lessonId: number; json: string }): Observable<JsonPayload>;
  trackVideoProgress(req: { actor: ActorContext; courseId: number; lessonId: number; json: string }): Observable<JsonPayload>;
  finishCourse(req: { actor: ActorContext; id: number }): Observable<JsonPayload>;
  retakeCourse(req: { actor: ActorContext; id: number }): Observable<JsonPayload>;
  getCertificateByCode(req: { code: string }): Observable<JsonPayload>;

  startQuizAttempt(req: { actor: ActorContext; courseId: number; childId: number }): Observable<JsonPayload>;
  getQuizAttempt(req: { actor: ActorContext; id: number }): Observable<JsonPayload>;
  checkQuizQuestion(req: { actor: ActorContext; id: number; json: string }): Observable<JsonPayload>;
  submitQuizAttempt(req: { actor: ActorContext; id: number; json: string }): Observable<JsonPayload>;
  listQuizGradingQueue(req: { actor: ActorContext; courseId: number; status: string; page: number; limit: number }): Observable<JsonPayload>;
  gradeQuizAttempt(req: { actor: ActorContext; id: number; json: string }): Observable<JsonPayload>;

  listCourseAssignments(req: { actor: ActorContext; id: number }): Observable<JsonPayload>;
  createAssignment(req: { actor: ActorContext; id: number; json: string }): Observable<JsonPayload>;
  updateAssignment(req: { actor: ActorContext; courseId: number; childId: number; json: string }): Observable<JsonPayload>;
  deleteAssignment(req: { actor: ActorContext; courseId: number; childId: number }): Observable<MessageResponse>;
  submitAssignment(req: { actor: ActorContext; courseId: number; childId: number; json: string }): Observable<JsonPayload>;
  getAssignmentReference(req: { actor: ActorContext; courseId: number; childId: number }): Observable<JsonPayload>;
  getSubmissionFile(req: { actor: ActorContext; id: number }): Observable<JsonPayload>;
  deleteSubmissionFile(req: { actor: ActorContext; id: number }): Observable<JsonPayload>;
  listAdminSubmissions(req: { actor: ActorContext; courseId: number; status: string; page: number; limit: number }): Observable<JsonPayload>;
  gradeSubmission(req: { actor: ActorContext; id: number; json: string }): Observable<JsonPayload>;

  getMyGradebook(req: { actor: ActorContext }): Observable<JsonPayload>;
  getAdminGradebook(req: { actor: ActorContext; courseId: number; search: string }): Observable<JsonPayload>;
  getGradebookConfig(req: EmptyRequest): Observable<JsonPayload>;
  updateGradebookConfig(req: { actor: ActorContext; json: string }): Observable<JsonPayload>;

  listCourseLiveSessions(req: { actor: ActorContext; id: number }): Observable<JsonPayload>;
  createLiveSession(req: { actor: ActorContext; id: number; json: string }): Observable<JsonPayload>;
  updateLiveSession(req: { actor: ActorContext; courseId: number; childId: number; json: string }): Observable<JsonPayload>;
  deleteLiveSession(req: { actor: ActorContext; courseId: number; childId: number }): Observable<MessageResponse>;
  getMyCalendar(req: { actor: ActorContext; month: string }): Observable<JsonPayload>;

  listCourseAnnouncements(req: { id: number }): Observable<JsonPayload>;
  createAnnouncement(req: { actor: ActorContext; id: number; json: string }): Observable<JsonPayload>;
  updateAnnouncement(req: { actor: ActorContext; courseId: number; childId: number; json: string }): Observable<JsonPayload>;
  deleteAnnouncement(req: { actor: ActorContext; courseId: number; childId: number }): Observable<MessageResponse>;

  getMyWishlist(req: { actor: ActorContext }): Observable<JsonPayload>;
  toggleWishlist(req: { actor: ActorContext; id: number }): Observable<JsonPayload>;
  getCourseCommunity(req: { viewerUserId: number; courseId: number; lessonId: number }): Observable<JsonPayload>;
  upsertReview(req: { actor: ActorContext; id: number; json: string }): Observable<JsonPayload>;
  deleteReview(req: { actor: ActorContext; courseId: number; childId: number }): Observable<MessageResponse>;
  createDiscussion(req: { actor: ActorContext; id: number; json: string }): Observable<JsonPayload>;
  updateDiscussion(req: { actor: ActorContext; courseId: number; childId: number; json: string }): Observable<JsonPayload>;
  deleteDiscussion(req: { actor: ActorContext; courseId: number; childId: number }): Observable<MessageResponse>;

  listAdminEnrollments(req: { actor: ActorContext; courseId: number; status: string; search: string; page: number; limit: number }): Observable<JsonPayload>;
  adminGrantEnrollment(req: { actor: ActorContext; json: string }): Observable<JsonPayload>;
  adminBulkEnroll(req: { actor: ActorContext; json: string }): Observable<JsonPayload>;
  adminUpdateEnrollment(req: { actor: ActorContext; id: number; json: string }): Observable<JsonPayload>;

  internalProvisionEnrollments(req: JsonPayload): Observable<JsonPayload>;
  internalRevokeEnrollments(req: JsonPayload): Observable<MessageResponse>;
  internalGetUserCourseStates(req: JsonPayload): Observable<JsonPayload>;
  internalGetAnalytics(req: JsonPayload): Observable<JsonPayload>;
  internalGetPendingReminders(req: EmptyRequest): Observable<JsonPayload>;
}
