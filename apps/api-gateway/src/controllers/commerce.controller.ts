import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Inject,
  OnModuleInit,
  Param,
  ParseIntPipe,
  Post,
  Query,
  type RawBodyRequest,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { ClientGrpc } from '@nestjs/microservices';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  GRPC_CLIENT_TOKENS,
  GRPC_SERVICES,
  type BundleCertificateDto,
  type ICommerceGrpcClient,
  type InvoiceDocumentDto,
  type UserDto,
} from '@lokshala/contracts';
import type { Request, Response } from 'express';
import { CurrentUser, RateLimit } from '../common/decorators';
import { callGrpc, callGrpcJson, toActorContext } from '../common/grpc-call.helper';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { buildBundleCertificatePdf, buildInvoicePdf } from '../common/invoice-pdf.helper';
import { extractBearerToken } from '../common/request-context';

@ApiTags('Commerce — Cart, Checkout, Orders, Bundles, Memberships & Razorpay')
@Controller('v1')
export class CommerceController implements OnModuleInit {
  private commerceClient!: ICommerceGrpcClient;

  constructor(
    @Inject(GRPC_CLIENT_TOKENS.COMMERCE) private readonly grpcClient: ClientGrpc,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
  ) {}

  onModuleInit(): void {
    this.commerceClient = this.grpcClient.getService<ICommerceGrpcClient>(GRPC_SERVICES.COMMERCE);
  }

  private optionalViewerId(req: Request): number {
    const token = extractBearerToken(req);
    if (!token) return 0;
    try {
      const secret = this.config.get<string>('JWT_ACCESS_SECRET', '');
      const decoded = this.jwtService.verify<{ sub?: string | number }>(token, { secret });
      return Number(decoded?.sub) || 0;
    } catch {
      return 0;
    }
  }

  // ---- Public Storefront: Config, Bundles, Bundle Certs & Membership Plans ----

  @Get('commerce/config')
  @ApiOperation({ summary: 'Public commerce readiness & GST display configuration' })
  getConfig() {
    return callGrpcJson(this.commerceClient.getCommerceConfig({}));
  }

  @Get('bundles')
  @ApiOperation({ summary: 'List published course bundles' })
  listBundles(@Req() req: Request, @Query('search') search = '') {
    return callGrpcJson(
      this.commerceClient.listPublicBundles({ viewerUserId: this.optionalViewerId(req), search }),
    );
  }

  @Get('bundles/:slug')
  @ApiOperation({ summary: 'View a published course bundle and included courses' })
  getBundle(@Req() req: Request, @Param('slug') slug: string) {
    return callGrpcJson(
      this.commerceClient.getPublicBundle({ viewerUserId: this.optionalViewerId(req), slug }),
    );
  }

  @Get('bundle-certificates/:code')
  @ApiOperation({ summary: 'Public bundle completion certificate verification JSON' })
  getBundleCertificate(@Param('code') code: string) {
    return callGrpcJson(this.commerceClient.getBundleCertificate({ code }));
  }

  @Get('bundle-certificates/:code/pdf')
  @ApiOperation({ summary: 'Download A4-landscape PDF bundle certificate' })
  async downloadBundleCertificatePdf(@Param('code') code: string, @Res() res: Response) {
    const { certificate } = await callGrpcJson<{ certificate: BundleCertificateDto }>(
      this.commerceClient.getBundleCertificate({ code }),
    );
    const frontendUrl = this.config.get<string>('FRONTEND_URL', 'http://localhost:4200').replace(/\/$/, '');
    const pdf = buildBundleCertificatePdf(certificate, `${frontendUrl}${certificate.verifyPath}`);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="lokshala-bundle-certificate-${certificate.certificateCode.slice(0, 8)}.pdf"`,
    );
    res.send(pdf);
  }

  @Get('memberships')
  @ApiOperation({ summary: 'List active membership plans' })
  listPlans(@Req() req: Request) {
    return callGrpcJson(
      this.commerceClient.listPublicPlans({ viewerUserId: this.optionalViewerId(req), search: '' }),
    );
  }

  // ---- Razorpay Webhook (raw body HMAC-SHA256 verified inside commerce-service) ----

  @Post('webhooks/razorpay')
  @HttpCode(HttpStatus.OK)
  @RateLimit('webhook:razorpay', 180, 60)
  @ApiOperation({ summary: 'Inbound Razorpay webhook handler (signature-verified & idempotent)' })
  handleRazorpayWebhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers('x-razorpay-signature') signature = '',
    @Headers('x-razorpay-event-id') eventId = '',
  ) {
    const rawBody = req.rawBody ? req.rawBody.toString('utf8') : '';
    if (!rawBody) {
      throw new BadRequestException('Raw webhook body is required.');
    }
    return callGrpcJson(
      this.commerceClient.processRazorpayWebhook({
        rawBody,
        signature: String(signature || ''),
        eventId: String(eventId || ''),
      }),
    );
  }

  // ---- Authenticated Cart ----

  @Get('cart')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Get authenticated learner cart with live GST & coupon totals' })
  getCart(@CurrentUser() user: UserDto, @Query('coupon') coupon = '') {
    return callGrpcJson(
      this.commerceClient.getCart({ actor: toActorContext(user, 'orders.manage'), couponCode: coupon }),
    );
  }

  @Post('cart/:courseId')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Add a published course to the cart' })
  addToCart(@CurrentUser() user: UserDto, @Param('courseId', ParseIntPipe) courseId: number) {
    return callGrpcJson(
      this.commerceClient.addToCart({ actor: toActorContext(user, 'orders.manage'), id: courseId }),
    );
  }

  @Delete('cart/:courseId')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Remove a course from the cart' })
  removeFromCart(@CurrentUser() user: UserDto, @Param('courseId', ParseIntPipe) courseId: number) {
    return callGrpcJson(
      this.commerceClient.removeFromCart({ actor: toActorContext(user, 'orders.manage'), id: courseId }),
    );
  }

  @Delete('cart')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Clear all courses from the cart' })
  clearCart(@CurrentUser() user: UserDto) {
    return callGrpc(this.commerceClient.clearCart({ actor: toActorContext(user, 'orders.manage') }));
  }

  @Post('coupons/preview')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Validate a coupon code and preview discounted GST totals' })
  previewCoupon(@CurrentUser() user: UserDto, @Body() body: Record<string, unknown>) {
    return callGrpcJson(
      this.commerceClient.previewCoupon({
        actor: toActorContext(user, 'orders.manage'),
        json: JSON.stringify(body ?? {}),
      }),
    );
  }

  // ---- Authenticated Checkout, Orders, Invoices & Razorpay ----

  @Post('checkout/cart')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @RateLimit('checkout:cart', 30, 60)
  @ApiOperation({ summary: 'Checkout current cart with optional coupon & GST calculation' })
  checkoutCart(@CurrentUser() user: UserDto, @Body() body: Record<string, unknown>) {
    return callGrpcJson(
      this.commerceClient.checkoutCart({
        actor: toActorContext(user, 'orders.manage'),
        json: JSON.stringify(body ?? {}),
      }),
    );
  }

  @Post('checkout/courses/:courseId')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @RateLimit('checkout:course', 30, 60)
  @ApiOperation({ summary: 'Buy a single paid course (or enroll free / via active membership)' })
  checkoutCourse(
    @CurrentUser() user: UserDto,
    @Param('courseId', ParseIntPipe) courseId: number,
    @Body() body: Record<string, unknown>,
  ) {
    return callGrpcJson(
      this.commerceClient.createCourseOrder({
        actor: toActorContext(user, 'orders.manage'),
        id: courseId,
        json: JSON.stringify(body ?? {}),
      }),
    );
  }

  @Post('checkout/bundles/:bundleId')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @RateLimit('checkout:bundle', 30, 60)
  @ApiOperation({ summary: 'Purchase or claim a published course bundle' })
  checkoutBundle(
    @CurrentUser() user: UserDto,
    @Param('bundleId', ParseIntPipe) bundleId: number,
    @Body() body: Record<string, unknown>,
  ) {
    return callGrpcJson(
      this.commerceClient.createBundleOrder({
        actor: toActorContext(user, 'orders.manage'),
        id: bundleId,
        json: JSON.stringify(body ?? {}),
      }),
    );
  }

  @Get('my-bundles')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'List authenticated learner enrolled bundles & certificate progress' })
  getMyBundles(@CurrentUser() user: UserDto) {
    return callGrpcJson(this.commerceClient.getMyBundles({ actor: toActorContext(user, 'bundles.manage') }));
  }

  @Get('my-orders')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'List authenticated learner orders' })
  listMyOrders(@CurrentUser() user: UserDto) {
    return callGrpcJson(this.commerceClient.listMyOrders({ actor: toActorContext(user, 'orders.manage') }));
  }

  @Get('orders/:id')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Get order detail and invoice breakdown (owner or orders.manage)' })
  getOrderDetail(@CurrentUser() user: UserDto, @Param('id', ParseIntPipe) id: number) {
    return callGrpcJson(
      this.commerceClient.getOrderDetail({ actor: toActorContext(user, 'orders.manage'), id }),
    );
  }

  @Get('orders/:id/invoice.pdf')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Download A4-portrait GST Tax Invoice PDF' })
  async downloadInvoicePdf(
    @CurrentUser() user: UserDto,
    @Param('id', ParseIntPipe) id: number,
    @Res() res: Response,
  ) {
    const { invoice } = await callGrpcJson<{ invoice: InvoiceDocumentDto }>(
      this.commerceClient.getOrderDetail({ actor: toActorContext(user, 'orders.manage'), id }),
    );
    const pdf = buildInvoicePdf(invoice);
    const safeName = invoice.invoiceNumber.replace(/[^A-Za-z0-9_-]/g, '');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${safeName || 'invoice'}.pdf"`);
    res.send(pdf);
  }

  @Post('orders/:id/razorpay/prepare')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @RateLimit('razorpay:prepare', 20, 60)
  @ApiOperation({ summary: 'Initialize a Razorpay gateway order for a pending order' })
  prepareRazorpay(@CurrentUser() user: UserDto, @Param('id', ParseIntPipe) id: number) {
    return callGrpcJson(
      this.commerceClient.prepareRazorpayOrder({ actor: toActorContext(user, 'orders.manage'), id }),
    );
  }

  @Post('orders/:id/razorpay/confirm')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @RateLimit('razorpay:confirm', 20, 60)
  @ApiOperation({ summary: 'Verify Razorpay payment signature & server capture status' })
  confirmRazorpay(
    @CurrentUser() user: UserDto,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: Record<string, unknown>,
  ) {
    return callGrpcJson(
      this.commerceClient.confirmRazorpayPayment({
        actor: toActorContext(user, 'orders.manage'),
        id,
        json: JSON.stringify(body ?? {}),
      }),
    );
  }

  // ---- Authenticated Memberships ----

  @Get('my-subscriptions')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'List authenticated learner membership subscriptions' })
  getMySubscriptions(@CurrentUser() user: UserDto) {
    return callGrpcJson(
      this.commerceClient.getMySubscriptions({ actor: toActorContext(user, 'memberships.manage') }),
    );
  }

  @Post('memberships/:planId/subscribe')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @RateLimit('membership:subscribe', 20, 60)
  @ApiOperation({ summary: 'Subscribe to a membership plan (free, trial, Razorpay, or manual)' })
  subscribePlan(@CurrentUser() user: UserDto, @Param('planId', ParseIntPipe) planId: number) {
    return callGrpcJson(
      this.commerceClient.subscribePlan({ actor: toActorContext(user, 'memberships.manage'), id: planId }),
    );
  }

  @Post('subscriptions/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Cancel an active membership subscription' })
  cancelSubscription(@CurrentUser() user: UserDto, @Param('id', ParseIntPipe) id: number) {
    return callGrpcJson(
      this.commerceClient.cancelSubscription({ actor: toActorContext(user, 'memberships.manage'), id }),
    );
  }

  @Post('memberships/courses/:courseId/enroll')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Enroll in a paid course covered by an active membership plan' })
  enrollViaMembership(@CurrentUser() user: UserDto, @Param('courseId', ParseIntPipe) courseId: number) {
    return callGrpcJson(
      this.commerceClient.enrollViaMembership({ actor: toActorContext(user, 'memberships.manage'), id: courseId }),
    );
  }
}
