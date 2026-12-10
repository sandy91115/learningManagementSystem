import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import type {
  AiStudioStatusDto,
  ContentCollectionDto,
  CourseDetailDto,
  CourseSummaryDto,
  GeneratedLessonDto,
  GeneratedOutlineDto,
  GeneratedQuizDto,
  LessonDto,
  MediaAssetDto,
  Paginated,
  QuestionDto,
  QuizDto,
  SectionDto,
  TaxonomyItemDto,
  TaxonomyType,
} from '../models/course.models';

@Injectable({ providedIn: 'root' })
export class CourseApi {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiBaseUrl;
  private readonly origin = environment.apiBaseUrl.replace(/\/api\/v1$/, '');

  mediaUrl(pathOrUrl: string | null | undefined): string {
    if (!pathOrUrl) return '';
    if (pathOrUrl.startsWith('http://') || pathOrUrl.startsWith('https://')) return pathOrUrl;
    return `${this.origin}${pathOrUrl}`;
  }

  formatPrice(paiseOrUnits: number): string {
    if (!paiseOrUnits || paiseOrUnits <= 0) return 'Free';
    return `₹${(paiseOrUnits / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
  }

  // ---- Public Catalog ----

  listPublicCourses(query: {
    page?: number;
    limit?: number;
    search?: string;
    category?: string;
    tag?: string;
    level?: string;
    price?: string;
    sort?: string;
  }) {
    return firstValueFrom(
      this.http.get<Paginated<CourseSummaryDto>>(`${this.base}/courses`, {
        params: this.toParams(query),
      }),
    );
  }

  getPublicCourse(slug: string) {
    return firstValueFrom(
      this.http.get<{ course: CourseDetailDto }>(`${this.base}/courses/${encodeURIComponent(slug)}`),
    );
  }

  previewLesson(slug: string, lessonId: number) {
    return firstValueFrom(
      this.http.get<{ lesson: LessonDto; courseTitle: string }>(
        `${this.base}/courses/${encodeURIComponent(slug)}/lessons/${lessonId}/preview`,
      ),
    );
  }

  listPublicTaxonomy(type: TaxonomyType) {
    return firstValueFrom(
      this.http.get<{ items: TaxonomyItemDto[] }>(`${this.base}/taxonomy/${type}`),
    );
  }

  // ---- Admin Courses & Transfer ----

  listAdminCourses(query: { page?: number; limit?: number; search?: string; status?: string; level?: string }) {
    return firstValueFrom(
      this.http.get<Paginated<CourseSummaryDto>>(`${this.base}/admin/courses`, {
        params: this.toParams(query),
      }),
    );
  }

  getAdminCourse(id: number) {
    return firstValueFrom(this.http.get<{ course: CourseDetailDto }>(`${this.base}/admin/courses/${id}`));
  }

  createCourse(payload: Record<string, unknown>) {
    return firstValueFrom(this.http.post<{ course: CourseDetailDto }>(`${this.base}/admin/courses`, payload));
  }

  updateCourse(id: number, payload: Record<string, unknown>) {
    return firstValueFrom(this.http.put<{ course: CourseDetailDto }>(`${this.base}/admin/courses/${id}`, payload));
  }

  deleteCourse(id: number) {
    return firstValueFrom(this.http.delete<{ message: string }>(`${this.base}/admin/courses/${id}`));
  }

  duplicateCourse(id: number) {
    return firstValueFrom(
      this.http.post<{ course: CourseDetailDto }>(`${this.base}/admin/courses/${id}/duplicate`, {}),
    );
  }

  exportCourseBlob(id: number) {
    return firstValueFrom(
      this.http.get(`${this.base}/admin/courses/${id}/export`, { responseType: 'blob' }),
    );
  }

  importCourseFile(file: File) {
    const form = new FormData();
    form.append('file', file);
    return firstValueFrom(this.http.post<{ course: CourseDetailDto }>(`${this.base}/admin/courses/import`, form));
  }

  // ---- Curriculum ----

  createSection(courseId: number, title: string) {
    return firstValueFrom(
      this.http.post<{ section: SectionDto }>(`${this.base}/admin/courses/${courseId}/sections`, { title }),
    );
  }

  updateSection(courseId: number, sectionId: number, title: string) {
    return firstValueFrom(
      this.http.put<{ section: SectionDto }>(
        `${this.base}/admin/courses/${courseId}/sections/${sectionId}`,
        { title },
      ),
    );
  }

  deleteSection(courseId: number, sectionId: number) {
    return firstValueFrom(
      this.http.delete<{ message: string }>(`${this.base}/admin/courses/${courseId}/sections/${sectionId}`),
    );
  }

  createCourseLesson(courseId: number, sectionId: number, payload: Record<string, unknown>) {
    return firstValueFrom(
      this.http.post<{ lesson: LessonDto }>(
        `${this.base}/admin/courses/${courseId}/sections/${sectionId}/lessons`,
        payload,
      ),
    );
  }

  updateCourseLesson(courseId: number, sectionId: number, lessonId: number, payload: Record<string, unknown>) {
    return firstValueFrom(
      this.http.put<{ lesson: LessonDto }>(
        `${this.base}/admin/courses/${courseId}/sections/${sectionId}/lessons/${lessonId}`,
        payload,
      ),
    );
  }

  deleteCourseLesson(courseId: number, sectionId: number, lessonId: number) {
    return firstValueFrom(
      this.http.delete<{ message: string }>(
        `${this.base}/admin/courses/${courseId}/sections/${sectionId}/lessons/${lessonId}`,
      ),
    );
  }

  attachLesson(courseId: number, sectionId: number, lessonId: number) {
    return firstValueFrom(
      this.http.post<{ lesson: LessonDto }>(
        `${this.base}/admin/courses/${courseId}/sections/${sectionId}/lessons/attach`,
        { id: lessonId },
      ),
    );
  }

  createCourseQuiz(courseId: number, payload: Record<string, unknown>) {
    return firstValueFrom(
      this.http.post<{ quiz: QuizDto }>(`${this.base}/admin/courses/${courseId}/quizzes`, payload),
    );
  }

  attachQuiz(courseId: number, quizId: number) {
    return firstValueFrom(
      this.http.post<{ quiz: QuizDto }>(`${this.base}/admin/courses/${courseId}/quizzes/attach`, {
        id: quizId,
      }),
    );
  }

  deleteCourseQuiz(courseId: number, quizId: number) {
    return firstValueFrom(
      this.http.delete<{ message: string }>(`${this.base}/admin/courses/${courseId}/quizzes/${quizId}`),
    );
  }

  // ---- Libraries ----

  listLessons(query: { search?: string; status?: string; scope?: string; limit?: number }) {
    return firstValueFrom(
      this.http.get<Paginated<LessonDto>>(`${this.base}/admin/lessons`, { params: this.toParams(query) }),
    );
  }

  createLesson(payload: Record<string, unknown>) {
    return firstValueFrom(this.http.post<{ lesson: LessonDto }>(`${this.base}/admin/lessons`, payload));
  }

  updateLesson(id: number, payload: Record<string, unknown>) {
    return firstValueFrom(this.http.put<{ lesson: LessonDto }>(`${this.base}/admin/lessons/${id}`, payload));
  }

  deleteLesson(id: number) {
    return firstValueFrom(this.http.delete<{ message: string }>(`${this.base}/admin/lessons/${id}`));
  }

  listQuizzes(query: { search?: string; status?: string; scope?: string; limit?: number }) {
    return firstValueFrom(
      this.http.get<Paginated<QuizDto>>(`${this.base}/admin/quizzes`, { params: this.toParams(query) }),
    );
  }

  createQuiz(payload: Record<string, unknown>) {
    return firstValueFrom(this.http.post<{ quiz: QuizDto }>(`${this.base}/admin/quizzes`, payload));
  }

  updateQuiz(id: number, payload: Record<string, unknown>) {
    return firstValueFrom(this.http.put<{ quiz: QuizDto }>(`${this.base}/admin/quizzes/${id}`, payload));
  }

  deleteQuiz(id: number) {
    return firstValueFrom(this.http.delete<{ message: string }>(`${this.base}/admin/quizzes/${id}`));
  }

  // ---- Question Bank ----

  listQuestions(query: { search?: string; type?: string; limit?: number }) {
    return firstValueFrom(
      this.http.get<Paginated<QuestionDto>>(`${this.base}/admin/questions`, { params: this.toParams(query) }),
    );
  }

  createQuestion(payload: Record<string, unknown>) {
    return firstValueFrom(this.http.post<{ question: QuestionDto }>(`${this.base}/admin/questions`, payload));
  }

  updateQuestion(id: number, payload: Record<string, unknown>) {
    return firstValueFrom(this.http.put<{ question: QuestionDto }>(`${this.base}/admin/questions/${id}`, payload));
  }

  deleteQuestion(id: number) {
    return firstValueFrom(this.http.delete<{ message: string }>(`${this.base}/admin/questions/${id}`));
  }

  // ---- Content Bank ----

  listCollections() {
    return firstValueFrom(this.http.get<{ collections: ContentCollectionDto[] }>(`${this.base}/admin/content-bank`));
  }

  createCollection(payload: { name: string; description?: string }) {
    return firstValueFrom(this.http.post(`${this.base}/admin/content-bank`, payload));
  }

  deleteCollection(id: number) {
    return firstValueFrom(this.http.delete<{ message: string }>(`${this.base}/admin/content-bank/${id}`));
  }

  addCollectionItem(collectionId: number, itemType: 'lesson' | 'quiz' | 'question', itemId: number) {
    return firstValueFrom(
      this.http.post(`${this.base}/admin/content-bank/${collectionId}/items`, { itemType, itemId }),
    );
  }

  removeCollectionItem(collectionId: number, itemId: number) {
    return firstValueFrom(
      this.http.delete<{ message: string }>(`${this.base}/admin/content-bank/${collectionId}/items/${itemId}`),
    );
  }

  deployCollection(collectionId: number, payload: { courseId: number; newSectionTitle?: string }) {
    return firstValueFrom(
      this.http.post<{ message: string }>(`${this.base}/admin/content-bank/${collectionId}/deploy`, payload),
    );
  }

  // ---- Taxonomy ----

  listTaxonomy(type: TaxonomyType) {
    return firstValueFrom(this.http.get<{ items: TaxonomyItemDto[] }>(`${this.base}/admin/taxonomy/${type}`));
  }

  createTaxonomy(type: TaxonomyType, name: string, slug?: string) {
    return firstValueFrom(
      this.http.post<{ item: TaxonomyItemDto }>(`${this.base}/admin/taxonomy/${type}`, {
        name,
        ...(slug ? { slug } : {}),
      }),
    );
  }

  updateTaxonomy(type: TaxonomyType, id: number, name: string, slug?: string) {
    return firstValueFrom(
      this.http.put<{ item: TaxonomyItemDto }>(`${this.base}/admin/taxonomy/${type}/${id}`, {
        name,
        ...(slug ? { slug } : {}),
      }),
    );
  }

  deleteTaxonomy(type: TaxonomyType, id: number) {
    return firstValueFrom(this.http.delete<{ message: string }>(`${this.base}/admin/taxonomy/${type}/${id}`));
  }

  // ---- Media Library ----

  listMedia(query: { search?: string; kind?: string; courseId?: number; limit?: number }) {
    return firstValueFrom(
      this.http.get<Paginated<MediaAssetDto>>(`${this.base}/admin/media`, { params: this.toParams(query) }),
    );
  }

  uploadMedia(form: FormData) {
    return firstValueFrom(this.http.post<{ asset: MediaAssetDto }>(`${this.base}/admin/media/upload`, form));
  }

  deleteMedia(id: number) {
    return firstValueFrom(this.http.delete<{ message: string }>(`${this.base}/admin/media/${id}`));
  }

  // ---- AI Studio ----

  aiStatus() {
    return firstValueFrom(this.http.get<AiStudioStatusDto>(`${this.base}/admin/ai-studio/status`));
  }

  generateOutline(payload: { topic: string; level: string; modules: number; audience?: string }) {
    return firstValueFrom(this.http.post<GeneratedOutlineDto>(`${this.base}/admin/ai-studio/outline`, payload));
  }

  createCourseFromOutline(outline: GeneratedOutlineDto) {
    return firstValueFrom(
      this.http.post<{ course: CourseDetailDto }>(`${this.base}/admin/ai-studio/outline/create`, outline),
    );
  }

  generateLesson(payload: { title: string; objectives?: string; tone: string }) {
    return firstValueFrom(this.http.post<GeneratedLessonDto>(`${this.base}/admin/ai-studio/lesson`, payload));
  }

  saveGeneratedLesson(payload: { title: string; content: string; durationMinutes: number; sectionId?: number | null }) {
    return firstValueFrom(this.http.post<{ lesson: LessonDto }>(`${this.base}/admin/ai-studio/lesson/save`, payload));
  }

  generateQuiz(payload: { topic: string; count: number; difficulty: string }) {
    return firstValueFrom(this.http.post<GeneratedQuizDto>(`${this.base}/admin/ai-studio/quiz`, payload));
  }

  saveGeneratedQuiz(payload: GeneratedQuizDto & { courseId?: number | null }) {
    return firstValueFrom(this.http.post<{ quiz: QuizDto }>(`${this.base}/admin/ai-studio/quiz/save`, payload));
  }

  private toParams(obj: Record<string, string | number | boolean | undefined>): HttpParams {
    let params = new HttpParams();
    for (const [key, value] of Object.entries(obj)) {
      if (value !== undefined && value !== '' && value !== null) {
        params = params.set(key, String(value));
      }
    }
    return params;
  }
}
