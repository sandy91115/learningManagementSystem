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
  Res,
  UseGuards,
} from '@nestjs/common';
import type { ClientGrpc } from '@nestjs/microservices';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  GRPC_CLIENT_TOKENS,
  GRPC_SERVICES,
  type IEngagementGrpcClient,
  type UserDto,
} from '@lokshala/contracts';
import type { Response } from 'express';
import { buildCsv } from '../common/csv.helper';
import { CurrentUser, RateLimit, RequirePermissions, RequireStudioAccess } from '../common/decorators';
import { callGrpc, callGrpcJson, toActorContext } from '../common/grpc-call.helper';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';

@ApiTags('Admin Studio — Analytics, Email Templates, Webhooks, Settings & Setup')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@RequireStudioAccess()
@Controller('v1/admin')
export class AdminEngagementController implements OnModuleInit {
  private engagementClient!: IEngagementGrpcClient;

  constructor(@Inject(GRPC_CLIENT_TOKENS.ENGAGEMENT) private readonly grpcClient: ClientGrpc) {}

  onModuleInit(): void {
    this.engagementClient = this.grpcClient.getService<IEngagementGrpcClient>(GRPC_SERVICES.ENGAGEMENT);
  }

  // ---- Statistics & Reports ----

  @Get('reports/export')
  @RequirePermissions('statistics.view')
  @ApiOperation({ summary: 'Export course enrollment & completion analytics as CSV' })
  async exportReportCsv(
    @CurrentUser() user: UserDto,
    @Query('range') range = '30d',
    @Query('from') from = '',
    @Query('to') to = '',
    @Res() res: Response,
  ) {
    const report = await callGrpcJson<{
      courses: Array<{ id: number; title: string; status: string; enrollments: number; completed: number; completionRate: number }>;
    }>(
      this.engagementClient.getAnalyticsReport({
        actor: toActorContext(user, 'courses.manage_all'),
        range,
        from,
        to,
        courseId: 0,
      }),
    );
    const csv = buildCsv(
      ['Course ID', 'Title', 'Status', 'Total Enrollments', 'Completed', 'Completion Rate (%)'],
      (report.courses ?? []).map((c) => [c.id, c.title, c.status, c.enrollments, c.completed, c.completionRate]),
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="lokshala-analytics-${range}.csv"`);
    res.send(csv);
  }

  @Get('reports')
  @RequirePermissions('statistics.view')
  @ApiOperation({ summary: 'Cross-service platform/instructor analytics, trend chart & lesson drop-off funnel' })
  getReport(
    @CurrentUser() user: UserDto,
    @Query('range') range = '7d',
    @Query('from') from = '',
    @Query('to') to = '',
    @Query('courseId') courseId = '0',
  ) {
    return callGrpcJson(
      this.engagementClient.getAnalyticsReport({
        actor: toActorContext(user, 'courses.manage_all'),
        range,
        from,
        to,
        courseId: Number(courseId) || 0,
      }),
    );
  }

  // ---- Email Templates & Scheduled Reminders ----

  @Get('email-templates')
  @RequirePermissions('email_templates.manage')
  @ApiOperation({ summary: 'List all editable transactional & reminder email templates' })
  listTemplates() {
    return callGrpcJson(this.engagementClient.listEmailTemplates({}));
  }

  @Put('email-templates/:key')
  @RequirePermissions('email_templates.manage')
  @ApiOperation({ summary: 'Customize an email template subject, body, or enabled toggle' })
  updateTemplate(
    @CurrentUser() user: UserDto,
    @Param('key') key: string,
    @Body() body: Record<string, unknown>,
  ) {
    return callGrpcJson(
      this.engagementClient.updateEmailTemplate({
        actor: toActorContext(user, 'email_templates.manage'),
        key,
        json: JSON.stringify(body ?? {}),
      }),
    );
  }

  @Delete('email-templates/:key')
  @RequirePermissions('email_templates.manage')
  @ApiOperation({ summary: 'Reset an email template back to its default copy' })
  resetTemplate(@CurrentUser() user: UserDto, @Param('key') key: string) {
    return callGrpc(
      this.engagementClient.resetEmailTemplate({
        actor: toActorContext(user, 'email_templates.manage'),
        key,
      }),
    );
  }

  @Get('reminders/logs')
  @RequirePermissions('email_templates.manage')
  @ApiOperation({ summary: 'Inspect recent deduplicated reminder deliveries' })
  listReminderLogs(@Query('limit') limit = '50') {
    return callGrpcJson(this.engagementClient.listReminderLogs({ limit: Number(limit) || 50 }));
  }

  @Post('reminders/run')
  @HttpCode(HttpStatus.OK)
  @RateLimit('reminders:run', 10, 60)
  @RequirePermissions('email_templates.manage')
  @ApiOperation({ summary: 'Manually trigger a learning reminder sweep (live sessions, deadlines, expiries)' })
  runReminders(@CurrentUser() user: UserDto) {
    return callGrpcJson(
      this.engagementClient.runRemindersNow({ actor: toActorContext(user, 'email_templates.manage') }),
    );
  }

  // ---- Outbound HMAC Webhooks ----

  @Get('webhooks/deliveries')
  @RequirePermissions('webhooks.manage')
  @ApiOperation({ summary: 'List recent outbound webhook delivery attempts' })
  listDeliveries(@Query('endpointId') endpointId = '0', @Query('limit') limit = '50') {
    return callGrpcJson(
      this.engagementClient.listWebhookDeliveries({
        endpointId: Number(endpointId) || 0,
        limit: Number(limit) || 50,
      }),
    );
  }

  @Post('webhooks/deliveries/:id/retry')
  @HttpCode(HttpStatus.OK)
  @RateLimit('webhooks:retry', 30, 60)
  @RequirePermissions('webhooks.manage')
  @ApiOperation({ summary: 'Retry a previous outbound webhook delivery' })
  retryDelivery(@CurrentUser() user: UserDto, @Param('id', ParseIntPipe) id: number) {
    return callGrpcJson(
      this.engagementClient.retryWebhookDelivery({ actor: toActorContext(user, 'webhooks.manage'), id }),
    );
  }

  @Get('webhooks')
  @RequirePermissions('webhooks.manage')
  @ApiOperation({ summary: 'List configured outbound webhook endpoints (masked secrets)' })
  listWebhooks() {
    return callGrpcJson(this.engagementClient.listWebhooks({}));
  }

  @Post('webhooks')
  @RequirePermissions('webhooks.manage')
  @ApiOperation({ summary: 'Register an SSRF-checked outbound webhook endpoint with HMAC secret' })
  createWebhook(@CurrentUser() user: UserDto, @Body() body: Record<string, unknown>) {
    return callGrpcJson(
      this.engagementClient.createWebhook({
        actor: toActorContext(user, 'webhooks.manage'),
        json: JSON.stringify(body ?? {}),
      }),
    );
  }

  @Put('webhooks/:id')
  @RequirePermissions('webhooks.manage')
  @ApiOperation({ summary: 'Update webhook name, URL, events, or active flag' })
  updateWebhook(
    @CurrentUser() user: UserDto,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: Record<string, unknown>,
  ) {
    return callGrpcJson(
      this.engagementClient.updateWebhook({
        actor: toActorContext(user, 'webhooks.manage'),
        id,
        json: JSON.stringify(body ?? {}),
      }),
    );
  }

  @Post('webhooks/:id/rotate')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('webhooks.manage')
  @ApiOperation({ summary: 'Rotate HMAC signing secret for a webhook endpoint' })
  rotateSecret(@CurrentUser() user: UserDto, @Param('id', ParseIntPipe) id: number) {
    return callGrpcJson(
      this.engagementClient.rotateWebhookSecret({ actor: toActorContext(user, 'webhooks.manage'), id }),
    );
  }

  @Post('webhooks/:id/test')
  @HttpCode(HttpStatus.OK)
  @RateLimit('webhooks:test', 20, 60)
  @RequirePermissions('webhooks.manage')
  @ApiOperation({ summary: 'Send a signed test ping to a webhook endpoint' })
  testWebhook(@CurrentUser() user: UserDto, @Param('id', ParseIntPipe) id: number) {
    return callGrpcJson(
      this.engagementClient.testWebhook({ actor: toActorContext(user, 'webhooks.manage'), id }),
    );
  }

  @Delete('webhooks/:id')
  @RequirePermissions('webhooks.manage')
  @ApiOperation({ summary: 'Delete a webhook endpoint and its delivery logs' })
  deleteWebhook(@CurrentUser() user: UserDto, @Param('id', ParseIntPipe) id: number) {
    return callGrpc(
      this.engagementClient.deleteWebhook({ actor: toActorContext(user, 'webhooks.manage'), id }),
    );
  }

  // ---- Platform Settings ----

  @Get('settings')
  @RequirePermissions('settings.manage')
  @ApiOperation({ summary: 'Load platform branding, policy, GST, and session settings' })
  getSettings() {
    return callGrpcJson(this.engagementClient.getSettings({}));
  }

  @Put('settings')
  @RequirePermissions('settings.manage')
  @ApiOperation({ summary: 'Save platform settings' })
  updateSettings(@CurrentUser() user: UserDto, @Body() body: Record<string, unknown>) {
    return callGrpcJson(
      this.engagementClient.updateSettings({
        actor: toActorContext(user, 'settings.manage'),
        json: JSON.stringify(body ?? {}),
      }),
    );
  }

  // ---- Setup & Live Keys ----

  @Get('setup')
  @RequirePermissions('setup.manage')
  @ApiOperation({ summary: 'Inspect non-secret integration config, masked secret statuses, and callback URLs' })
  getSetup() {
    return callGrpcJson(this.engagementClient.getSetupStatus({}));
  }

  @Put('setup')
  @RequirePermissions('setup.manage')
  @ApiOperation({ summary: 'Update integration toggles, non-secret config, and encrypted-at-rest secrets' })
  updateSetup(@CurrentUser() user: UserDto, @Body() body: Record<string, unknown>) {
    return callGrpcJson(
      this.engagementClient.updateSetup({
        actor: toActorContext(user, 'setup.manage'),
        json: JSON.stringify(body ?? {}),
      }),
    );
  }

  @Post('setup/test-email')
  @HttpCode(HttpStatus.OK)
  @RateLimit('setup:test-email', 10, 60)
  @RequirePermissions('setup.manage')
  @ApiOperation({ summary: 'Send a test email using configured SMTP or log fallback mailer' })
  sendTestEmail(@CurrentUser() user: UserDto, @Body() body: Record<string, unknown>) {
    return callGrpc(
      this.engagementClient.sendTestEmail({
        actor: toActorContext(user, 'setup.manage'),
        json: JSON.stringify(body ?? {}),
      }),
    );
  }
}
