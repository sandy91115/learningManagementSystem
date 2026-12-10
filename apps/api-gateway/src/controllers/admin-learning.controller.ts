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
  type ILearningGrpcClient,
  type UserDto,
} from '@lokshala/contracts';
import type { Response } from 'express';
import { buildCsv } from '../common/csv.helper';
import { CurrentUser, RequirePermissions, RequireStudioAccess } from '../common/decorators';
import { callGrpc, callGrpcJson, toActorContext } from '../common/grpc-call.helper';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { MediaStorageService, type UploadedBinaryFile } from '../common/media-storage.service';

@ApiTags('Admin Studio — Grading, Live Sessions, Announcements & Students')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@RequireStudioAccess()
@Controller('v1/admin')
export class AdminLearningController implements OnModuleInit {
  private learningClient!: ILearningGrpcClient;

  constructor(
    @Inject(GRPC_CLIENT_TOKENS.LEARNING) private readonly grpcClient: ClientGrpc,
    private readonly storage: MediaStorageService,
  ) {}

  onModuleInit(): void {
    this.learningClient = this.grpcClient.getService<ILearningGrpcClient>(GRPC_SERVICES.LEARNING);
  }

  // ---- Course Assignments CRUD ----

  @Get('courses/:courseId/assignments')
  @RequirePermissions('courses.manage')
  listAssignments(@CurrentUser() user: UserDto, @Param('courseId', ParseIntPipe) courseId: number) {
    return callGrpcJson(
      this.learningClient.listCourseAssignments({ actor: toActorContext(user), id: courseId }),
    );
  }

  @Post('courses/:courseId/assignments')
  @RequirePermissions('courses.manage')
  @UseInterceptors(FileInterceptor('reference', { limits: { fileSize: 25 * 1024 * 1024 } }))
  async createAssignment(
    @CurrentUser() user: UserDto,
    @Param('courseId', ParseIntPipe) courseId: number,
    @UploadedFile() reference: UploadedBinaryFile | undefined,
    @Body() body: Record<string, unknown>,
  ) {
    let refMeta: { path: string; originalName: string; mime: string; size: number } | null = null;
    try {
      if (reference?.buffer?.length) {
        const saved = await this.storage.saveUpload(reference, `assignments/${courseId}`);
        refMeta = { path: saved.relativePath, originalName: saved.originalName, mime: saved.mime, size: saved.size };
      }
      return await callGrpcJson(
        this.learningClient.createAssignment({
          actor: toActorContext(user),
          id: courseId,
          json: JSON.stringify({ ...body, reference: refMeta }),
        }),
      );
    } catch (err) {
      if (refMeta) await this.storage.deleteQuietly(refMeta.path);
      throw err;
    }
  }

  @Put('courses/:courseId/assignments/:assignmentId')
  @RequirePermissions('courses.manage')
  updateAssignment(
    @CurrentUser() user: UserDto,
    @Param('courseId', ParseIntPipe) courseId: number,
    @Param('assignmentId', ParseIntPipe) assignmentId: number,
    @Body() body: Record<string, unknown>,
  ) {
    return callGrpcJson(
      this.learningClient.updateAssignment({
        actor: toActorContext(user),
        courseId,
        childId: assignmentId,
        json: JSON.stringify(body),
      }),
    );
  }

  @Delete('courses/:courseId/assignments/:assignmentId')
  @RequirePermissions('courses.manage')
  deleteAssignment(
    @CurrentUser() user: UserDto,
    @Param('courseId', ParseIntPipe) courseId: number,
    @Param('assignmentId', ParseIntPipe) assignmentId: number,
  ) {
    return callGrpc(
      this.learningClient.deleteAssignment({
        actor: toActorContext(user),
        courseId,
        childId: assignmentId,
      }),
    );
  }

  // ---- Course Live Sessions ----

  @Get('courses/:courseId/live-sessions')
  @RequirePermissions('courses.manage')
  listLiveSessions(@CurrentUser() user: UserDto, @Param('courseId', ParseIntPipe) courseId: number) {
    return callGrpcJson(
      this.learningClient.listCourseLiveSessions({ actor: toActorContext(user), id: courseId }),
    );
  }

  @Post('courses/:courseId/live-sessions')
  @RequirePermissions('courses.manage')
  createLiveSession(
    @CurrentUser() user: UserDto,
    @Param('courseId', ParseIntPipe) courseId: number,
    @Body() body: Record<string, unknown>,
  ) {
    return callGrpcJson(
      this.learningClient.createLiveSession({
        actor: toActorContext(user),
        id: courseId,
        json: JSON.stringify(body),
      }),
    );
  }

  @Put('courses/:courseId/live-sessions/:sessionId')
  @RequirePermissions('courses.manage')
  updateLiveSession(
    @CurrentUser() user: UserDto,
    @Param('courseId', ParseIntPipe) courseId: number,
    @Param('sessionId', ParseIntPipe) sessionId: number,
    @Body() body: Record<string, unknown>,
  ) {
    return callGrpcJson(
      this.learningClient.updateLiveSession({
        actor: toActorContext(user),
        courseId,
        childId: sessionId,
        json: JSON.stringify(body),
      }),
    );
  }

  @Delete('courses/:courseId/live-sessions/:sessionId')
  @RequirePermissions('courses.manage')
  deleteLiveSession(
    @CurrentUser() user: UserDto,
    @Param('courseId', ParseIntPipe) courseId: number,
    @Param('sessionId', ParseIntPipe) sessionId: number,
  ) {
    return callGrpc(
      this.learningClient.deleteLiveSession({
        actor: toActorContext(user),
        courseId,
        childId: sessionId,
      }),
    );
  }

  // ---- Course Announcements ----

  @Post('courses/:courseId/announcements')
  @RequirePermissions('courses.manage')
  createAnnouncement(
    @CurrentUser() user: UserDto,
    @Param('courseId', ParseIntPipe) courseId: number,
    @Body() body: Record<string, unknown>,
  ) {
    return callGrpcJson(
      this.learningClient.createAnnouncement({
        actor: toActorContext(user),
        id: courseId,
        json: JSON.stringify(body),
      }),
    );
  }

  @Delete('courses/:courseId/announcements/:announcementId')
  @RequirePermissions('courses.manage')
  deleteAnnouncement(
    @CurrentUser() user: UserDto,
    @Param('courseId', ParseIntPipe) courseId: number,
    @Param('announcementId', ParseIntPipe) announcementId: number,
  ) {
    return callGrpc(
      this.learningClient.deleteAnnouncement({
        actor: toActorContext(user),
        courseId,
        childId: announcementId,
      }),
    );
  }

  // ---- Assignment Grading Queue ----

  @Get('submissions')
  @RequirePermissions('assignments.grade')
  @ApiOperation({ summary: 'List student assignment submissions awaiting grading or graded' })
  listSubmissions(
    @CurrentUser() user: UserDto,
    @Query('courseId') courseId = '0',
    @Query('status') status = 'all',
    @Query('page') page = '1',
    @Query('limit') limit = '25',
  ) {
    return callGrpcJson(
      this.learningClient.listAdminSubmissions({
        actor: toActorContext(user),
        courseId: Number(courseId) || 0,
        status,
        page: Number(page) || 1,
        limit: Number(limit) || 25,
      }),
    );
  }

  @Put('submissions/:id')
  @RequirePermissions('assignments.grade')
  @ApiOperation({ summary: 'Grade an assignment submission (0–100) and attach feedback' })
  gradeSubmission(
    @CurrentUser() user: UserDto,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: Record<string, unknown>,
  ) {
    return callGrpcJson(
      this.learningClient.gradeSubmission({
        actor: toActorContext(user),
        id,
        json: JSON.stringify(body),
      }),
    );
  }

  // ---- Manual Quiz Grading Queue ----

  @Get('quiz-grading')
  @RequirePermissions('quizzes.grade')
  @ApiOperation({ summary: 'List submitted quiz attempts requiring or finishing manual essay grading' })
  listQuizGrading(
    @CurrentUser() user: UserDto,
    @Query('courseId') courseId = '0',
    @Query('status') status = 'pending',
    @Query('page') page = '1',
    @Query('limit') limit = '25',
  ) {
    return callGrpcJson(
      this.learningClient.listQuizGradingQueue({
        actor: toActorContext(user),
        courseId: Number(courseId) || 0,
        status,
        page: Number(page) || 1,
        limit: Number(limit) || 25,
      }),
    );
  }

  @Put('quiz-grading/:attemptId')
  @RequirePermissions('quizzes.grade')
  @ApiOperation({ summary: 'Score essay questions on a quiz attempt and recalculate final grade' })
  gradeQuiz(
    @CurrentUser() user: UserDto,
    @Param('attemptId', ParseIntPipe) attemptId: number,
    @Body() body: Record<string, unknown>,
  ) {
    return callGrpcJson(
      this.learningClient.gradeQuizAttempt({
        actor: toActorContext(user),
        id: attemptId,
        json: JSON.stringify(body),
      }),
    );
  }

  // ---- Admin Gradebook & CSV Export ----

  @Get('gradebook')
  @RequirePermissions('gradebook.view')
  @ApiOperation({ summary: 'View cohort weighted gradebook rows & grading scale' })
  adminGradebook(
    @CurrentUser() user: UserDto,
    @Query('courseId') courseId = '0',
    @Query('search') search = '',
  ) {
    return callGrpcJson(
      this.learningClient.getAdminGradebook({
        actor: toActorContext(user),
        courseId: Number(courseId) || 0,
        search,
      }),
    );
  }

  @Get('gradebook/export')
  @RequirePermissions('gradebook.view')
  @ApiOperation({ summary: 'Export formula-safe weighted gradebook CSV' })
  async exportGradebook(
    @CurrentUser() user: UserDto,
    @Query('courseId') courseId = '0',
    @Query('search') search = '',
    @Res() res: Response,
  ): Promise<void> {
    const data = await callGrpcJson<{
      rows: Array<{
        userName: string;
        userEmail: string;
        courseTitle: string;
        lessonPercent: number;
        quizPercent: number | null;
        assignmentPercent: number | null;
        finalScore: number;
        letter: string;
        gpa: number;
        completedAt: string | null;
      }>;
    }>(
      this.learningClient.getAdminGradebook({
        actor: toActorContext(user),
        courseId: Number(courseId) || 0,
        search,
      }),
    );

    const csv = buildCsv(
      ['Student', 'Email', 'Course', 'Lessons %', 'Quizzes %', 'Assignments %', 'Final %', 'Letter', 'GPA', 'Completed At'],
      data.rows.map((r) => [
        r.userName,
        r.userEmail,
        r.courseTitle,
        r.lessonPercent,
        r.quizPercent ?? '',
        r.assignmentPercent ?? '',
        r.finalScore,
        r.letter,
        r.gpa,
        r.completedAt ?? '',
      ]),
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="lokshala-gradebook.csv"');
    res.send(csv);
  }

  @Put('gradebook/config')
  @RequirePermissions('gradebook.configure')
  @ApiOperation({ summary: 'Update weighted gradebook percentages and grading scale bands' })
  updateGradebookConfig(@CurrentUser() user: UserDto, @Body() body: Record<string, unknown>) {
    return callGrpcJson(
      this.learningClient.updateGradebookConfig({
        actor: toActorContext(user),
        json: JSON.stringify(body),
      }),
    );
  }

  // ---- Students & Enrollments ----

  @Get('enrollments')
  @RequirePermissions('students.manage')
  @ApiOperation({ summary: 'List student enrollments across managed courses' })
  listEnrollments(
    @CurrentUser() user: UserDto,
    @Query('courseId') courseId = '0',
    @Query('status') status = 'all',
    @Query('search') search = '',
    @Query('page') page = '1',
    @Query('limit') limit = '25',
  ) {
    return callGrpcJson(
      this.learningClient.listAdminEnrollments({
        actor: toActorContext(user),
        courseId: Number(courseId) || 0,
        status,
        search,
        page: Number(page) || 1,
        limit: Number(limit) || 25,
      }),
    );
  }

  @Post('enrollments')
  @RequirePermissions('students.manage')
  @ApiOperation({ summary: 'Grant course access to a single learner by email or userId' })
  grantEnrollment(@CurrentUser() user: UserDto, @Body() body: Record<string, unknown>) {
    return callGrpcJson(
      this.learningClient.adminGrantEnrollment({
        actor: toActorContext(user),
        json: JSON.stringify(body),
      }),
    );
  }

  @Post('enrollments/bulk')
  @RequirePermissions('students.manage')
  @ApiOperation({ summary: 'Bulk enroll up to 500 learners by email list / pasted CSV' })
  bulkEnroll(@CurrentUser() user: UserDto, @Body() body: Record<string, unknown>) {
    return callGrpcJson(
      this.learningClient.adminBulkEnroll({
        actor: toActorContext(user),
        json: JSON.stringify(body),
      }),
      25_000,
    );
  }

  @Put('enrollments/:id')
  @RequirePermissions('students.manage')
  @ApiOperation({ summary: 'Update enrollment status (active | suspended | revoked) or expiry' })
  updateEnrollment(
    @CurrentUser() user: UserDto,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: Record<string, unknown>,
  ) {
    return callGrpcJson(
      this.learningClient.adminUpdateEnrollment({
        actor: toActorContext(user),
        id,
        json: JSON.stringify(body),
      }),
    );
  }
}
