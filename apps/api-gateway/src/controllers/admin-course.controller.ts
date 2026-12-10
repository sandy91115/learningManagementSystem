import {
  BadRequestException,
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
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import type { ClientGrpc } from '@nestjs/microservices';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  GRPC_CLIENT_TOKENS,
  GRPC_SERVICES,
  type CourseExportV1,
  type ICourseGrpcClient,
  type UserDto,
} from '@lokshala/contracts';
import type { Response } from 'express';
import { CurrentUser, RequirePermissions, RequireStudioAccess } from '../common/decorators';
import { callGrpc, callGrpcJson, toActorContext } from '../common/grpc-call.helper';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import type { UploadedBinaryFile } from '../common/media-storage.service';
import { AttachItemIdDto, UpsertSectionDto } from '../dto/course.dto';

@ApiTags('Admin Studio — Courses & Curriculum')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@RequireStudioAccess()
@RequirePermissions('courses.manage')
@Controller('v1/admin/courses')
export class AdminCourseController implements OnModuleInit {
  private courseClient!: ICourseGrpcClient;

  constructor(@Inject(GRPC_CLIENT_TOKENS.COURSE) private readonly grpcClient: ClientGrpc) {}

  onModuleInit(): void {
    this.courseClient = this.grpcClient.getService<ICourseGrpcClient>(GRPC_SERVICES.COURSE);
  }

  @Get()
  @ApiOperation({ summary: 'List courses owned/co-instructed by actor (or all with courses.manage_all)' })
  list(
    @CurrentUser() user: UserDto,
    @Query('page') page = '1',
    @Query('limit') limit = '20',
    @Query('search') search = '',
    @Query('status') status = 'all',
    @Query('level') level = 'all',
  ) {
    return callGrpcJson(
      this.courseClient.listAdminCourses({
        actor: toActorContext(user),
        page: Number(page) || 1,
        limit: Number(limit) || 20,
        search,
        status,
        level,
      }),
    );
  }

  @Post('import')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 2 * 1024 * 1024 } }))
  @ApiOperation({ summary: 'Import a Lokshala JSON v1 course export (raw JSON body or multipart file)' })
  importCourse(
    @CurrentUser() user: UserDto,
    @UploadedFile() file: UploadedBinaryFile | undefined,
    @Body() body: Record<string, unknown>,
  ) {
    let rawJson: string;
    if (file?.buffer?.length) {
      rawJson = file.buffer.toString('utf8');
      try {
        JSON.parse(rawJson);
      } catch {
        throw new BadRequestException('Uploaded file is not valid JSON.');
      }
    } else {
      rawJson = JSON.stringify(body);
    }
    return callGrpcJson(this.courseClient.importCourse({ actor: toActorContext(user), json: rawJson }));
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get full admin course detail including sections, lessons, quizzes & LearnPress fields' })
  getOne(@CurrentUser() user: UserDto, @Param('id', ParseIntPipe) id: number) {
    return callGrpcJson(this.courseClient.getAdminCourse({ actor: toActorContext(user), id }));
  }

  @Post()
  @ApiOperation({ summary: 'Create a new course' })
  create(@CurrentUser() user: UserDto, @Body() body: Record<string, unknown>) {
    return callGrpcJson(
      this.courseClient.createCourse({ actor: toActorContext(user), json: JSON.stringify(body) }),
    );
  }

  @Put(':id')
  @ApiOperation({ summary: 'Update a course and its taxonomy, co-instructors, prerequisites & LearnPress rules' })
  update(
    @CurrentUser() user: UserDto,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: Record<string, unknown>,
  ) {
    return callGrpcJson(
      this.courseClient.updateCourse({ actor: toActorContext(user), id, json: JSON.stringify(body) }),
    );
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Soft-delete and archive a course' })
  remove(@CurrentUser() user: UserDto, @Param('id', ParseIntPipe) id: number) {
    return callGrpc(this.courseClient.deleteCourse({ actor: toActorContext(user), id }));
  }

  @Post(':id/duplicate')
  @ApiOperation({ summary: 'Deep-clone a course (sections, lessons, quizzes, tags) as a new draft' })
  duplicate(@CurrentUser() user: UserDto, @Param('id', ParseIntPipe) id: number) {
    return callGrpcJson(this.courseClient.duplicateCourse({ actor: toActorContext(user), id }));
  }

  @Get(':id/export')
  @ApiOperation({ summary: 'Export a course curriculum and quizzes as a Lokshala v1 JSON download' })
  async exportCourse(
    @CurrentUser() user: UserDto,
    @Param('id', ParseIntPipe) id: number,
    @Res() res: Response,
  ): Promise<void> {
    const exported = await callGrpcJson<CourseExportV1>(
      this.courseClient.exportCourse({ actor: toActorContext(user), id }),
    );
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="course-${exported.course.slug}.json"`);
    res.send(JSON.stringify(exported, null, 2));
  }

  // ---- Sections ----

  @Post(':courseId/sections')
  @ApiOperation({ summary: 'Add a curriculum section to a course' })
  createSection(
    @CurrentUser() user: UserDto,
    @Param('courseId', ParseIntPipe) courseId: number,
    @Body() dto: UpsertSectionDto,
  ) {
    return callGrpcJson(
      this.courseClient.createSection({ actor: toActorContext(user), id: courseId, json: JSON.stringify(dto) }),
    );
  }

  @Put(':courseId/sections/:sectionId')
  @ApiOperation({ summary: 'Rename or reorder a course section' })
  updateSection(
    @CurrentUser() user: UserDto,
    @Param('courseId', ParseIntPipe) courseId: number,
    @Param('sectionId', ParseIntPipe) sectionId: number,
    @Body() dto: UpsertSectionDto,
  ) {
    return callGrpcJson(
      this.courseClient.updateSection({
        actor: toActorContext(user),
        parentId: courseId,
        childId: sectionId,
        json: JSON.stringify(dto),
      }),
    );
  }

  @Delete(':courseId/sections/:sectionId')
  @ApiOperation({ summary: 'Delete a section (moves its lessons back to the standalone Lesson Library)' })
  deleteSection(
    @CurrentUser() user: UserDto,
    @Param('courseId', ParseIntPipe) courseId: number,
    @Param('sectionId', ParseIntPipe) sectionId: number,
  ) {
    return callGrpc(
      this.courseClient.deleteSection({ actor: toActorContext(user), parentId: courseId, childId: sectionId }),
    );
  }

  // ---- Course Lessons ----

  @Post(':courseId/sections/:sectionId/lessons')
  @ApiOperation({ summary: 'Create a lesson inside a course section' })
  createLesson(
    @CurrentUser() user: UserDto,
    @Param('courseId', ParseIntPipe) courseId: number,
    @Param('sectionId', ParseIntPipe) sectionId: number,
    @Body() body: Record<string, unknown>,
  ) {
    return callGrpcJson(
      this.courseClient.createCourseLesson({
        actor: toActorContext(user),
        courseId,
        sectionId,
        json: JSON.stringify(body),
      }),
    );
  }

  @Post(':courseId/sections/:sectionId/lessons/attach')
  @ApiOperation({ summary: 'Attach an existing standalone lesson from the Lesson Library' })
  attachLesson(
    @CurrentUser() user: UserDto,
    @Param('courseId', ParseIntPipe) courseId: number,
    @Param('sectionId', ParseIntPipe) sectionId: number,
    @Body() dto: AttachItemIdDto,
  ) {
    return callGrpcJson(
      this.courseClient.attachLessonToSection({
        actor: toActorContext(user),
        courseId,
        sectionId,
        lessonId: dto.id,
      }),
    );
  }

  @Put(':courseId/sections/:sectionId/lessons/:lessonId')
  @ApiOperation({ summary: 'Update a lesson inside a course section' })
  updateLesson(
    @CurrentUser() user: UserDto,
    @Param('courseId', ParseIntPipe) courseId: number,
    @Param('sectionId', ParseIntPipe) sectionId: number,
    @Param('lessonId', ParseIntPipe) lessonId: number,
    @Body() body: Record<string, unknown>,
  ) {
    return callGrpcJson(
      this.courseClient.updateCourseLesson({
        actor: toActorContext(user),
        courseId,
        sectionId,
        lessonId,
        json: JSON.stringify(body),
      }),
    );
  }

  @Delete(':courseId/sections/:sectionId/lessons/:lessonId')
  @ApiOperation({ summary: 'Delete a lesson from a course section' })
  deleteLesson(
    @CurrentUser() user: UserDto,
    @Param('courseId', ParseIntPipe) courseId: number,
    @Param('sectionId', ParseIntPipe) sectionId: number,
    @Param('lessonId', ParseIntPipe) lessonId: number,
  ) {
    return callGrpc(
      this.courseClient.deleteCourseLesson({
        actor: toActorContext(user),
        courseId,
        sectionId,
        lessonId,
      }),
    );
  }

  // ---- Course Quizzes ----

  @Post(':courseId/quizzes')
  @ApiOperation({ summary: 'Create a quiz inside a course' })
  createQuiz(
    @CurrentUser() user: UserDto,
    @Param('courseId', ParseIntPipe) courseId: number,
    @Body() body: Record<string, unknown>,
  ) {
    return callGrpcJson(
      this.courseClient.createCourseQuiz({ actor: toActorContext(user), id: courseId, json: JSON.stringify(body) }),
    );
  }

  @Post(':courseId/quizzes/attach')
  @ApiOperation({ summary: 'Attach an existing standalone quiz from the Quiz Library' })
  attachQuiz(
    @CurrentUser() user: UserDto,
    @Param('courseId', ParseIntPipe) courseId: number,
    @Body() dto: AttachItemIdDto,
  ) {
    return callGrpcJson(
      this.courseClient.attachQuizToCourse({ actor: toActorContext(user), courseId, quizId: dto.id }),
    );
  }

  @Put(':courseId/quizzes/:quizId')
  @ApiOperation({ summary: 'Update a quiz attached to a course' })
  updateQuiz(
    @CurrentUser() user: UserDto,
    @Param('courseId', ParseIntPipe) courseId: number,
    @Param('quizId', ParseIntPipe) quizId: number,
    @Body() body: Record<string, unknown>,
  ) {
    return callGrpcJson(
      this.courseClient.updateCourseQuiz({
        actor: toActorContext(user),
        parentId: courseId,
        childId: quizId,
        json: JSON.stringify(body),
      }),
    );
  }

  @Delete(':courseId/quizzes/:quizId')
  @ApiOperation({ summary: 'Delete a quiz from a course' })
  deleteQuiz(
    @CurrentUser() user: UserDto,
    @Param('courseId', ParseIntPipe) courseId: number,
    @Param('quizId', ParseIntPipe) quizId: number,
  ) {
    return callGrpc(
      this.courseClient.deleteCourseQuiz({ actor: toActorContext(user), parentId: courseId, childId: quizId }),
    );
  }
}
