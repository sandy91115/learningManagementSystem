import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import type { CourseSummaryDto } from '../models/course.models';

export interface EnrollmentSummary {
  id: number;
  courseId: number;
  courseTitle: string;
  courseSlug: string;
  coverUrl: string | null;
  level: string;
  status: string;
  retakesUsed: number;
  retakeLimit: number;
  completedLessons: number;
  totalLessons: number;
  progressPercent: number;
  firstLessonId: number | null;
  nextLessonId: number | null;
  expiresAt: string | null;
  completedAt: string | null;
  certificateCode: string | null;
}

export interface CertificateInfo {
  certificateCode: string;
  studentName: string;
  studentEmail: string;
  courseId: number;
  courseTitle: string;
  courseSlug: string;
  level: string;
  durationMinutes: number;
  completedAt: string;
  verifyPath: string;
}

@Injectable({ providedIn: 'root' })
export class LearningApi {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiBaseUrl;
  private readonly origin = environment.apiBaseUrl.replace(/\/api\/v1$/, '');

  fileUrl(path: string): string {
    return `${this.origin}${path}`;
  }

  certificatePdfUrl(code: string): string {
    return `${this.base}/certificates/${encodeURIComponent(code)}/pdf`;
  }

  // ---- Enrollments & Player ----

  getMyLearning() {
    return firstValueFrom(this.http.get<{ enrollments: EnrollmentSummary[] }>(`${this.base}/my-learning`));
  }

  getEnrollmentStatus(courseId: number) {
    return firstValueFrom(
      this.http.get<{ enrolled: boolean; enrollment: EnrollmentSummary | null }>(
        `${this.base}/courses/${courseId}/enrollment`,
      ),
    );
  }

  enroll(courseId: number) {
    return firstValueFrom(
      this.http.post<{ enrollment: EnrollmentSummary; message: string }>(
        `${this.base}/courses/${courseId}/enroll`,
        {},
      ),
    );
  }

  finishCourse(courseId: number) {
    return firstValueFrom(
      this.http.post<{ message: string; certificateCode: string | null }>(
        `${this.base}/courses/${courseId}/finish`,
        {},
      ),
    );
  }

  retakeCourse(courseId: number) {
    return firstValueFrom(
      this.http.post<{ message: string }>(`${this.base}/courses/${courseId}/retake`, {}),
    );
  }

  getPlayer(slug: string, lessonId?: number) {
    const url = lessonId
      ? `${this.base}/learn/${encodeURIComponent(slug)}/lessons/${lessonId}`
      : `${this.base}/learn/${encodeURIComponent(slug)}`;
    return firstValueFrom(this.http.get<any>(url));
  }

  saveLessonProgress(courseId: number, lessonId: number, payload: { completed?: boolean; notes?: string }) {
    return firstValueFrom(
      this.http.put<any>(`${this.base}/learn/${courseId}/lessons/${lessonId}`, payload),
    );
  }

  trackVideo(courseId: number, lessonId: number, watchedSeconds: number, videoDurationSeconds: number) {
    return firstValueFrom(
      this.http.post<any>(`${this.base}/learn/${courseId}/lessons/${lessonId}/progress`, {
        watchedSeconds,
        videoDurationSeconds,
      }),
    );
  }

  getCertificate(code: string) {
    return firstValueFrom(
      this.http.get<{ certificate: CertificateInfo }>(`${this.base}/certificates/${encodeURIComponent(code)}`),
    );
  }

  // ---- Quiz Attempts ----

  startQuiz(courseId: number, quizId: number) {
    return firstValueFrom(
      this.http.post<any>(`${this.base}/courses/${courseId}/quizzes/${quizId}/attempts`, {}),
    );
  }

  getAttempt(attemptId: number) {
    return firstValueFrom(this.http.get<any>(`${this.base}/attempts/${attemptId}`));
  }

  checkQuestion(attemptId: number, questionId: number, answer: (string | number | boolean)[]) {
    return firstValueFrom(
      this.http.post<any>(`${this.base}/attempts/${attemptId}/check`, { questionId, answer }),
    );
  }

  submitAttempt(attemptId: number, answers: Record<string, (string | number | boolean)[]>) {
    return firstValueFrom(
      this.http.put<any>(`${this.base}/attempts/${attemptId}`, { answers }),
    );
  }

  // ---- Assignments ----

  submitAssignment(courseId: number, assignmentId: number, body: string, files: File[]) {
    const form = new FormData();
    form.append('body', body);
    for (const f of files) form.append('files', f);
    return firstValueFrom(
      this.http.post<{ submission: any; message: string }>(
        `${this.base}/courses/${courseId}/assignments/${assignmentId}`,
        form,
      ),
    );
  }

  deleteSubmissionFile(fileId: number) {
    return firstValueFrom(this.http.delete<{ message: string }>(`${this.base}/submission-files/${fileId}`));
  }

  downloadAuthorizedBlob(urlPath: string) {
    return firstValueFrom(this.http.get(this.fileUrl(urlPath), { responseType: 'blob' }));
  }

  // ---- Gradebook & Calendar ----

  getMyGradebook() {
    return firstValueFrom(this.http.get<any>(`${this.base}/gradebook`));
  }

  getMyCalendar(month = '') {
    let params = new HttpParams();
    if (month) params = params.set('month', month);
    return firstValueFrom(this.http.get<{ month: string; events: any[] }>(`${this.base}/calendar`, { params }));
  }

  exportCalendarIcs() {
    return firstValueFrom(this.http.get(`${this.base}/calendar/export.ics`, { responseType: 'blob' }));
  }

  // ---- Community ----

  getMyWishlist() {
    return firstValueFrom(this.http.get<{ items: CourseSummaryDto[] }>(`${this.base}/wishlist`));
  }

  toggleWishlist(courseId: number) {
    return firstValueFrom(
      this.http.post<{ wishlisted: boolean; message: string }>(
        `${this.base}/courses/${courseId}/wishlist`,
        {},
      ),
    );
  }

  getCommunity(courseId: number, lessonId = 0) {
    let params = new HttpParams();
    if (lessonId > 0) params = params.set('lessonId', lessonId);
    return firstValueFrom(this.http.get<any>(`${this.base}/courses/${courseId}/community`, { params }));
  }

  upsertReview(courseId: number, rating: number, body: string) {
    return firstValueFrom(
      this.http.post<{ message: string }>(`${this.base}/courses/${courseId}/reviews`, { rating, body }),
    );
  }

  createDiscussion(courseId: number, payload: { body: string; lessonId?: number | null; parentId?: number | null }) {
    return firstValueFrom(this.http.post(`${this.base}/courses/${courseId}/discussions`, payload));
  }

  toggleResolved(courseId: number, discussionId: number, resolved: boolean) {
    return firstValueFrom(
      this.http.put(`${this.base}/courses/${courseId}/discussions/${discussionId}`, { resolved }),
    );
  }

  deleteDiscussion(courseId: number, discussionId: number) {
    return firstValueFrom(this.http.delete(`${this.base}/courses/${courseId}/discussions/${discussionId}`));
  }

  // ---- Admin Delivery & Grading ----

  listCourseAssignments(courseId: number) {
    return firstValueFrom(this.http.get<{ items: any[] }>(`${this.base}/admin/courses/${courseId}/assignments`));
  }

  createAssignment(courseId: number, payload: Record<string, unknown>) {
    return firstValueFrom(this.http.post(`${this.base}/admin/courses/${courseId}/assignments`, payload));
  }

  deleteAssignment(courseId: number, assignmentId: number) {
    return firstValueFrom(
      this.http.delete(`${this.base}/admin/courses/${courseId}/assignments/${assignmentId}`),
    );
  }

  listLiveSessions(courseId: number) {
    return firstValueFrom(this.http.get<{ items: any[] }>(`${this.base}/admin/courses/${courseId}/live-sessions`));
  }

  createLiveSession(courseId: number, payload: Record<string, unknown>) {
    return firstValueFrom(this.http.post(`${this.base}/admin/courses/${courseId}/live-sessions`, payload));
  }

  deleteLiveSession(courseId: number, sessionId: number) {
    return firstValueFrom(
      this.http.delete(`${this.base}/admin/courses/${courseId}/live-sessions/${sessionId}`),
    );
  }

  listAnnouncements(courseId: number) {
    return firstValueFrom(this.http.get<{ items: any[] }>(`${this.base}/courses/${courseId}/announcements`));
  }

  createAnnouncement(courseId: number, payload: { title: string; body: string }) {
    return firstValueFrom(this.http.post(`${this.base}/admin/courses/${courseId}/announcements`, payload));
  }

  deleteAnnouncement(courseId: number, id: number) {
    return firstValueFrom(this.http.delete(`${this.base}/admin/courses/${courseId}/announcements/${id}`));
  }

  listAdminSubmissions(query: { courseId?: number; status?: string }) {
    let params = new HttpParams();
    if (query.courseId) params = params.set('courseId', query.courseId);
    if (query.status) params = params.set('status', query.status);
    return firstValueFrom(this.http.get<{ items: any[]; total: number }>(`${this.base}/admin/submissions`, { params }));
  }

  gradeSubmission(id: number, grade: number, feedback: string) {
    return firstValueFrom(
      this.http.put<{ message: string }>(`${this.base}/admin/submissions/${id}`, { grade, feedback }),
    );
  }

  listQuizGrading(query: { courseId?: number; status?: string }) {
    let params = new HttpParams();
    if (query.courseId) params = params.set('courseId', query.courseId);
    if (query.status) params = params.set('status', query.status);
    return firstValueFrom(this.http.get<{ items: any[]; total: number }>(`${this.base}/admin/quiz-grading`, { params }));
  }

  gradeQuizAttempt(attemptId: number, manualScores: Record<string, number>) {
    return firstValueFrom(
      this.http.put<{ message: string }>(`${this.base}/admin/quiz-grading/${attemptId}`, { manualScores }),
    );
  }

  getAdminGradebook(query: { courseId?: number; search?: string }) {
    let params = new HttpParams();
    if (query.courseId) params = params.set('courseId', query.courseId);
    if (query.search) params = params.set('search', query.search);
    return firstValueFrom(this.http.get<any>(`${this.base}/admin/gradebook`, { params }));
  }

  exportAdminGradebookCsv(query: { courseId?: number; search?: string }) {
    let params = new HttpParams();
    if (query.courseId) params = params.set('courseId', query.courseId);
    if (query.search) params = params.set('search', query.search);
    return firstValueFrom(
      this.http.get(`${this.base}/admin/gradebook/export`, { params, responseType: 'blob' }),
    );
  }

  updateGradebookWeights(weights: { lessons: number; quizzes: number; assignments: number }) {
    return firstValueFrom(this.http.put<any>(`${this.base}/admin/gradebook/config`, { weights }));
  }

  listEnrollments(query: { courseId?: number; status?: string; search?: string }) {
    let params = new HttpParams();
    if (query.courseId) params = params.set('courseId', query.courseId);
    if (query.status) params = params.set('status', query.status);
    if (query.search) params = params.set('search', query.search);
    return firstValueFrom(this.http.get<{ items: any[]; total: number }>(`${this.base}/admin/enrollments`, { params }));
  }

  grantEnrollment(payload: { courseId: number; email: string; expiresAt?: string | null }) {
    return firstValueFrom(this.http.post<{ message: string }>(`${this.base}/admin/enrollments`, payload));
  }

  bulkEnroll(payload: { courseId: number; emails: string[] }) {
    return firstValueFrom(
      this.http.post<{ message: string; notFound: string[] }>(`${this.base}/admin/enrollments/bulk`, payload),
    );
  }

  updateEnrollment(id: number, payload: { status?: string; expiresAt?: string | null }) {
    return firstValueFrom(this.http.put<{ message: string }>(`${this.base}/admin/enrollments/${id}`, payload));
  }
}
