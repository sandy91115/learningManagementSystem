import { Controller } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  GRPC_SERVICES,
  type ActorContext,
  type CourseExportV1,
  type CourseUpsertPayload,
  type GeneratedOutlineDto,
  type GeneratedQuizDto,
  type JsonPayload,
  type MessageResponse,
} from '@lokshala/contracts';
import { normalizeActor, parseJsonPayload, toJsonPayload } from './domain/course.helpers';
import { AiStudioService } from './services/ai-studio.service';
import { ContentBankService } from './services/content-bank.service';
import { CourseTransferService } from './services/course-transfer.service';
import { CourseService } from './services/course.service';
import { CurriculumService, type LessonInput, type QuizInput } from './services/curriculum.service';
import { MediaAssetService } from './services/media-asset.service';
import { QuestionBankService } from './services/question-bank.service';
import { TaxonomyService } from './services/taxonomy.service';

@Controller()
export class CourseGrpcController {
  constructor(
    private readonly taxonomy: TaxonomyService,
    private readonly courses: CourseService,
    private readonly transfer: CourseTransferService,
    private readonly curriculum: CurriculumService,
    private readonly questions: QuestionBankService,
    private readonly contentBank: ContentBankService,
    private readonly media: MediaAssetService,
    private readonly aiStudio: AiStudioService,
  ) {}

  // ---- Public Catalog ----

  @GrpcMethod(GRPC_SERVICES.COURSE, 'ListPublicCatalog')
  async listPublicCatalog(req: {
    page: number;
    limit: number;
    search: string;
    category: string;
    tag: string;
    level: string;
    price: string;
    featuredOnly: boolean;
    sort: string;
  }): Promise<JsonPayload> {
    return toJsonPayload(await this.courses.listPublicCatalog(req));
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'GetPublicCourseBySlug')
  async getPublicCourseBySlug(req: { slug: string }): Promise<JsonPayload> {
    return toJsonPayload(await this.courses.getPublicCourseBySlug(req.slug));
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'GetPublicLessonPreview')
  async getPublicLessonPreview(req: { slug: string; lessonId: number }): Promise<JsonPayload> {
    return toJsonPayload(await this.courses.getPublicLessonPreview(req.slug, req.lessonId));
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'GetCoursesByIds')
  async getCoursesByIds(req: { ids: number[] }): Promise<JsonPayload> {
    return toJsonPayload(await this.courses.getCoursesByIds(req.ids ?? []));
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'GetInternalCourseCurriculum')
  async getInternalCourseCurriculum(req: { id: number }): Promise<JsonPayload> {
    return toJsonPayload(await this.courses.getInternalCourseCurriculum(req.id));
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'GetInternalCourseBySlug')
  async getInternalCourseBySlug(req: { slug: string }): Promise<JsonPayload> {
    return toJsonPayload(await this.courses.getInternalCourseBySlug(req.slug));
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'GetManagedCourseIds')
  async getManagedCourseIds(req: { actor: ActorContext }): Promise<JsonPayload> {
    return toJsonPayload(await this.courses.getManagedCourseIds(normalizeActor(req.actor)));
  }

  // ---- Taxonomy ----

  @GrpcMethod(GRPC_SERVICES.COURSE, 'ListTaxonomy')
  async listTaxonomy(req: { type: string }): Promise<JsonPayload> {
    return toJsonPayload(await this.taxonomy.list(req.type));
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'CreateTaxonomy')
  async createTaxonomy(req: { type: string; name: string; slug: string }): Promise<JsonPayload> {
    return toJsonPayload(await this.taxonomy.create(req.type, req.name, req.slug));
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'UpdateTaxonomy')
  async updateTaxonomy(req: { type: string; id: number; name: string; slug: string }): Promise<JsonPayload> {
    return toJsonPayload(await this.taxonomy.update(req.type, req.id, req.name, req.slug));
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'DeleteTaxonomy')
  deleteTaxonomy(req: { type: string; id: number }): Promise<MessageResponse> {
    return this.taxonomy.remove(req.type, req.id);
  }

  // ---- Admin Courses & Transfer ----

  @GrpcMethod(GRPC_SERVICES.COURSE, 'ListAdminCourses')
  async listAdminCourses(req: {
    actor: ActorContext;
    page: number;
    limit: number;
    search: string;
    status: string;
    level: string;
  }): Promise<JsonPayload> {
    return toJsonPayload(await this.courses.listAdminCourses(normalizeActor(req.actor), req));
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'GetAdminCourse')
  async getAdminCourse(req: { actor: ActorContext; id: number }): Promise<JsonPayload> {
    return toJsonPayload(await this.courses.getAdminCourse(normalizeActor(req.actor), req.id));
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'CreateCourse')
  async createCourse(req: { actor: ActorContext; json: string }): Promise<JsonPayload> {
    return toJsonPayload(
      await this.courses.createCourse(normalizeActor(req.actor), parseJsonPayload<CourseUpsertPayload>(req.json)),
    );
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'UpdateCourse')
  async updateCourse(req: { actor: ActorContext; id: number; json: string }): Promise<JsonPayload> {
    return toJsonPayload(
      await this.courses.updateCourse(
        normalizeActor(req.actor),
        req.id,
        parseJsonPayload<CourseUpsertPayload>(req.json),
      ),
    );
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'DeleteCourse')
  deleteCourse(req: { actor: ActorContext; id: number }): Promise<MessageResponse> {
    return this.courses.deleteCourse(normalizeActor(req.actor), req.id);
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'DuplicateCourse')
  async duplicateCourse(req: { actor: ActorContext; id: number }): Promise<JsonPayload> {
    return toJsonPayload(await this.transfer.duplicateCourse(normalizeActor(req.actor), req.id));
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'ExportCourse')
  async exportCourse(req: { actor: ActorContext; id: number }): Promise<JsonPayload> {
    return toJsonPayload(await this.transfer.exportCourse(normalizeActor(req.actor), req.id));
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'ImportCourse')
  async importCourse(req: { actor: ActorContext; json: string }): Promise<JsonPayload> {
    return toJsonPayload(
      await this.transfer.importCourse(normalizeActor(req.actor), parseJsonPayload<Partial<CourseExportV1>>(req.json)),
    );
  }

  // ---- Curriculum ----

  @GrpcMethod(GRPC_SERVICES.COURSE, 'CreateSection')
  async createSection(req: { actor: ActorContext; id: number; json: string }): Promise<JsonPayload> {
    return toJsonPayload(
      await this.curriculum.createSection(normalizeActor(req.actor), req.id, parseJsonPayload(req.json)),
    );
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'UpdateSection')
  async updateSection(req: { actor: ActorContext; parentId: number; childId: number; json: string }): Promise<JsonPayload> {
    return toJsonPayload(
      await this.curriculum.updateSection(
        normalizeActor(req.actor),
        req.parentId,
        req.childId,
        parseJsonPayload(req.json),
      ),
    );
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'DeleteSection')
  deleteSection(req: { actor: ActorContext; parentId: number; childId: number }): Promise<MessageResponse> {
    return this.curriculum.deleteSection(normalizeActor(req.actor), req.parentId, req.childId);
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'CreateCourseLesson')
  async createCourseLesson(req: { actor: ActorContext; courseId: number; sectionId: number; json: string }): Promise<JsonPayload> {
    return toJsonPayload(
      await this.curriculum.createCourseLesson(
        normalizeActor(req.actor),
        req.courseId,
        req.sectionId,
        parseJsonPayload<LessonInput>(req.json),
      ),
    );
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'UpdateCourseLesson')
  async updateCourseLesson(req: { actor: ActorContext; courseId: number; sectionId: number; lessonId: number; json: string }): Promise<JsonPayload> {
    return toJsonPayload(
      await this.curriculum.updateCourseLesson(
        normalizeActor(req.actor),
        req.courseId,
        req.sectionId,
        req.lessonId,
        parseJsonPayload<LessonInput>(req.json),
      ),
    );
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'DeleteCourseLesson')
  deleteCourseLesson(req: { actor: ActorContext; courseId: number; sectionId: number; lessonId: number }): Promise<MessageResponse> {
    return this.curriculum.deleteCourseLesson(normalizeActor(req.actor), req.courseId, req.sectionId, req.lessonId);
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'AttachLessonToSection')
  async attachLessonToSection(req: { actor: ActorContext; courseId: number; sectionId: number; lessonId: number }): Promise<JsonPayload> {
    return toJsonPayload(
      await this.curriculum.attachLessonToSection(normalizeActor(req.actor), req.courseId, req.sectionId, req.lessonId),
    );
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'CreateCourseQuiz')
  async createCourseQuiz(req: { actor: ActorContext; id: number; json: string }): Promise<JsonPayload> {
    return toJsonPayload(
      await this.curriculum.createCourseQuiz(normalizeActor(req.actor), req.id, parseJsonPayload<QuizInput>(req.json)),
    );
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'UpdateCourseQuiz')
  async updateCourseQuiz(req: { actor: ActorContext; parentId: number; childId: number; json: string }): Promise<JsonPayload> {
    return toJsonPayload(
      await this.curriculum.updateCourseQuiz(
        normalizeActor(req.actor),
        req.parentId,
        req.childId,
        parseJsonPayload<QuizInput>(req.json),
      ),
    );
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'DeleteCourseQuiz')
  deleteCourseQuiz(req: { actor: ActorContext; parentId: number; childId: number }): Promise<MessageResponse> {
    return this.curriculum.deleteCourseQuiz(normalizeActor(req.actor), req.parentId, req.childId);
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'AttachQuizToCourse')
  async attachQuizToCourse(req: { actor: ActorContext; courseId: number; quizId: number }): Promise<JsonPayload> {
    return toJsonPayload(
      await this.curriculum.attachQuizToCourse(normalizeActor(req.actor), req.courseId, req.quizId),
    );
  }

  // ---- Standalone Libraries ----

  @GrpcMethod(GRPC_SERVICES.COURSE, 'ListLessons')
  async listLessons(req: { actor: ActorContext; page: number; limit: number; search: string; status: string; scope: string }): Promise<JsonPayload> {
    return toJsonPayload(await this.curriculum.listLessons(normalizeActor(req.actor), req));
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'GetLesson')
  async getLesson(req: { actor: ActorContext; id: number }): Promise<JsonPayload> {
    return toJsonPayload(await this.curriculum.getLesson(normalizeActor(req.actor), req.id));
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'CreateStandaloneLesson')
  async createStandaloneLesson(req: { actor: ActorContext; json: string }): Promise<JsonPayload> {
    return toJsonPayload(
      await this.curriculum.createStandaloneLesson(normalizeActor(req.actor), parseJsonPayload<LessonInput>(req.json)),
    );
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'UpdateStandaloneLesson')
  async updateStandaloneLesson(req: { actor: ActorContext; id: number; json: string }): Promise<JsonPayload> {
    return toJsonPayload(
      await this.curriculum.updateStandaloneLesson(
        normalizeActor(req.actor),
        req.id,
        parseJsonPayload<LessonInput & { detach?: boolean }>(req.json),
      ),
    );
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'DeleteStandaloneLesson')
  deleteStandaloneLesson(req: { actor: ActorContext; id: number }): Promise<MessageResponse> {
    return this.curriculum.deleteStandaloneLesson(normalizeActor(req.actor), req.id);
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'ListQuizzes')
  async listQuizzes(req: { actor: ActorContext; page: number; limit: number; search: string; status: string; scope: string }): Promise<JsonPayload> {
    return toJsonPayload(await this.curriculum.listQuizzes(normalizeActor(req.actor), req));
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'GetQuiz')
  async getQuiz(req: { actor: ActorContext; id: number }): Promise<JsonPayload> {
    return toJsonPayload(await this.curriculum.getQuiz(normalizeActor(req.actor), req.id));
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'CreateStandaloneQuiz')
  async createStandaloneQuiz(req: { actor: ActorContext; json: string }): Promise<JsonPayload> {
    return toJsonPayload(
      await this.curriculum.createStandaloneQuiz(normalizeActor(req.actor), parseJsonPayload<QuizInput>(req.json)),
    );
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'UpdateStandaloneQuiz')
  async updateStandaloneQuiz(req: { actor: ActorContext; id: number; json: string }): Promise<JsonPayload> {
    return toJsonPayload(
      await this.curriculum.updateStandaloneQuiz(
        normalizeActor(req.actor),
        req.id,
        parseJsonPayload<QuizInput & { detach?: boolean }>(req.json),
      ),
    );
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'DeleteStandaloneQuiz')
  deleteStandaloneQuiz(req: { actor: ActorContext; id: number }): Promise<MessageResponse> {
    return this.curriculum.deleteStandaloneQuiz(normalizeActor(req.actor), req.id);
  }

  // ---- Question Bank ----

  @GrpcMethod(GRPC_SERVICES.COURSE, 'ListQuestions')
  async listQuestions(req: { actor: ActorContext; page: number; limit: number; search: string; type: string }): Promise<JsonPayload> {
    return toJsonPayload(await this.questions.list(normalizeActor(req.actor), req));
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'GetQuestion')
  async getQuestion(req: { actor: ActorContext; id: number }): Promise<JsonPayload> {
    return toJsonPayload(await this.questions.get(normalizeActor(req.actor), req.id));
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'CreateQuestion')
  async createQuestion(req: { actor: ActorContext; json: string }): Promise<JsonPayload> {
    return toJsonPayload(await this.questions.create(normalizeActor(req.actor), parseJsonPayload(req.json)));
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'UpdateQuestion')
  async updateQuestion(req: { actor: ActorContext; id: number; json: string }): Promise<JsonPayload> {
    return toJsonPayload(await this.questions.update(normalizeActor(req.actor), req.id, parseJsonPayload(req.json)));
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'DeleteQuestion')
  deleteQuestion(req: { actor: ActorContext; id: number }): Promise<MessageResponse> {
    return this.questions.remove(normalizeActor(req.actor), req.id);
  }

  // ---- Content Bank ----

  @GrpcMethod(GRPC_SERVICES.COURSE, 'ListCollections')
  async listCollections(req: { actor: ActorContext }): Promise<JsonPayload> {
    return toJsonPayload(await this.contentBank.list(normalizeActor(req.actor)));
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'CreateCollection')
  async createCollection(req: { actor: ActorContext; json: string }): Promise<JsonPayload> {
    return toJsonPayload(await this.contentBank.create(normalizeActor(req.actor), parseJsonPayload(req.json)));
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'UpdateCollection')
  async updateCollection(req: { actor: ActorContext; id: number; json: string }): Promise<JsonPayload> {
    return toJsonPayload(await this.contentBank.update(normalizeActor(req.actor), req.id, parseJsonPayload(req.json)));
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'DeleteCollection')
  deleteCollection(req: { actor: ActorContext; id: number }): Promise<MessageResponse> {
    return this.contentBank.remove(normalizeActor(req.actor), req.id);
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'AddCollectionItem')
  async addCollectionItem(req: { actor: ActorContext; id: number; json: string }): Promise<JsonPayload> {
    return toJsonPayload(await this.contentBank.addItem(normalizeActor(req.actor), req.id, parseJsonPayload(req.json)));
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'RemoveCollectionItem')
  removeCollectionItem(req: { actor: ActorContext; parentId: number; childId: number }): Promise<MessageResponse> {
    return this.contentBank.removeItem(normalizeActor(req.actor), req.parentId, req.childId);
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'DeployCollection')
  async deployCollection(req: { actor: ActorContext; id: number; json: string }): Promise<JsonPayload> {
    return toJsonPayload(await this.contentBank.deploy(normalizeActor(req.actor), req.id, parseJsonPayload(req.json)));
  }

  // ---- Media Assets ----

  @GrpcMethod(GRPC_SERVICES.COURSE, 'ListMediaAssets')
  async listMediaAssets(req: { actor: ActorContext; page: number; limit: number; search: string; courseId: number; lessonId: number; kind: string }): Promise<JsonPayload> {
    return toJsonPayload(await this.media.list(normalizeActor(req.actor), req));
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'GetMediaAsset')
  async getMediaAsset(req: { id: number }): Promise<JsonPayload> {
    return toJsonPayload(await this.media.getById(req.id));
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'RegisterMediaAsset')
  async registerMediaAsset(req: { actor: ActorContext; json: string }): Promise<JsonPayload> {
    return toJsonPayload(await this.media.register(normalizeActor(req.actor), parseJsonPayload(req.json)));
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'UpdateMediaAsset')
  async updateMediaAsset(req: { actor: ActorContext; id: number; json: string }): Promise<JsonPayload> {
    return toJsonPayload(await this.media.update(normalizeActor(req.actor), req.id, parseJsonPayload(req.json)));
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'DeleteMediaAsset')
  async deleteMediaAsset(req: { actor: ActorContext; id: number }): Promise<JsonPayload> {
    return toJsonPayload(await this.media.remove(normalizeActor(req.actor), req.id));
  }

  // ---- AI Studio ----

  @GrpcMethod(GRPC_SERVICES.COURSE, 'GetAiStudioStatus')
  getAiStudioStatus(): JsonPayload {
    return toJsonPayload(this.aiStudio.getStatus());
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'GenerateOutline')
  async generateOutline(req: { actor: ActorContext; json: string }): Promise<JsonPayload> {
    normalizeActor(req.actor);
    return toJsonPayload(await this.aiStudio.generateOutline(parseJsonPayload(req.json)));
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'CreateCourseFromOutline')
  async createCourseFromOutline(req: { actor: ActorContext; json: string }): Promise<JsonPayload> {
    return toJsonPayload(
      await this.aiStudio.createCourseFromOutline(
        normalizeActor(req.actor),
        parseJsonPayload<GeneratedOutlineDto>(req.json),
      ),
    );
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'GenerateLesson')
  async generateLesson(req: { actor: ActorContext; json: string }): Promise<JsonPayload> {
    normalizeActor(req.actor);
    return toJsonPayload(await this.aiStudio.generateLesson(parseJsonPayload(req.json)));
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'SaveGeneratedLesson')
  async saveGeneratedLesson(req: { actor: ActorContext; json: string }): Promise<JsonPayload> {
    return toJsonPayload(
      await this.aiStudio.saveGeneratedLesson(normalizeActor(req.actor), parseJsonPayload(req.json)),
    );
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'GenerateQuiz')
  async generateQuiz(req: { actor: ActorContext; json: string }): Promise<JsonPayload> {
    normalizeActor(req.actor);
    return toJsonPayload(await this.aiStudio.generateQuiz(parseJsonPayload(req.json)));
  }

  @GrpcMethod(GRPC_SERVICES.COURSE, 'SaveGeneratedQuiz')
  async saveGeneratedQuiz(req: { actor: ActorContext; json: string }): Promise<JsonPayload> {
    return toJsonPayload(
      await this.aiStudio.saveGeneratedQuiz(
        normalizeActor(req.actor),
        parseJsonPayload<GeneratedQuizDto & { courseId?: number | null }>(req.json),
      ),
    );
  }
}
