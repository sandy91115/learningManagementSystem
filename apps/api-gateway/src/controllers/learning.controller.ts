import { createReadStream } from 'node:fs';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  OnModuleInit,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
  Req,
  Res,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { ClientGrpc } from '@nestjs/microservices';
import { FilesInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  GRPC_CLIENT_TOKENS,
  GRPC_SERVICES,
  type CertificateDto,
  type ILearningGrpcClient,
  type UserDto,
} from '@lokshala/contracts';
import type { Request, Response } from 'express';
import { buildCertificatePdf } from '../common/certificate-pdf.helper';
import { CurrentUser, RateLimit } from '../common/decorators';
import { callGrpc, callGrpcJson, toActorContext } from '../common/grpc-call.helper';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { MediaStorageService, type UploadedBinaryFile } from '../common/media-storage.service';
import { extractBearerToken } from '../common/request-context';

@ApiTags('Learning, Quizzes, Assignments, Gradebook & Community')
@Controller('v1')
export class LearningController implements OnModuleInit {
  private learningClient!: ILearningGrpcClient;
  private readonly frontendUrl: string;
  private readonly jwtSecret: string;

  constructor(
    @Inject(GRPC_CLIENT_TOKENS.LEARNING) private readonly grpcClient: ClientGrpc,
    private readonly storage: MediaStorageService,
    private readonly jwtService: JwtService,
    config: ConfigService,
  ) {
    this.frontendUrl = config.get<string>('FRONTEND_URL', 'http://localhost:4200').replace(/\/+$/, '');
    this.jwtSecret = config.get<string>(
      'JWT_ACCESS_SECRET',
      'change-me-access-secret-min-32-chars-lokshala-dev',
    );
  }

  onModuleInit(): void {
    this.learningClient = this.grpcClient.getService<ILearningGrpcClient>(GRPC_SERVICES.LEARNING);
  }

  // ---- Public Certificate & Community Reads ----

  @Get('certificates/:code')
  @ApiOperation({ summary: 'Verify and read a public course completion certificate' })
  getCertificate(@Param('code') code: string) {
    return callGrpcJson(this.learningClient.getCertificateByCode({ code }));
  }

  @Get('certificates/:code/pdf')
  @ApiOperation({ summary: 'Download a printable landscape PDF completion certificate' })
  async getCertificatePdf(@Param('code') code: string, @Res() res: Response): Promise<void> {
    const { certificate } = await callGrpcJson<{ certificate: CertificateDto }>(
      this.learningClient.getCertificateByCode({ code }),
    );
    const pdf = buildCertificatePdf(certificate, `${this.frontendUrl}/certificates/${certificate.certificateCode}`);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="lokshala-certificate-${certificate.courseSlug}.pdf"`,
    );
    res.setHeader('Content-Length', String(pdf.length));
    res.send(pdf);
  }

  @Get('courses/:courseId/announcements')
  @ApiOperation({ summary: 'List announcements for a course' })
  announcements(@Param('courseId', ParseIntPipe) courseId: number) {
    return callGrpcJson(this.learningClient.listCourseAnnouncements({ id: courseId }));
  }

  @Get('courses/:courseId/community')
  @ApiOperation({ summary: 'Get ratings, reviews, threaded Q&A discussions, and caller wishlist flag' })
  async community(
    @Param('courseId', ParseIntPipe) courseId: number,
    @Query('lessonId') lessonId = '0',
    @Req() req: Request,
  ) {
    let viewerUserId = 0;
    const token = extractBearerToken(req);
    if (token) {
      try {
        const claims = await this.jwtService.verifyAsync<{ sub: number }>(token, { secret: this.jwtSecret });
        viewerUserId = Number(claims.sub) || 0;
      } catch {
        viewerUserId = 0;
      }
    }
    return callGrpcJson(
      this.learningClient.getCourseCommunity({
        viewerUserId,
        courseId,
        lessonId: Number(lessonId) || 0,
      }),
    );
  }

  // ---- Enrollments & Lesson Player ----

  @Get('my-learning')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List active enrollments, completion progress & certificates for current learner' })
  myLearning(@CurrentUser() user: UserDto) {
    return callGrpcJson(this.learningClient.getMyLearning({ actor: toActorContext(user) }));
  }

  @Get('courses/:courseId/enrollment')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Check current learner enrollment status for a course' })
  enrollmentStatus(@CurrentUser() user: UserDto, @Param('courseId', ParseIntPipe) courseId: number) {
    return callGrpcJson(
      this.learningClient.getEnrollmentStatus({ actor: toActorContext(user), id: courseId }),
    );
  }

  @Post('courses/:courseId/enroll')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Self-enroll in a free published course' })
  enroll(@CurrentUser() user: UserDto, @Param('courseId', ParseIntPipe) courseId: number) {
    return callGrpcJson(
      this.learningClient.enrollCourse({ actor: toActorContext(user), id: courseId, json: '{}' }),
    );
  }

  @Post('courses/:courseId/finish')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Manually finish a course when allowFinishButton is enabled' })
  finish(@CurrentUser() user: UserDto, @Param('courseId', ParseIntPipe) courseId: number) {
    return callGrpcJson(
      this.learningClient.finishCourse({ actor: toActorContext(user), id: courseId }),
    );
  }

  @Post('courses/:courseId/retake')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Reset lesson progress for a course retake within retakeLimit' })
  retake(@CurrentUser() user: UserDto, @Param('courseId', ParseIntPipe) courseId: number) {
    return callGrpcJson(
      this.learningClient.retakeCourse({ actor: toActorContext(user), id: courseId }),
    );
  }

  @Get('learn/:slug')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Open course learning player at next incomplete lesson' })
  openPlayer(@CurrentUser() user: UserDto, @Param('slug') slug: string) {
    return callGrpcJson(
      this.learningClient.getCoursePlayer({ actor: toActorContext(user), courseSlug: slug, lessonId: 0 }),
    );
  }

  @Get('learn/:slug/lessons/:lessonId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Load a specific lesson inside the course learning player' })
  openLesson(
    @CurrentUser() user: UserDto,
    @Param('slug') slug: string,
    @Param('lessonId', ParseIntPipe) lessonId: number,
  ) {
    return callGrpcJson(
      this.learningClient.getCoursePlayer({ actor: toActorContext(user), courseSlug: slug, lessonId }),
    );
  }

  @Put('learn/:courseId/lessons/:lessonId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Toggle lesson completion and/or save personal lesson notes' })
  completeLesson(
    @CurrentUser() user: UserDto,
    @Param('courseId', ParseIntPipe) courseId: number,
    @Param('lessonId', ParseIntPipe) lessonId: number,
    @Body() body: Record<string, unknown>,
  ) {
    return callGrpcJson(
      this.learningClient.completeLesson({
        actor: toActorContext(user),
        courseId,
        lessonId,
        json: JSON.stringify(body),
      }),
    );
  }

  @Post('learn/:courseId/lessons/:lessonId/progress')
  @HttpCode(HttpStatus.OK)
  @RateLimit('video-progress', 60, 60)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Record monotonic video watch telemetry (auto-completes at >= 90%)' })
  trackVideo(
    @CurrentUser() user: UserDto,
    @Param('courseId', ParseIntPipe) courseId: number,
    @Param('lessonId', ParseIntPipe) lessonId: number,
    @Body() body: Record<string, unknown>,
  ) {
    return callGrpcJson(
      this.learningClient.trackVideoProgress({
        actor: toActorContext(user),
        courseId,
        lessonId,
        json: JSON.stringify(body),
      }),
    );
  }

  // ---- Quiz Attempts ----

  @Post('courses/:courseId/quizzes/:quizId/attempts')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Start a new quiz attempt or resume an active unsubmitted one' })
  startQuiz(
    @CurrentUser() user: UserDto,
    @Param('courseId', ParseIntPipe) courseId: number,
    @Param('quizId', ParseIntPipe) quizId: number,
  ) {
    return callGrpcJson(
      this.learningClient.startQuizAttempt({
        actor: toActorContext(user),
        courseId,
        childId: quizId,
      }),
    );
  }

  @Get('attempts/:attemptId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get active quiz attempt questions or graded review (redacted by quiz rules)' })
  getAttempt(@CurrentUser() user: UserDto, @Param('attemptId', ParseIntPipe) attemptId: number) {
    return callGrpcJson(
      this.learningClient.getQuizAttempt({ actor: toActorContext(user), id: attemptId }),
    );
  }

  @Post('attempts/:attemptId/check')
  @HttpCode(HttpStatus.OK)
  @RateLimit('quiz-check', 30, 60)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Instant-check one answer on an active attempt when enabled on the quiz' })
  checkQuestion(
    @CurrentUser() user: UserDto,
    @Param('attemptId', ParseIntPipe) attemptId: number,
    @Body() body: Record<string, unknown>,
  ) {
    return callGrpcJson(
      this.learningClient.checkQuizQuestion({
        actor: toActorContext(user),
        id: attemptId,
        json: JSON.stringify(body),
      }),
    );
  }

  @Put('attempts/:attemptId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Submit quiz attempt answers for auto-grading or manual essay review' })
  submitAttempt(
    @CurrentUser() user: UserDto,
    @Param('attemptId', ParseIntPipe) attemptId: number,
    @Body() body: Record<string, unknown>,
  ) {
    return callGrpcJson(
      this.learningClient.submitQuizAttempt({
        actor: toActorContext(user),
        id: attemptId,
        json: JSON.stringify(body),
      }),
    );
  }

  // ---- Assignments & Files ----

  @Post('courses/:courseId/assignments/:assignmentId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiConsumes('multipart/form-data', 'application/json')
  @UseInterceptors(FilesInterceptor('files', 10, { limits: { fileSize: 25 * 1024 * 1024 } }))
  @ApiOperation({ summary: 'Submit or resubmit an assignment with optional multiple file attachments' })
  async submitAssignment(
    @CurrentUser() user: UserDto,
    @Param('courseId', ParseIntPipe) courseId: number,
    @Param('assignmentId', ParseIntPipe) assignmentId: number,
    @UploadedFiles() files: UploadedBinaryFile[] | undefined,
    @Body() body: { body?: string },
  ) {
    const savedFiles: Array<{ path: string; originalName: string; mime: string; size: number }> = [];
    try {
      for (const file of files ?? []) {
        const saved = await this.storage.saveUpload(file, `submissions/${courseId}-${assignmentId}`);
        savedFiles.push({
          path: saved.relativePath,
          originalName: saved.originalName,
          mime: saved.mime,
          size: saved.size,
        });
      }
      return await callGrpcJson(
        this.learningClient.submitAssignment({
          actor: toActorContext(user),
          courseId,
          childId: assignmentId,
          json: JSON.stringify({ body: body?.body ?? '', files: savedFiles }),
        }),
      );
    } catch (err) {
      await Promise.all(savedFiles.map((f) => this.storage.deleteQuietly(f.path)));
      throw err;
    }
  }

  @Get('courses/:courseId/assignments/:assignmentId/reference')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  async downloadReference(
    @CurrentUser() user: UserDto,
    @Param('courseId', ParseIntPipe) courseId: number,
    @Param('assignmentId', ParseIntPipe) assignmentId: number,
    @Res() res: Response,
  ): Promise<void> {
    const file = await callGrpcJson<{ path: string; originalName: string; mime: string; size: number }>(
      this.learningClient.getAssignmentReference({
        actor: toActorContext(user),
        courseId,
        childId: assignmentId,
      }),
    );
    this.streamAttachment(file, res);
  }

  @Get('submission-files/:fileId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  async downloadSubmissionFile(
    @CurrentUser() user: UserDto,
    @Param('fileId', ParseIntPipe) fileId: number,
    @Res() res: Response,
  ): Promise<void> {
    const file = await callGrpcJson<{ path: string; originalName: string; mime: string; size: number }>(
      this.learningClient.getSubmissionFile({ actor: toActorContext(user), id: fileId }),
    );
    this.streamAttachment(file, res);
  }

  @Delete('submission-files/:fileId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  async deleteSubmissionFile(
    @CurrentUser() user: UserDto,
    @Param('fileId', ParseIntPipe) fileId: number,
  ) {
    const res = await callGrpcJson<{ success: boolean; message: string; deletedPath: string }>(
      this.learningClient.deleteSubmissionFile({ actor: toActorContext(user), id: fileId }),
    );
    await this.storage.deleteQuietly(res.deletedPath);
    return { success: res.success, message: res.message };
  }

  // ---- Gradebook & Calendar ----

  @Get('gradebook')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get weighted student gradebook across all active enrollments' })
  myGradebook(@CurrentUser() user: UserDto) {
    return callGrpcJson(this.learningClient.getMyGradebook({ actor: toActorContext(user) }));
  }

  @Get('calendar')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List live sessions, assignment deadlines, and drip unlock dates' })
  async myCalendar(@CurrentUser() user: UserDto, @Query('month') month = '') {
    const res = await callGrpcJson<{ month: string; events: unknown[] }>(
      this.learningClient.getMyCalendar({ actor: toActorContext(user), month }),
    );
    return { month: res.month, events: res.events };
  }

  @Get('calendar/export.ics')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Export enrolled learning schedule as an iCalendar (.ics) file' })
  async exportIcs(@CurrentUser() user: UserDto, @Res() res: Response): Promise<void> {
    const data = await callGrpcJson<{ ics: string }>(
      this.learningClient.getMyCalendar({ actor: toActorContext(user), month: '' }),
    );
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="lokshala-calendar.ics"');
    res.send(data.ics);
  }

  // ---- Wishlist, Reviews & Discussions ----

  @Get('wishlist')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  myWishlist(@CurrentUser() user: UserDto) {
    return callGrpcJson(this.learningClient.getMyWishlist({ actor: toActorContext(user) }));
  }

  @Post('courses/:courseId/wishlist')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  toggleWishlist(@CurrentUser() user: UserDto, @Param('courseId', ParseIntPipe) courseId: number) {
    return callGrpcJson(
      this.learningClient.toggleWishlist({ actor: toActorContext(user), id: courseId }),
    );
  }

  @Post('courses/:courseId/reviews')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  upsertReview(
    @CurrentUser() user: UserDto,
    @Param('courseId', ParseIntPipe) courseId: number,
    @Body() body: Record<string, unknown>,
  ) {
    return callGrpcJson(
      this.learningClient.upsertReview({
        actor: toActorContext(user),
        id: courseId,
        json: JSON.stringify(body),
      }),
    );
  }

  @Delete('courses/:courseId/reviews/:reviewId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  deleteReview(
    @CurrentUser() user: UserDto,
    @Param('courseId', ParseIntPipe) courseId: number,
    @Param('reviewId', ParseIntPipe) reviewId: number,
  ) {
    return callGrpc(
      this.learningClient.deleteReview({
        actor: toActorContext(user),
        courseId,
        childId: reviewId,
      }),
    );
  }

  @Post('courses/:courseId/discussions')
  @RateLimit('discussions', 20, 60)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  createDiscussion(
    @CurrentUser() user: UserDto,
    @Param('courseId', ParseIntPipe) courseId: number,
    @Body() body: Record<string, unknown>,
  ) {
    return callGrpcJson(
      this.learningClient.createDiscussion({
        actor: toActorContext(user),
        id: courseId,
        json: JSON.stringify(body),
      }),
    );
  }

  @Put('courses/:courseId/discussions/:discussionId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  updateDiscussion(
    @CurrentUser() user: UserDto,
    @Param('courseId', ParseIntPipe) courseId: number,
    @Param('discussionId', ParseIntPipe) discussionId: number,
    @Body() body: Record<string, unknown>,
  ) {
    return callGrpcJson(
      this.learningClient.updateDiscussion({
        actor: toActorContext(user),
        courseId,
        childId: discussionId,
        json: JSON.stringify(body),
      }),
    );
  }

  @Delete('courses/:courseId/discussions/:discussionId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  deleteDiscussion(
    @CurrentUser() user: UserDto,
    @Param('courseId', ParseIntPipe) courseId: number,
    @Param('discussionId', ParseIntPipe) discussionId: number,
  ) {
    return callGrpc(
      this.learningClient.deleteDiscussion({
        actor: toActorContext(user),
        courseId,
        childId: discussionId,
      }),
    );
  }

  private streamAttachment(
    file: { path: string; originalName: string; mime: string; size: number },
    res: Response,
  ): void {
    const abs = this.storage.resolveExistingFile(file.path);
    const safeName = file.originalName.replace(/["\r\n]/g, '_');
    res.setHeader('Content-Type', file.mime || 'application/octet-stream');
    res.setHeader('Content-Length', String(file.size));
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    createReadStream(abs).pipe(res);
  }
}
