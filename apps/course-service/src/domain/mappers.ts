import type {
  CourseDetailDto,
  CourseSummaryDto,
  LessonDto,
  MediaAssetDto,
  QuestionDto,
  QuestionType,
  QuizDto,
  SectionDto,
  TaxonomyItemDto,
} from '@lokshala/contracts';
import type { Prisma } from '../../generated/prisma';
import { computeEffectivePrice, normalizeFaqs } from './course.helpers';

export const courseSummaryInclude = {
  categories: {
    include: {
      category: { include: { _count: { select: { courses: true } } } },
    },
  },
  tags: {
    include: {
      tag: { include: { _count: { select: { courses: true } } } },
    },
  },
  sections: {
    select: {
      id: true,
      lessons: {
        select: { id: true, durationMinutes: true, status: true },
      },
    },
  },
  _count: {
    select: { sections: true, quizzes: true },
  },
} satisfies Prisma.CourseInclude;

export const courseDetailInclude = {
  ...courseSummaryInclude,
  coInstructors: { select: { userId: true } },
  prerequisites: {
    include: { prerequisite: { select: { id: true, title: true, slug: true } } },
  },
  sections: {
    orderBy: [{ position: 'asc' }, { id: 'asc' }],
    include: {
      lessons: {
        orderBy: [{ position: 'asc' }, { id: 'asc' }],
        include: {
          mediaAssets: {
            orderBy: { id: 'asc' },
          },
        },
      },
    },
  },
  quizzes: {
    orderBy: { id: 'asc' },
    include: {
      questions: { select: { questionId: true } },
    },
  },
  mediaAssets: {
    orderBy: { id: 'desc' },
    include: {
      course: { select: { title: true } },
      lesson: { select: { title: true } },
    },
  },
} satisfies Prisma.CourseInclude;

export type PrismaCourseSummary = Prisma.CourseGetPayload<{ include: typeof courseSummaryInclude }>;
export type PrismaCourseDetail = Prisma.CourseGetPayload<{ include: typeof courseDetailInclude }>;

export function mediaPublicUrl(id: number): string {
  return `/api/v1/media/${id}`;
}

export function mapMediaAsset(asset: {
  id: number;
  courseId: number | null;
  lessonId: number | null;
  uploadedBy: number;
  title: string;
  kind: string;
  path: string;
  originalName: string;
  mime: string;
  size: bigint;
  createdAt: Date;
  updatedAt: Date;
  course?: { title: string } | null;
  lesson?: { title: string } | null;
}): MediaAssetDto {
  return {
    id: asset.id,
    courseId: asset.courseId,
    courseTitle: asset.course?.title ?? null,
    lessonId: asset.lessonId,
    lessonTitle: asset.lesson?.title ?? null,
    uploadedBy: asset.uploadedBy,
    title: asset.title,
    kind: asset.kind,
    path: asset.path,
    originalName: asset.originalName,
    mime: asset.mime,
    size: Number(asset.size),
    url: mediaPublicUrl(asset.id),
    createdAt: asset.createdAt.toISOString(),
    updatedAt: asset.updatedAt.toISOString(),
  };
}

export function mapTaxonomyItem(row: {
  id: number;
  name: string;
  slug: string;
  createdAt: Date;
  updatedAt: Date;
  _count?: { courses: number };
}): TaxonomyItemDto {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    courseCount: row._count?.courses ?? 0,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function mapLesson(
  lesson: {
    id: number;
    sectionId: number | null;
    authorId: number | null;
    title: string;
    content: string | null;
    videoUrl: string | null;
    durationMinutes: number;
    position: number;
    dripDays: number;
    availableAt: Date | null;
    isPreview: boolean;
    status: string;
    createdAt: Date;
    updatedAt: Date;
    section?: { title: string; courseId: number; course?: { title: string } | null } | null;
    mediaAssets?: Parameters<typeof mapMediaAsset>[0][];
  },
  redactLocked = false,
): LessonDto {
  const locked = redactLocked && !lesson.isPreview;
  return {
    id: lesson.id,
    sectionId: lesson.sectionId,
    sectionTitle: lesson.section?.title ?? null,
    courseId: lesson.section?.courseId ?? null,
    courseTitle: lesson.section?.course?.title ?? null,
    authorId: lesson.authorId,
    title: lesson.title,
    content: locked ? null : lesson.content,
    videoUrl: locked ? null : lesson.videoUrl,
    durationMinutes: lesson.durationMinutes,
    position: lesson.position,
    dripDays: lesson.dripDays,
    availableAt: lesson.availableAt ? lesson.availableAt.toISOString() : null,
    isPreview: lesson.isPreview,
    status: lesson.status,
    ...(lesson.mediaAssets
      ? { mediaAssets: locked ? [] : lesson.mediaAssets.map(mapMediaAsset) }
      : {}),
    createdAt: lesson.createdAt.toISOString(),
    updatedAt: lesson.updatedAt.toISOString(),
  };
}

export function mapQuestion(row: {
  id: number;
  authorId: number;
  prompt: string;
  type: string;
  options: unknown;
  correctAnswers: unknown;
  hint: string | null;
  explanation: string | null;
  points: number;
  createdAt: Date;
  updatedAt: Date;
  _count?: { quizzes: number };
}): QuestionDto {
  return {
    id: row.id,
    authorId: row.authorId,
    prompt: row.prompt,
    type: row.type as QuestionType,
    options: Array.isArray(row.options) ? row.options.map((v) => String(v)) : [],
    correctAnswers: Array.isArray(row.correctAnswers)
      ? (row.correctAnswers as (string | number | boolean)[])
      : [],
    hint: row.hint,
    explanation: row.explanation,
    points: row.points,
    quizCount: row._count?.quizzes ?? 0,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function mapQuiz(row: {
  id: number;
  courseId: number | null;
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
  createdAt: Date;
  updatedAt: Date;
  course?: { title: string } | null;
  questions?: Array<{ questionId: number; question?: Parameters<typeof mapQuestion>[0] }>;
}): QuizDto {
  const links = row.questions ?? [];
  const populated = links
    .map((l) => l.question)
    .filter((q): q is Parameters<typeof mapQuestion>[0] => Boolean(q));

  return {
    id: row.id,
    courseId: row.courseId,
    courseTitle: row.course?.title ?? null,
    authorId: row.authorId,
    title: row.title,
    description: row.description,
    status: row.status,
    durationMinutes: row.durationMinutes,
    passPercent: row.passPercent,
    maxAttempts: row.maxAttempts,
    retakeLimit: row.retakeLimit,
    shuffle: row.shuffle,
    instantCheck: row.instantCheck,
    negativeMarking: row.negativeMarking,
    minusForSkip: row.minusForSkip,
    partialMarking: row.partialMarking,
    questionPoolCount: row.questionPoolCount,
    questionsPerPage: row.questionsPerPage,
    allowReview: row.allowReview,
    showCorrectAnswers: row.showCorrectAnswers,
    showExplanations: row.showExplanations,
    questionCount: links.length,
    questionIds: links.map((l) => l.questionId),
    ...(populated.length > 0 ? { questions: populated.map(mapQuestion) } : {}),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function mapCourseSummary(
  course: PrismaCourseSummary,
  onlyPublishedLessons = false,
): CourseSummaryDto {
  const { effectivePrice, onSale } = computeEffectivePrice(
    course.price,
    course.salePrice,
    course.saleStartsAt,
    course.saleEndsAt,
  );
  let lessonCount = 0;
  let totalDurationMinutes = 0;
  for (const section of course.sections) {
    for (const lesson of section.lessons) {
      if (onlyPublishedLessons && lesson.status !== 'published') continue;
      lessonCount++;
      totalDurationMinutes += lesson.durationMinutes;
    }
  }

  return {
    id: course.id,
    instructorId: course.instructorId,
    categoryId: course.categoryId,
    coverMediaId: course.coverMediaId,
    coverUrl: course.coverMediaId ? mediaPublicUrl(course.coverMediaId) : null,
    title: course.title,
    slug: course.slug,
    summary: course.summary,
    level: course.level,
    language: course.language,
    status: course.status,
    price: course.price,
    salePrice: course.salePrice,
    effectivePrice,
    onSale,
    featured: course.featured,
    certificateEnabled: course.certificateEnabled,
    sequential: course.sequential,
    durationValue: course.durationValue,
    durationUnit: course.durationUnit,
    totalDurationMinutes,
    sectionCount: course._count.sections,
    lessonCount,
    quizCount: course._count.quizzes,
    categories: course.categories.map((cc) => mapTaxonomyItem(cc.category)),
    tags: course.tags.map((ct) => mapTaxonomyItem(ct.tag)),
    createdAt: course.createdAt.toISOString(),
    updatedAt: course.updatedAt.toISOString(),
  };
}

export function mapCourseDetail(
  course: PrismaCourseDetail,
  publicView = false,
): CourseDetailDto {
  const base = mapCourseSummary(course, publicView);
  const sections: SectionDto[] = course.sections.map((section) => ({
    id: section.id,
    courseId: section.courseId,
    title: section.title,
    position: section.position,
    lessons: section.lessons
      .filter((l) => !publicView || l.status === 'published')
      .map((l) => mapLesson(l, publicView)),
    createdAt: section.createdAt.toISOString(),
    updatedAt: section.updatedAt.toISOString(),
  }));

  const quizzes = course.quizzes
    .filter((q) => !publicView || q.status === 'published')
    .map(mapQuiz);

  return {
    ...base,
    quizCount: quizzes.length,
    description: course.description,
    saleStartsAt: course.saleStartsAt ? course.saleStartsAt.toISOString() : null,
    saleEndsAt: course.saleEndsAt ? course.saleEndsAt.toISOString() : null,
    accessDays: course.accessDays,
    capacity: course.capacity,
    blockContentAfterExpiry: course.blockContentAfterExpiry,
    blockAfterCompletion: course.blockAfterCompletion,
    allowRepurchase: course.allowRepurchase,
    repurchaseAction: course.repurchaseAction,
    retakeLimit: course.retakeLimit,
    allowFinishButton: course.allowFinishButton,
    featuredReview: course.featuredReview,
    externalLink: course.externalLink,
    offlineCourse: course.offlineCourse,
    requireEnrollment: course.requireEnrollment,
    requirements: course.requirements,
    targetAudience: course.targetAudience,
    keyFeatures: course.keyFeatures,
    faqs: normalizeFaqs(course.faqs),
    assessmentMethod: course.assessmentMethod,
    passingGrade: course.passingGrade,
    allowComments: course.allowComments,
    coInstructorIds: course.coInstructors.map((ci) => ci.userId),
    prerequisites: course.prerequisites.map((p) => p.prerequisite),
    sections,
    quizzes,
    mediaAssets: publicView
      ? course.mediaAssets.filter((m) => m.id === course.coverMediaId).map(mapMediaAsset)
      : course.mediaAssets.map(mapMediaAsset),
  };
}
