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
  type ICommerceGrpcClient,
  type UserDto,
} from '@lokshala/contracts';
import type { Response } from 'express';
import { buildCsv } from '../common/csv.helper';
import { CurrentUser, RequirePermissions, RequireStudioAccess } from '../common/decorators';
import { callGrpc, callGrpcJson, toActorContext } from '../common/grpc-call.helper';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';

@ApiTags('Admin Studio — Bundles, Memberships, Coupons, Orders & Earnings')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@RequireStudioAccess()
@Controller('v1/admin')
export class AdminCommerceController implements OnModuleInit {
  private commerceClient!: ICommerceGrpcClient;

  constructor(@Inject(GRPC_CLIENT_TOKENS.COMMERCE) private readonly grpcClient: ClientGrpc) {}

  onModuleInit(): void {
    this.commerceClient = this.grpcClient.getService<ICommerceGrpcClient>(GRPC_SERVICES.COMMERCE);
  }

  // ---- Billing & Commission Config ----

  @Put('commerce/config')
  @RequirePermissions('orders.manage')
  @ApiOperation({ summary: 'Update GST billing and manual payment overrides' })
  updateBillingConfig(@CurrentUser() user: UserDto, @Body() body: Record<string, unknown>) {
    return callGrpcJson(
      this.commerceClient.updateCommerceConfig({
        actor: toActorContext(user, 'orders.manage'),
        json: JSON.stringify({
          manualPaymentsEnabled: body.manualPaymentsEnabled,
          gstEnabled: body.gstEnabled,
          gstRatePercent: body.gstRatePercent,
          gstCompanyName: body.gstCompanyName,
          gstNumber: body.gstNumber,
          gstAddress: body.gstAddress,
        }),
      }),
    );
  }

  @Put('earnings/config')
  @RequirePermissions('payouts.manage')
  @ApiOperation({ summary: 'Update default instructor commission % and minimum payout threshold' })
  updateCommissionConfig(@CurrentUser() user: UserDto, @Body() body: Record<string, unknown>) {
    return callGrpcJson(
      this.commerceClient.updateCommerceConfig({
        actor: toActorContext(user, 'payouts.manage'),
        json: JSON.stringify({
          defaultCommissionPercent: body.defaultCommissionPercent,
          minPayoutAmount: body.minPayoutAmount,
        }),
      }),
    );
  }

  // ---- Orders & Refunds ----

  @Get('orders/export')
  @RequirePermissions('orders.manage')
  @ApiOperation({ summary: 'Export filtered orders report as CSV' })
  async exportOrdersCsv(
    @CurrentUser() user: UserDto,
    @Query('status') status = 'all',
    @Query('search') search = '',
    @Res() res: Response,
  ) {
    const data = await callGrpcJson<{ items: Array<Record<string, unknown>> }>(
      this.commerceClient.listAdminOrders({
        actor: toActorContext(user, 'orders.manage'),
        status,
        search,
        page: 1,
        limit: 100,
      }),
    );
    const csv = buildCsv(
      ['Invoice', 'Learner', 'Email', 'Summary', 'Subtotal (INR)', 'Discount (INR)', 'GST (INR)', 'Total (INR)', 'Status', 'Gateway', 'Created At'],
      (data.items ?? []).map((o) => [
        String(o.invoiceNumber ?? ''),
        String(o.userName ?? ''),
        String(o.userEmail ?? ''),
        String(o.summaryTitle ?? ''),
        (Number(o.subtotalAmount ?? 0) / 100).toFixed(2),
        (Number(o.discountAmount ?? 0) / 100).toFixed(2),
        (Number(o.taxAmount ?? 0) / 100).toFixed(2),
        (Number(o.amount ?? 0) / 100).toFixed(2),
        String(o.status ?? ''),
        String(o.gateway ?? ''),
        String(o.createdAt ?? ''),
      ]),
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="lokshala-orders.csv"');
    res.send(csv);
  }

  @Get('orders')
  @RequirePermissions('orders.manage')
  @ApiOperation({ summary: 'List all platform orders with revenue & GST totals' })
  listOrders(
    @CurrentUser() user: UserDto,
    @Query('status') status = 'all',
    @Query('search') search = '',
    @Query('page') page = '1',
    @Query('limit') limit = '50',
  ) {
    return callGrpcJson(
      this.commerceClient.listAdminOrders({
        actor: toActorContext(user, 'orders.manage'),
        status,
        search,
        page: Number(page) || 1,
        limit: Number(limit) || 50,
      }),
    );
  }

  @Put('orders/:id/settle')
  @RequirePermissions('orders.manage')
  @ApiOperation({ summary: 'Manually approve (paid) or cancel a non-gateway pending order' })
  settleOrder(
    @CurrentUser() user: UserDto,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: Record<string, unknown>,
  ) {
    return callGrpcJson(
      this.commerceClient.adminSettleOrder({
        actor: toActorContext(user, 'orders.manage'),
        id,
        json: JSON.stringify(body ?? {}),
      }),
    );
  }

  @Post('orders/:id/refund')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('orders.manage')
  @ApiOperation({ summary: 'Issue a full refund (Razorpay idempotent API or manual reversal)' })
  refundOrder(
    @CurrentUser() user: UserDto,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: Record<string, unknown>,
  ) {
    return callGrpcJson(
      this.commerceClient.adminRefundOrder({
        actor: toActorContext(user, 'orders.manage'),
        id,
        json: JSON.stringify(body ?? {}),
      }),
    );
  }

  // ---- Coupons ----

  @Get('coupons')
  @RequirePermissions('coupons.manage')
  @ApiOperation({ summary: 'List discount coupons' })
  listCoupons(
    @CurrentUser() user: UserDto,
    @Query('status') status = 'all',
    @Query('search') search = '',
    @Query('page') page = '1',
    @Query('limit') limit = '50',
  ) {
    return callGrpcJson(
      this.commerceClient.listAdminCoupons({
        actor: toActorContext(user, 'coupons.manage'),
        status,
        search,
        page: Number(page) || 1,
        limit: Number(limit) || 50,
      }),
    );
  }

  @Post('coupons')
  @RequirePermissions('coupons.manage')
  @ApiOperation({ summary: 'Create a percent or fixed discount coupon' })
  createCoupon(@CurrentUser() user: UserDto, @Body() body: Record<string, unknown>) {
    return callGrpcJson(
      this.commerceClient.createCoupon({
        actor: toActorContext(user, 'coupons.manage'),
        json: JSON.stringify(body ?? {}),
      }),
    );
  }

  @Put('coupons/:id')
  @RequirePermissions('coupons.manage')
  @ApiOperation({ summary: 'Update an existing coupon' })
  updateCoupon(
    @CurrentUser() user: UserDto,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: Record<string, unknown>,
  ) {
    return callGrpcJson(
      this.commerceClient.updateCoupon({
        actor: toActorContext(user, 'coupons.manage'),
        id,
        json: JSON.stringify(body ?? {}),
      }),
    );
  }

  @Delete('coupons/:id')
  @RequirePermissions('coupons.manage')
  @ApiOperation({ summary: 'Soft-delete and deactivate a coupon' })
  deleteCoupon(@CurrentUser() user: UserDto, @Param('id', ParseIntPipe) id: number) {
    return callGrpc(
      this.commerceClient.deleteCoupon({ actor: toActorContext(user, 'coupons.manage'), id }),
    );
  }

  // ---- Course Bundles ----

  @Get('bundles')
  @RequirePermissions('bundles.manage')
  @ApiOperation({ summary: 'List all course bundles' })
  listBundles(
    @CurrentUser() user: UserDto,
    @Query('status') status = 'all',
    @Query('search') search = '',
  ) {
    return callGrpcJson(
      this.commerceClient.listAdminBundles({
        actor: toActorContext(user, 'bundles.manage'),
        status,
        search,
        page: 1,
        limit: 100,
      }),
    );
  }

  @Post('bundles')
  @RequirePermissions('bundles.manage')
  @ApiOperation({ summary: 'Create a multi-course bundle' })
  createBundle(@CurrentUser() user: UserDto, @Body() body: Record<string, unknown>) {
    return callGrpcJson(
      this.commerceClient.createBundle({
        actor: toActorContext(user, 'bundles.manage'),
        json: JSON.stringify(body ?? {}),
      }),
    );
  }

  @Put('bundles/:id')
  @RequirePermissions('bundles.manage')
  @ApiOperation({ summary: 'Update a bundle and its ordered courses' })
  updateBundle(
    @CurrentUser() user: UserDto,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: Record<string, unknown>,
  ) {
    return callGrpcJson(
      this.commerceClient.updateBundle({
        actor: toActorContext(user, 'bundles.manage'),
        id,
        json: JSON.stringify(body ?? {}),
      }),
    );
  }

  @Delete('bundles/:id')
  @RequirePermissions('bundles.manage')
  @ApiOperation({ summary: 'Archive and soft-delete a bundle' })
  deleteBundle(@CurrentUser() user: UserDto, @Param('id', ParseIntPipe) id: number) {
    return callGrpc(
      this.commerceClient.deleteBundle({ actor: toActorContext(user, 'bundles.manage'), id }),
    );
  }

  @Post('bundles/:id/sync')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('bundles.manage')
  @ApiOperation({ summary: 'Enroll active evergreen bundle holders into newly added published courses' })
  syncBundle(@CurrentUser() user: UserDto, @Param('id', ParseIntPipe) id: number) {
    return callGrpcJson(
      this.commerceClient.syncEvergreenBundle({ actor: toActorContext(user, 'bundles.manage'), id }),
    );
  }

  // ---- Memberships & Subscriptions ----

  @Get('membership-plans')
  @RequirePermissions('memberships.manage')
  @ApiOperation({ summary: 'List all membership plans' })
  listPlans() {
    return callGrpcJson(this.commerceClient.listAdminPlans({}));
  }

  @Post('membership-plans')
  @RequirePermissions('memberships.manage')
  @ApiOperation({ summary: 'Create a membership plan' })
  createPlan(@CurrentUser() user: UserDto, @Body() body: Record<string, unknown>) {
    return callGrpcJson(
      this.commerceClient.createPlan({
        actor: toActorContext(user, 'memberships.manage'),
        json: JSON.stringify(body ?? {}),
      }),
    );
  }

  @Put('membership-plans/:id')
  @RequirePermissions('memberships.manage')
  @ApiOperation({ summary: 'Update a membership plan' })
  updatePlan(
    @CurrentUser() user: UserDto,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: Record<string, unknown>,
  ) {
    return callGrpcJson(
      this.commerceClient.updatePlan({
        actor: toActorContext(user, 'memberships.manage'),
        id,
        json: JSON.stringify(body ?? {}),
      }),
    );
  }

  @Delete('membership-plans/:id')
  @RequirePermissions('memberships.manage')
  @ApiOperation({ summary: 'Deactivate and soft-delete a membership plan' })
  deletePlan(@CurrentUser() user: UserDto, @Param('id', ParseIntPipe) id: number) {
    return callGrpc(
      this.commerceClient.deletePlan({ actor: toActorContext(user, 'memberships.manage'), id }),
    );
  }

  @Get('subscriptions')
  @RequirePermissions('memberships.manage')
  @ApiOperation({ summary: 'List user subscriptions' })
  listSubscriptions(
    @CurrentUser() user: UserDto,
    @Query('status') status = 'all',
    @Query('search') search = '',
    @Query('page') page = '1',
    @Query('limit') limit = '50',
  ) {
    return callGrpcJson(
      this.commerceClient.listAdminSubscriptions({
        actor: toActorContext(user, 'memberships.manage'),
        status,
        search,
        page: Number(page) || 1,
        limit: Number(limit) || 50,
      }),
    );
  }

  @Put('subscriptions/:id')
  @RequirePermissions('memberships.manage')
  @ApiOperation({ summary: 'Manually activate, cancel, or expire a subscription' })
  updateSubscription(
    @CurrentUser() user: UserDto,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: Record<string, unknown>,
  ) {
    return callGrpcJson(
      this.commerceClient.adminUpdateSubscription({
        actor: toActorContext(user, 'memberships.manage'),
        id,
        json: JSON.stringify(body ?? {}),
      }),
    );
  }

  // ---- Instructor Earnings & Payouts ----

  @Get('earnings')
  @RequirePermissions('earnings.view')
  @ApiOperation({ summary: 'View instructor (or platform-wide with payouts.manage) earnings ledger & payouts' })
  getEarnings(@CurrentUser() user: UserDto, @Query('status') status = 'all') {
    return callGrpcJson(
      this.commerceClient.getEarningsDashboard({
        actor: toActorContext(user, 'payouts.manage'),
        status,
        search: '',
        page: 1,
        limit: 100,
      }),
    );
  }

  @Post('payouts')
  @RequirePermissions('earnings.view')
  @ApiOperation({ summary: 'Submit an instructor withdrawal payout request' })
  requestPayout(@CurrentUser() user: UserDto, @Body() body: Record<string, unknown>) {
    return callGrpcJson(
      this.commerceClient.requestPayout({
        actor: toActorContext(user, 'payouts.manage'),
        json: JSON.stringify(body ?? {}),
      }),
    );
  }

  @Put('payouts/:id')
  @RequirePermissions('payouts.manage')
  @ApiOperation({ summary: 'Mark a pending instructor payout as paid or rejected' })
  processPayout(
    @CurrentUser() user: UserDto,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: Record<string, unknown>,
  ) {
    return callGrpcJson(
      this.commerceClient.processPayout({
        actor: toActorContext(user, 'payouts.manage'),
        id,
        json: JSON.stringify(body ?? {}),
      }),
    );
  }
}
