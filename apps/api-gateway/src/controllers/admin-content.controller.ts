import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  OnModuleInit,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import type { ClientGrpc } from '@nestjs/microservices';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  GRPC_CLIENT_TOKENS,
  GRPC_SERVICES,
  type ICourseGrpcClient,
  type UserDto,
} from '@lokshala/contracts';
import { CurrentUser, RequirePermissions, RequireStudioAccess } from '../common/decorators';
import { callGrpc, callGrpcJson, toActorContext } from '../common/grpc-call.helper';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { MediaStorageService, type UploadedBinaryFile } from '../common/media-storage.service';
import {
  AddCollectionItemDto,
  DeployCollectionDto,
  GenerateLessonDto,
  GenerateOutlineDto,
  GenerateQuizDto,
  UpsertCollectionDto,
  UpsertTaxonomyDto,
} from '../dto/course.dto';

@ApiTags('Admin Studio — Libraries, Media, Taxonomy & AI Studio')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@RequireStudioAccess()
@Controller('v1/admin')
export class AdminContentController implements OnModuleInit {
  private courseClient!: ICourseGrpcClient;

  constructor(
    @Inject(GRPC_CLIENT_TOKENS.COURSE) private readonly grpcClient: ClientGrpc,
    private readonly storage: MediaStorageService,
  ) {}

  onModuleInit(): void {
    this.courseClient = this.grpcClient.getService<ICourseGrpcClient>(GRPC_SERVICES.COURSE);
  }

  // ---- Taxonomy ----

  @Get('taxonomy/:type')
  @RequirePermissions('taxonomy.manage')
  @ApiOperation({ summary: 'List categories or tags with course counts' })
  listTaxonomy(@Param('type') type: string) {
    return callGrpcJson(this.courseClient.listTaxonomy({ type }));
  }

  @Post('taxonomy/:type')
  @RequirePermissions('taxonomy.manage')
  @ApiOperation({ summary: 'Create a category or tag' })
  createTaxonomy(@Param('type') type: string, @Body() dto: UpsertTaxonomyDto) {
    return callGrpcJson(
      this.courseClient.createTaxonomy({ type, name: dto.name, slug: dto.slug ?? '' }),
    );
  }

  @Put('taxonomy/:type/:id')
  @RequirePermissions('taxonomy.manage')
  @ApiOperation({ summary: 'Rename a category or tag' })
  updateTaxonomy(
    @Param('type') type: string,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpsertTaxonomyDto,
  ) {
    return callGrpcJson(
      this.courseClient.updateTaxonomy({ type, id, name: dto.name, slug: dto.slug ?? '' }),
    );
  }

  @Delete('taxonomy/:type/:id')
  @RequirePermissions('taxonomy.manage')
  @ApiOperation({ summary: 'Delete a category or tag' })
  deleteTaxonomy(@Param('type') type: string, @Param('id', ParseIntPipe) id: number) {
    return callGrpc(this.courseClient.deleteTaxonomy({ type, id }));
  }

  // ---- Standalone Lesson Library ----

  @Get('lessons')
  @RequirePermissions('lessons.manage')
  @ApiOperation({ summary: 'List standalone and assigned lessons' })
  listLessons(
    @CurrentUser() user: UserDto,
    @Query('page') page = '1',
    @Query('limit') limit = '25',
    @Query('search') search = '',
    @Query('status') status = 'all',
    @Query('scope') scope = 'all',
  ) {
    return callGrpcJson(
      this.courseClient.listLessons({
        actor: toActorContext(user),
        page: Number(page) || 1,
        limit: Number(limit) || 25,
        search,
        status,
        scope,
      }),
    );
  }

  @Get('lessons/:id')
  @RequirePermissions('lessons.manage')
  getLesson(@CurrentUser() user: UserDto, @Param('id', ParseIntPipe) id: number) {
    return callGrpcJson(this.courseClient.getLesson({ actor: toActorContext(user), id }));
  }

  @Post('lessons')
  @RequirePermissions('lessons.manage')
  @ApiOperation({ summary: 'Create a standalone reusable lesson' })
  createLesson(@CurrentUser() user: UserDto, @Body() body: Record<string, unknown>) {
    return callGrpcJson(
      this.courseClient.createStandaloneLesson({ actor: toActorContext(user), json: JSON.stringify(body) }),
    );
  }

  @Put('lessons/:id')
  @RequirePermissions('lessons.manage')
  @ApiOperation({ summary: 'Update (or detach) a lesson' })
  updateLesson(
    @CurrentUser() user: UserDto,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: Record<string, unknown>,
  ) {
    return callGrpcJson(
      this.courseClient.updateStandaloneLesson({
        actor: toActorContext(user),
        id,
        json: JSON.stringify(body),
      }),
    );
  }

  @Delete('lessons/:id')
  @RequirePermissions('lessons.manage')
  deleteLesson(@CurrentUser() user: UserDto, @Param('id', ParseIntPipe) id: number) {
    return callGrpc(this.courseClient.deleteStandaloneLesson({ actor: toActorContext(user), id }));
  }

  // ---- Standalone Quiz Library ----

  @Get('quizzes')
  @RequirePermissions('quizzes.manage')
  @ApiOperation({ summary: 'List standalone and assigned quizzes' })
  listQuizzes(
    @CurrentUser() user: UserDto,
    @Query('page') page = '1',
    @Query('limit') limit = '25',
    @Query('search') search = '',
    @Query('status') status = 'all',
    @Query('scope') scope = 'all',
  ) {
    return callGrpcJson(
      this.courseClient.listQuizzes({
        actor: toActorContext(user),
        page: Number(page) || 1,
        limit: Number(limit) || 25,
        search,
        status,
        scope,
      }),
    );
  }

  @Get('quizzes/:id')
  @RequirePermissions('quizzes.manage')
  getQuiz(@CurrentUser() user: UserDto, @Param('id', ParseIntPipe) id: number) {
    return callGrpcJson(this.courseClient.getQuiz({ actor: toActorContext(user), id }));
  }

  @Post('quizzes')
  @RequirePermissions('quizzes.manage')
  @ApiOperation({ summary: 'Create a standalone reusable quiz' })
  createQuiz(@CurrentUser() user: UserDto, @Body() body: Record<string, unknown>) {
    return callGrpcJson(
      this.courseClient.createStandaloneQuiz({ actor: toActorContext(user), json: JSON.stringify(body) }),
    );
  }

  @Put('quizzes/:id')
  @RequirePermissions('quizzes.manage')
  @ApiOperation({ summary: 'Update quiz settings, linked questionIds, or detach from course' })
  updateQuiz(
    @CurrentUser() user: UserDto,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: Record<string, unknown>,
  ) {
    return callGrpcJson(
      this.courseClient.updateStandaloneQuiz({
        actor: toActorContext(user),
        id,
        json: JSON.stringify(body),
      }),
    );
  }

  @Delete('quizzes/:id')
  @RequirePermissions('quizzes.manage')
  deleteQuiz(@CurrentUser() user: UserDto, @Param('id', ParseIntPipe) id: number) {
    return callGrpc(this.courseClient.deleteStandaloneQuiz({ actor: toActorContext(user), id }));
  }

  // ---- Question Bank ----

  @Get('questions')
  @RequirePermissions('questions.manage')
  @ApiOperation({ summary: 'List reusable quiz questions' })
  listQuestions(
    @CurrentUser() user: UserDto,
    @Query('page') page = '1',
    @Query('limit') limit = '30',
    @Query('search') search = '',
    @Query('type') type = 'all',
  ) {
    return callGrpcJson(
      this.courseClient.listQuestions({
        actor: toActorContext(user),
        page: Number(page) || 1,
        limit: Number(limit) || 30,
        search,
        type,
      }),
    );
  }

  @Post('questions')
  @RequirePermissions('questions.manage')
  @ApiOperation({ summary: 'Create a reusable question (single, multiple, boolean, fill_blanks, essay)' })
  createQuestion(@CurrentUser() user: UserDto, @Body() body: Record<string, unknown>) {
    return callGrpcJson(
      this.courseClient.createQuestion({ actor: toActorContext(user), json: JSON.stringify(body) }),
    );
  }

  @Put('questions/:id')
  @RequirePermissions('questions.manage')
  updateQuestion(
    @CurrentUser() user: UserDto,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: Record<string, unknown>,
  ) {
    return callGrpcJson(
      this.courseClient.updateQuestion({ actor: toActorContext(user), id, json: JSON.stringify(body) }),
    );
  }

  @Delete('questions/:id')
  @RequirePermissions('questions.manage')
  deleteQuestion(@CurrentUser() user: UserDto, @Param('id', ParseIntPipe) id: number) {
    return callGrpc(this.courseClient.deleteQuestion({ actor: toActorContext(user), id }));
  }

  // ---- Content Bank ----

  @Get('content-bank')
  @RequirePermissions('content_bank.manage')
  @ApiOperation({ summary: 'List reusable Content Bank collections with resolved item labels' })
  listCollections(@CurrentUser() user: UserDto) {
    return callGrpcJson(this.courseClient.listCollections({ actor: toActorContext(user) }));
  }

  @Post('content-bank')
  @RequirePermissions('content_bank.manage')
  createCollection(@CurrentUser() user: UserDto, @Body() dto: UpsertCollectionDto) {
    return callGrpcJson(
      this.courseClient.createCollection({ actor: toActorContext(user), json: JSON.stringify(dto) }),
    );
  }

  @Put('content-bank/:id')
  @RequirePermissions('content_bank.manage')
  updateCollection(
    @CurrentUser() user: UserDto,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpsertCollectionDto,
  ) {
    return callGrpcJson(
      this.courseClient.updateCollection({ actor: toActorContext(user), id, json: JSON.stringify(dto) }),
    );
  }

  @Delete('content-bank/:id')
  @RequirePermissions('content_bank.manage')
  deleteCollection(@CurrentUser() user: UserDto, @Param('id', ParseIntPipe) id: number) {
    return callGrpc(this.courseClient.deleteCollection({ actor: toActorContext(user), id }));
  }

  @Post('content-bank/:id/items')
  @RequirePermissions('content_bank.manage')
  addCollectionItem(
    @CurrentUser() user: UserDto,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: AddCollectionItemDto,
  ) {
    return callGrpcJson(
      this.courseClient.addCollectionItem({ actor: toActorContext(user), id, json: JSON.stringify(dto) }),
    );
  }

  @Delete('content-bank/:id/items/:itemId')
  @RequirePermissions('content_bank.manage')
  removeCollectionItem(
    @CurrentUser() user: UserDto,
    @Param('id', ParseIntPipe) id: number,
    @Param('itemId', ParseIntPipe) itemId: number,
  ) {
    return callGrpc(
      this.courseClient.removeCollectionItem({ actor: toActorContext(user), parentId: id, childId: itemId }),
    );
  }

  @Post('content-bank/:id/deploy')
  @RequirePermissions('content_bank.manage')
  @ApiOperation({ summary: 'Non-destructively clone collection lessons/quizzes into a target course' })
  deployCollection(
    @CurrentUser() user: UserDto,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: DeployCollectionDto,
  ) {
    return callGrpcJson(
      this.courseClient.deployCollection({ actor: toActorContext(user), id, json: JSON.stringify(dto) }),
    );
  }

  // ---- Media Library ----

  @Get('media')
  @RequirePermissions('media.manage')
  @ApiOperation({ summary: 'List uploaded media assets (course covers, videos, lesson materials)' })
  listMedia(
    @CurrentUser() user: UserDto,
    @Query('page') page = '1',
    @Query('limit') limit = '24',
    @Query('search') search = '',
    @Query('courseId') courseId = '0',
    @Query('lessonId') lessonId = '0',
    @Query('kind') kind = 'all',
  ) {
    return callGrpcJson(
      this.courseClient.listMediaAssets({
        actor: toActorContext(user),
        page: Number(page) || 1,
        limit: Number(limit) || 24,
        search,
        courseId: Number(courseId) || 0,
        lessonId: Number(lessonId) || 0,
        kind,
      }),
    );
  }

  @Post('media/upload')
  @RequirePermissions('media.manage')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 100 * 1024 * 1024 } }))
  @ApiOperation({ summary: 'Upload a media file and register metadata inside course-service' })
  async uploadMedia(
    @CurrentUser() user: UserDto,
    @UploadedFile() file: UploadedBinaryFile,
    @Body() body: Record<string, string | undefined>,
  ) {
    const courseId = body.courseId ? Number(body.courseId) || null : null;
    const lessonId = body.lessonId ? Number(body.lessonId) || null : null;
    const folder = courseId ? `courses/${courseId}` : lessonId ? `lessons/${lessonId}` : 'library';
    const saved = await this.storage.saveUpload(file, folder, body.kind);

    try {
      return await callGrpcJson(
        this.courseClient.registerMediaAsset({
          actor: toActorContext(user),
          json: JSON.stringify({
            courseId,
            lessonId,
            title: body.title?.trim() || saved.originalName,
            kind: saved.kind,
            path: saved.relativePath,
            originalName: saved.originalName,
            mime: saved.mime,
            size: saved.size,
            setAsCourseCover: body.setAsCourseCover === 'true',
          }),
        }),
      );
    } catch (err) {
      await this.storage.deleteQuietly(saved.relativePath);
      throw err;
    }
  }

  @Put('media/:id')
  @RequirePermissions('media.manage')
  updateMedia(
    @CurrentUser() user: UserDto,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: Record<string, unknown>,
  ) {
    return callGrpcJson(
      this.courseClient.updateMediaAsset({ actor: toActorContext(user), id, json: JSON.stringify(body) }),
    );
  }

  @Delete('media/:id')
  @RequirePermissions('media.manage')
  async deleteMedia(@CurrentUser() user: UserDto, @Param('id', ParseIntPipe) id: number) {
    const result = await callGrpcJson<{ success: boolean; message: string; deletedPath: string }>(
      this.courseClient.deleteMediaAsset({ actor: toActorContext(user), id }),
    );
    await this.storage.deleteQuietly(result.deletedPath);
    return { success: result.success, message: result.message };
  }

  // ---- AI Studio ----

  @Get('ai-studio/status')
  @RequirePermissions('ai_studio.use')
  @ApiOperation({ summary: 'Check configured and active AI Studio generator providers' })
  aiStatus() {
    return callGrpcJson(this.courseClient.getAiStudioStatus({}));
  }

  @Post('ai-studio/outline')
  @RequirePermissions('ai_studio.use')
  @ApiOperation({ summary: 'Generate a structured multi-module course outline' })
  generateOutline(@CurrentUser() user: UserDto, @Body() dto: GenerateOutlineDto) {
    return callGrpcJson(
      this.courseClient.generateOutline({ actor: toActorContext(user), json: JSON.stringify(dto) }),
      30_000,
    );
  }

  @Post('ai-studio/outline/create')
  @RequirePermissions('courses.manage', 'ai_studio.use')
  @ApiOperation({ summary: 'Create a draft course with sections & lessons directly from a generated outline' })
  createFromOutline(@CurrentUser() user: UserDto, @Body() body: Record<string, unknown>) {
    return callGrpcJson(
      this.courseClient.createCourseFromOutline({
        actor: toActorContext(user),
        json: JSON.stringify(body),
      }),
    );
  }

  @Post('ai-studio/lesson')
  @RequirePermissions('ai_studio.use')
  @ApiOperation({ summary: 'Generate a markdown lesson draft' })
  generateLesson(@CurrentUser() user: UserDto, @Body() dto: GenerateLessonDto) {
    return callGrpcJson(
      this.courseClient.generateLesson({ actor: toActorContext(user), json: JSON.stringify(dto) }),
      30_000,
    );
  }

  @Post('ai-studio/lesson/save')
  @RequirePermissions('lessons.manage', 'ai_studio.use')
  @ApiOperation({ summary: 'Save a generated lesson to the Lesson Library or directly into a section' })
  saveLesson(@CurrentUser() user: UserDto, @Body() body: Record<string, unknown>) {
    return callGrpcJson(
      this.courseClient.saveGeneratedLesson({
        actor: toActorContext(user),
        json: JSON.stringify(body),
      }),
    );
  }

  @Post('ai-studio/quiz')
  @RequirePermissions('ai_studio.use')
  @ApiOperation({ summary: 'Generate quiz questions for a topic' })
  generateQuiz(@CurrentUser() user: UserDto, @Body() dto: GenerateQuizDto) {
    return callGrpcJson(
      this.courseClient.generateQuiz({ actor: toActorContext(user), json: JSON.stringify(dto) }),
      30_000,
    );
  }

  @Post('ai-studio/quiz/save')
  @RequirePermissions('quizzes.manage', 'ai_studio.use')
  @ApiOperation({ summary: 'Save a generated quiz and its reusable questions to the library or a course' })
  saveQuiz(@CurrentUser() user: UserDto, @Body() body: Record<string, unknown>) {
    return callGrpcJson(
      this.courseClient.saveGeneratedQuiz({
        actor: toActorContext(user),
        json: JSON.stringify(body),
      }),
    );
  }
}
