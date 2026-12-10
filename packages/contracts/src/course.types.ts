import type { Observable } from 'rxjs';
import type { EmptyRequest, MessageResponse } from './auth.types';
import type { HealthRequest, HealthResponse } from './health.types';

export type TaxonomyType = 'categories' | 'tags';
export type CourseStatus = 'draft' | 'published' | 'archived';
export type CourseLevel = 'beginner' | 'intermediate' | 'advanced';
export type QuestionType = 'single' | 'multiple' | 'boolean' | 'fill_blanks' | 'essay';
export type ContentItemType = 'lesson' | 'quiz' | 'question';
export type MediaKind = 'image' | 'video' | 'audio' | 'document' | 'archive';

export interface CourseFaqItem {
  question: string;
  answer: string;
}

export interface TaxonomyItemDto {
  id: number;
  name: string;
  slug: string;
  courseCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface MediaAssetDto {
  id: number;
  courseId: number | null;
  courseTitle: string | null;
  lessonId: number | null;
  lessonTitle: string | null;
  uploadedBy: number;
  title: string;
  kind: MediaKind | string;
  path: string;
  originalName: string;
  mime: string;
  size: number;
  url: string;
  createdAt: string;
  updatedAt: string;
}

export interface LessonDto {
  id: number;
  sectionId: number | null;
  sectionTitle: string | null;
  courseId: number | null;
  courseTitle: string | null;
  authorId: number | null;
  title: string;
  content: string | null;
  videoUrl: string | null;
  durationMinutes: number;
  position: number;
  dripDays: number;
  availableAt: string | null;
  isPreview: boolean;
  status: string;
  mediaAssets?: MediaAssetDto[];
  createdAt: string;
  updatedAt: string;
}

export interface SectionDto {
  id: number;
  courseId: number;
  title: string;
  position: number;
  lessons: LessonDto[];
  createdAt: string;
  updatedAt: string;
}

export interface QuestionDto {
  id: number;
  authorId: number;
  prompt: string;
  type: QuestionType;
  options: string[];
  correctAnswers: (string | number | boolean)[];
  hint: string | null;
  explanation: string | null;
  points: number;
  quizCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface QuizDto {
  id: number;
  courseId: number | null;
  courseTitle: string | null;
  authorId: number | null;
  title: string;
  description: string | null;
  status: string;
  durationMinutes: number;
  passPercent: number;
  maxAttempts: number;
  retakeLimit: number;
  shuffle: boolean;
  instantCheck: boolean;
  negativeMarking: boolean;
  minusForSkip: boolean;
  partialMarking: boolean;
  questionPoolCount: number | null;
  questionsPerPage: number;
  allowReview: boolean;
  showCorrectAnswers: boolean;
  showExplanations: boolean;
  questionCount: number;
  questionIds: number[];
  questions?: QuestionDto[];
  createdAt: string;
  updatedAt: string;
}

export interface CourseSummaryDto {
  id: number;
  instructorId: number;
  categoryId: number | null;
  coverMediaId: number | null;
  coverUrl: string | null;
  title: string;
  slug: string;
  summary: string;
  level: string;
  language: string;
  status: string;
  price: number;
  salePrice: number | null;
  effectivePrice: number;
  onSale: boolean;
  featured: boolean;
  certificateEnabled: boolean;
  sequential: boolean;
  durationValue: number;
  durationUnit: string;
  totalDurationMinutes: number;
  sectionCount: number;
  lessonCount: number;
  quizCount: number;
  categories: TaxonomyItemDto[];
  tags: TaxonomyItemDto[];
  createdAt: string;
  updatedAt: string;
}

export interface CourseDetailDto extends CourseSummaryDto {
  description: string | null;
  saleStartsAt: string | null;
  saleEndsAt: string | null;
  accessDays: number | null;
  capacity: number | null;
  blockContentAfterExpiry: boolean;
  blockAfterCompletion: boolean;
  allowRepurchase: boolean;
  repurchaseAction: string;
  retakeLimit: number;
  allowFinishButton: boolean;
  featuredReview: string | null;
  externalLink: string | null;
  offlineCourse: boolean;
  requireEnrollment: boolean;
  requirements: string | null;
  targetAudience: string | null;
  keyFeatures: string | null;
  faqs: CourseFaqItem[];
  assessmentMethod: string;
  passingGrade: number;
  allowComments: boolean;
  coInstructorIds: number[];
  prerequisites: Array<{ id: number; title: string; slug: string }>;
  sections: SectionDto[];
  quizzes: QuizDto[];
  mediaAssets: MediaAssetDto[];
}

export interface CourseUpsertPayload {
  title: string;
  slug?: string;
  summary: string;
  description?: string | null;
  level?: CourseLevel;
  language?: string;
  status?: CourseStatus;
  price?: number;
  salePrice?: number | null;
  saleStartsAt?: string | null;
  saleEndsAt?: string | null;
  featured?: boolean;
  certificateEnabled?: boolean;
  sequential?: boolean;
  accessDays?: number | null;
  capacity?: number | null;
  durationValue?: number;
  durationUnit?: string;
  blockContentAfterExpiry?: boolean;
  blockAfterCompletion?: boolean;
  allowRepurchase?: boolean;
  repurchaseAction?: string;
  retakeLimit?: number;
  allowFinishButton?: boolean;
  featuredReview?: string | null;
  externalLink?: string | null;
  offlineCourse?: boolean;
  requireEnrollment?: boolean;
  requirements?: string | null;
  targetAudience?: string | null;
  keyFeatures?: string | null;
  faqs?: CourseFaqItem[];
  assessmentMethod?: string;
  passingGrade?: number;
  allowComments?: boolean;
  coverMediaId?: number | null;
  categoryId?: number | null;
  categoryIds?: number[];
  tagIds?: number[];
  coInstructorIds?: number[];
  prerequisiteIds?: number[];
}

export interface ContentCollectionItemDto {
  id: number;
  collectionId: number;
  itemType: ContentItemType;
  itemId: number;
  position: number;
  label: string;
  meta: string;
  missing: boolean;
}

export interface ContentCollectionDto {
  id: number;
  authorId: number;
  name: string;
  slug: string;
  description: string | null;
  items: ContentCollectionItemDto[];
  createdAt: string;
  updatedAt: string;
}

export interface CourseExportV1 {
  version: 1;
  exportedAt: string;
  course: {
    title: string;
    slug: string;
    summary: string;
    description: string | null;
    level: string;
    language: string;
    price: number;
    certificate_enabled: boolean;
    sequential: boolean;
    access_days: number | null;
    capacity: number | null;
  };
  sections: Array<{
    title: string;
    position: number;
    lessons: Array<{
      title: string;
      content: string | null;
      video_url: string | null;
      duration_minutes: number;
      position: number;
      drip_days: number;
      is_preview: boolean;
      status: string;
    }>;
  }>;
  quizzes: Array<{
    title: string;
    description: string | null;
    status: string;
    duration_minutes: number;
    pass_percent: number;
    max_attempts: number;
    retake_limit: number;
    shuffle: boolean;
    instant_check: boolean;
    negative_marking: boolean;
    minus_for_skip: boolean;
    partial_marking: boolean;
    question_pool_count: number | null;
    questions_per_page: number;
    allow_review: boolean;
    show_correct_answers: boolean;
    show_explanations: boolean;
    questions: Array<{
      prompt: string;
      type: string;
      options: string[];
      correct_answers: (string | number | boolean)[];
      hint: string | null;
      explanation: string | null;
      points: number;
    }>;
  }>;
}

export interface GeneratedOutlineDto {
  provider: string;
  title: string;
  summary: string;
  description: string;
  level: CourseLevel;
  targetAudience: string;
  requirements: string;
  keyFeatures: string;
  sections: Array<{
    title: string;
    lessons: Array<{
      title: string;
      durationMinutes: number;
      summary: string;
    }>;
  }>;
}

export interface GeneratedLessonDto {
  provider: string;
  title: string;
  durationMinutes: number;
  content: string;
}

export interface GeneratedQuizDto {
  provider: string;
  title: string;
  description: string;
  passPercent: number;
  durationMinutes: number;
  questions: Array<{
    prompt: string;
    type: QuestionType;
    options: string[];
    correctAnswers: (string | number | boolean)[];
    hint: string;
    explanation: string;
    points: number;
  }>;
}

export interface AiStudioStatusDto {
  configuredProvider: string;
  activeProvider: string;
  model: string;
  providers: Array<{ key: string; name: string; configured: boolean }>;
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

// gRPC Wire Envelopes
export interface JsonPayload {
  json: string;
}

export interface ActorContext {
  userId: number;
  canManageAll: boolean;
}

export interface ICourseGrpcClient {
  health(req: HealthRequest): Observable<HealthResponse>;
  listPublicCatalog(req: {
    page: number;
    limit: number;
    search: string;
    category: string;
    tag: string;
    level: string;
    price: string;
    featuredOnly: boolean;
    sort: string;
  }): Observable<JsonPayload>;
  getPublicCourseBySlug(req: { slug: string }): Observable<JsonPayload>;
  getPublicLessonPreview(req: { slug: string; lessonId: number }): Observable<JsonPayload>;
  getCoursesByIds(req: { ids: number[] }): Observable<JsonPayload>;
  getInternalCourseCurriculum(req: { id: number }): Observable<JsonPayload>;
  getInternalCourseBySlug(req: { slug: string }): Observable<JsonPayload>;
  getManagedCourseIds(req: { actor: ActorContext }): Observable<JsonPayload>;

  listTaxonomy(req: { type: string }): Observable<JsonPayload>;
  createTaxonomy(req: { type: string; name: string; slug: string }): Observable<JsonPayload>;
  updateTaxonomy(req: { type: string; id: number; name: string; slug: string }): Observable<JsonPayload>;
  deleteTaxonomy(req: { type: string; id: number }): Observable<MessageResponse>;

  listAdminCourses(req: {
    actor: ActorContext;
    page: number;
    limit: number;
    search: string;
    status: string;
    level: string;
  }): Observable<JsonPayload>;
  getAdminCourse(req: { actor: ActorContext; id: number }): Observable<JsonPayload>;
  createCourse(req: { actor: ActorContext; json: string }): Observable<JsonPayload>;
  updateCourse(req: { actor: ActorContext; id: number; json: string }): Observable<JsonPayload>;
  deleteCourse(req: { actor: ActorContext; id: number }): Observable<MessageResponse>;
  duplicateCourse(req: { actor: ActorContext; id: number }): Observable<JsonPayload>;
  exportCourse(req: { actor: ActorContext; id: number }): Observable<JsonPayload>;
  importCourse(req: { actor: ActorContext; json: string }): Observable<JsonPayload>;

  createSection(req: { actor: ActorContext; id: number; json: string }): Observable<JsonPayload>;
  updateSection(req: { actor: ActorContext; parentId: number; childId: number; json: string }): Observable<JsonPayload>;
  deleteSection(req: { actor: ActorContext; parentId: number; childId: number }): Observable<MessageResponse>;
  createCourseLesson(req: { actor: ActorContext; courseId: number; sectionId: number; json: string }): Observable<JsonPayload>;
  updateCourseLesson(req: { actor: ActorContext; courseId: number; sectionId: number; lessonId: number; json: string }): Observable<JsonPayload>;
  deleteCourseLesson(req: { actor: ActorContext; courseId: number; sectionId: number; lessonId: number }): Observable<MessageResponse>;
  attachLessonToSection(req: { actor: ActorContext; courseId: number; sectionId: number; lessonId: number }): Observable<JsonPayload>;
  createCourseQuiz(req: { actor: ActorContext; id: number; json: string }): Observable<JsonPayload>;
  updateCourseQuiz(req: { actor: ActorContext; parentId: number; childId: number; json: string }): Observable<JsonPayload>;
  deleteCourseQuiz(req: { actor: ActorContext; parentId: number; childId: number }): Observable<MessageResponse>;
  attachQuizToCourse(req: { actor: ActorContext; courseId: number; quizId: number }): Observable<JsonPayload>;

  listLessons(req: { actor: ActorContext; page: number; limit: number; search: string; status: string; scope: string }): Observable<JsonPayload>;
  getLesson(req: { actor: ActorContext; id: number }): Observable<JsonPayload>;
  createStandaloneLesson(req: { actor: ActorContext; json: string }): Observable<JsonPayload>;
  updateStandaloneLesson(req: { actor: ActorContext; id: number; json: string }): Observable<JsonPayload>;
  deleteStandaloneLesson(req: { actor: ActorContext; id: number }): Observable<MessageResponse>;

  listQuizzes(req: { actor: ActorContext; page: number; limit: number; search: string; status: string; scope: string }): Observable<JsonPayload>;
  getQuiz(req: { actor: ActorContext; id: number }): Observable<JsonPayload>;
  createStandaloneQuiz(req: { actor: ActorContext; json: string }): Observable<JsonPayload>;
  updateStandaloneQuiz(req: { actor: ActorContext; id: number; json: string }): Observable<JsonPayload>;
  deleteStandaloneQuiz(req: { actor: ActorContext; id: number }): Observable<MessageResponse>;

  listQuestions(req: { actor: ActorContext; page: number; limit: number; search: string; type: string }): Observable<JsonPayload>;
  getQuestion(req: { actor: ActorContext; id: number }): Observable<JsonPayload>;
  createQuestion(req: { actor: ActorContext; json: string }): Observable<JsonPayload>;
  updateQuestion(req: { actor: ActorContext; id: number; json: string }): Observable<JsonPayload>;
  deleteQuestion(req: { actor: ActorContext; id: number }): Observable<MessageResponse>;

  listCollections(req: { actor: ActorContext }): Observable<JsonPayload>;
  createCollection(req: { actor: ActorContext; json: string }): Observable<JsonPayload>;
  updateCollection(req: { actor: ActorContext; id: number; json: string }): Observable<JsonPayload>;
  deleteCollection(req: { actor: ActorContext; id: number }): Observable<MessageResponse>;
  addCollectionItem(req: { actor: ActorContext; id: number; json: string }): Observable<JsonPayload>;
  removeCollectionItem(req: { actor: ActorContext; parentId: number; childId: number }): Observable<MessageResponse>;
  deployCollection(req: { actor: ActorContext; id: number; json: string }): Observable<JsonPayload>;

  listMediaAssets(req: { actor: ActorContext; page: number; limit: number; search: string; courseId: number; lessonId: number; kind: string }): Observable<JsonPayload>;
  getMediaAsset(req: { id: number }): Observable<JsonPayload>;
  registerMediaAsset(req: { actor: ActorContext; json: string }): Observable<JsonPayload>;
  updateMediaAsset(req: { actor: ActorContext; id: number; json: string }): Observable<JsonPayload>;
  deleteMediaAsset(req: { actor: ActorContext; id: number }): Observable<JsonPayload>;

  getAiStudioStatus(req: EmptyRequest): Observable<JsonPayload>;
  generateOutline(req: { actor: ActorContext; json: string }): Observable<JsonPayload>;
  createCourseFromOutline(req: { actor: ActorContext; json: string }): Observable<JsonPayload>;
  generateLesson(req: { actor: ActorContext; json: string }): Observable<JsonPayload>;
  saveGeneratedLesson(req: { actor: ActorContext; json: string }): Observable<JsonPayload>;
  generateQuiz(req: { actor: ActorContext; json: string }): Observable<JsonPayload>;
  saveGeneratedQuiz(req: { actor: ActorContext; json: string }): Observable<JsonPayload>;
}
