export type TaxonomyType = 'categories' | 'tags';
export type QuestionType = 'single' | 'multiple' | 'boolean' | 'fill_blanks' | 'essay';

export interface CourseFaqItem {
  question: string;
  answer: string;
}

export interface TaxonomyItemDto {
  id: number;
  name: string;
  slug: string;
  courseCount: number;
}

export interface MediaAssetDto {
  id: number;
  courseId: number | null;
  courseTitle: string | null;
  lessonId: number | null;
  lessonTitle: string | null;
  title: string;
  kind: string;
  originalName: string;
  mime: string;
  size: number;
  url: string;
  createdAt: string;
}

export interface LessonDto {
  id: number;
  sectionId: number | null;
  sectionTitle: string | null;
  courseId: number | null;
  courseTitle: string | null;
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
}

export interface SectionDto {
  id: number;
  courseId: number;
  title: string;
  position: number;
  lessons: LessonDto[];
}

export interface QuestionDto {
  id: number;
  prompt: string;
  type: QuestionType;
  options: string[];
  correctAnswers: (string | number | boolean)[];
  hint: string | null;
  explanation: string | null;
  points: number;
  quizCount: number;
}

export interface QuizDto {
  id: number;
  courseId: number | null;
  courseTitle: string | null;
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

export interface ContentCollectionItemDto {
  id: number;
  itemType: 'lesson' | 'quiz' | 'question';
  itemId: number;
  position: number;
  label: string;
  meta: string;
  missing: boolean;
}

export interface ContentCollectionDto {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  items: ContentCollectionItemDto[];
}

export interface AiStudioStatusDto {
  configuredProvider: string;
  activeProvider: string;
  model: string;
  providers: Array<{ key: string; name: string; configured: boolean }>;
}

export interface GeneratedOutlineDto {
  provider: string;
  title: string;
  summary: string;
  description: string;
  level: string;
  targetAudience: string;
  requirements: string;
  keyFeatures: string;
  sections: Array<{
    title: string;
    lessons: Array<{ title: string; durationMinutes: number; summary: string }>;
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

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}
