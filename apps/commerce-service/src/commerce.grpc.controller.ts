import { Controller } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  GRPC_SERVICES,
  type ActorContext,
  type JsonPayload,
  type MessageResponse,
} from '@lokshala/contracts';
import { normalizeActor, parseJsonPayload, toJsonPayload } from './domain/commerce.helpers';
import { BundleService } from './services/bundle.service';
import { CartService } from './services/cart.service';
import { CommerceConfigService } from './services/commerce-config.service';
import { CouponService } from './services/coupon.service';
import { EarningsService } from './services/earnings.service';
import { MembershipService } from './services/membership.service';
import { OrderService } from './services/order.service';

@Controller()
export class CommerceGrpcController {
  constructor(
    private readonly configService: CommerceConfigService,
    private readonly cart: CartService,
    private readonly coupons: CouponService,
    private readonly bundles: BundleService,
    private readonly memberships: MembershipService,
    private readonly earnings: EarningsService,
    private readonly orders: OrderService,
  ) {}

  // ---- Config ----

  @GrpcMethod(GRPC_SERVICES.COMMERCE, 'GetCommerceConfig')
  async getCommerceConfig(): Promise<JsonPayload> {
    return toJsonPayload({ config: await this.configService.getConfig() });
  }

  @GrpcMethod(GRPC_SERVICES.COMMERCE, 'UpdateCommerceConfig')
  async updateCommerceConfig(req: { actor: ActorContext; json: string }): Promise<JsonPayload> {
    normalizeActor(req.actor);
    return toJsonPayload({
      config: await this.configService.updateConfig(parseJsonPayload(req.json)),
      message: 'Commerce billing settings updated.',
    });
  }

  // ---- Cart ----

  @GrpcMethod(GRPC_SERVICES.COMMERCE, 'GetCart')
  async getCart(req: { actor: ActorContext; couponCode: string }): Promise<JsonPayload> {
    return toJsonPayload(await this.cart.getCart(normalizeActor(req.actor), req.couponCode || ''));
  }

  @GrpcMethod(GRPC_SERVICES.COMMERCE, 'AddToCart')
  async addToCart(req: { actor: ActorContext; id: number }): Promise<JsonPayload> {
    return toJsonPayload(await this.cart.addToCart(normalizeActor(req.actor), req.id));
  }

  @GrpcMethod(GRPC_SERVICES.COMMERCE, 'RemoveFromCart')
  async removeFromCart(req: { actor: ActorContext; id: number }): Promise<JsonPayload> {
    return toJsonPayload(await this.cart.removeFromCart(normalizeActor(req.actor), req.id));
  }

  @GrpcMethod(GRPC_SERVICES.COMMERCE, 'ClearCart')
  clearCart(req: { actor: ActorContext }): Promise<MessageResponse> {
    return this.cart.clearCart(normalizeActor(req.actor));
  }

  @GrpcMethod(GRPC_SERVICES.COMMERCE, 'PreviewCoupon')
  async previewCoupon(req: { actor: ActorContext; json: string }): Promise<JsonPayload> {
    return toJsonPayload(await this.cart.previewCoupon(normalizeActor(req.actor), parseJsonPayload(req.json)));
  }

  // ---- Orders, Razorpay & Webhooks ----

  @GrpcMethod(GRPC_SERVICES.COMMERCE, 'CreateCourseOrder')
  async createCourseOrder(req: { actor: ActorContext; id: number; json: string }): Promise<JsonPayload> {
    return toJsonPayload(
      await this.orders.createCourseOrder(normalizeActor(req.actor), req.id, parseJsonPayload(req.json)),
    );
  }

  @GrpcMethod(GRPC_SERVICES.COMMERCE, 'CheckoutCart')
  async checkoutCart(req: { actor: ActorContext; json: string }): Promise<JsonPayload> {
    return toJsonPayload(await this.orders.checkoutCart(normalizeActor(req.actor), parseJsonPayload(req.json)));
  }

  @GrpcMethod(GRPC_SERVICES.COMMERCE, 'CreateBundleOrder')
  async createBundleOrder(req: { actor: ActorContext; id: number; json: string }): Promise<JsonPayload> {
    return toJsonPayload(
      await this.orders.createBundleOrder(normalizeActor(req.actor), req.id, parseJsonPayload(req.json)),
    );
  }

  @GrpcMethod(GRPC_SERVICES.COMMERCE, 'ListMyOrders')
  async listMyOrders(req: { actor: ActorContext }): Promise<JsonPayload> {
    return toJsonPayload(await this.orders.listMyOrders(normalizeActor(req.actor)));
  }

  @GrpcMethod(GRPC_SERVICES.COMMERCE, 'GetOrderDetail')
  async getOrderDetail(req: { actor: ActorContext; id: number }): Promise<JsonPayload> {
    return toJsonPayload(await this.orders.getOrderDetail(normalizeActor(req.actor), req.id));
  }

  @GrpcMethod(GRPC_SERVICES.COMMERCE, 'PrepareRazorpayOrder')
  async prepareRazorpayOrder(req: { actor: ActorContext; id: number }): Promise<JsonPayload> {
    return toJsonPayload(await this.orders.prepareRazorpayOrder(normalizeActor(req.actor), req.id));
  }

  @GrpcMethod(GRPC_SERVICES.COMMERCE, 'ConfirmRazorpayPayment')
  async confirmRazorpayPayment(req: { actor: ActorContext; id: number; json: string }): Promise<JsonPayload> {
    return toJsonPayload(
      await this.orders.confirmRazorpayPayment(normalizeActor(req.actor), req.id, parseJsonPayload(req.json)),
    );
  }

  @GrpcMethod(GRPC_SERVICES.COMMERCE, 'ProcessRazorpayWebhook')
  async processRazorpayWebhook(req: { rawBody: string; signature: string; eventId: string }): Promise<JsonPayload> {
    return toJsonPayload(
      await this.orders.processRazorpayWebhook(req.rawBody || '', req.signature || '', req.eventId || ''),
    );
  }

  @GrpcMethod(GRPC_SERVICES.COMMERCE, 'ListAdminOrders')
  async listAdminOrders(req: { status: string; search: string; page: number; limit: number }): Promise<JsonPayload> {
    return toJsonPayload(await this.orders.listAdminOrders(req));
  }

  @GrpcMethod(GRPC_SERVICES.COMMERCE, 'AdminSettleOrder')
  async adminSettleOrder(req: { actor: ActorContext; id: number; json: string }): Promise<JsonPayload> {
    normalizeActor(req.actor);
    return toJsonPayload(await this.orders.adminSettleOrder(req.id, parseJsonPayload(req.json)));
  }

  @GrpcMethod(GRPC_SERVICES.COMMERCE, 'AdminRefundOrder')
  async adminRefundOrder(req: { actor: ActorContext; id: number; json: string }): Promise<JsonPayload> {
    normalizeActor(req.actor);
    return toJsonPayload(await this.orders.adminRefundOrder(req.id, parseJsonPayload(req.json)));
  }

  // ---- Coupons ----

  @GrpcMethod(GRPC_SERVICES.COMMERCE, 'ListAdminCoupons')
  async listAdminCoupons(req: { status: string; search: string; page: number; limit: number }): Promise<JsonPayload> {
    return toJsonPayload(await this.coupons.listAdmin(req));
  }

  @GrpcMethod(GRPC_SERVICES.COMMERCE, 'CreateCoupon')
  async createCoupon(req: { actor: ActorContext; json: string }): Promise<JsonPayload> {
    normalizeActor(req.actor);
    return toJsonPayload(await this.coupons.create(parseJsonPayload(req.json)));
  }

  @GrpcMethod(GRPC_SERVICES.COMMERCE, 'UpdateCoupon')
  async updateCoupon(req: { actor: ActorContext; id: number; json: string }): Promise<JsonPayload> {
    normalizeActor(req.actor);
    return toJsonPayload(await this.coupons.update(req.id, parseJsonPayload(req.json)));
  }

  @GrpcMethod(GRPC_SERVICES.COMMERCE, 'DeleteCoupon')
  deleteCoupon(req: { actor: ActorContext; id: number }): Promise<MessageResponse> {
    normalizeActor(req.actor);
    return this.coupons.remove(req.id);
  }

  // ---- Course Bundles ----

  @GrpcMethod(GRPC_SERVICES.COMMERCE, 'ListPublicBundles')
  async listPublicBundles(req: { viewerUserId: number; search: string }): Promise<JsonPayload> {
    return toJsonPayload(await this.bundles.listPublic(Number(req.viewerUserId) || 0, req.search || ''));
  }

  @GrpcMethod(GRPC_SERVICES.COMMERCE, 'GetPublicBundle')
  async getPublicBundle(req: { viewerUserId: number; slug: string }): Promise<JsonPayload> {
    return toJsonPayload(await this.bundles.getPublicBySlug(Number(req.viewerUserId) || 0, req.slug || ''));
  }

  @GrpcMethod(GRPC_SERVICES.COMMERCE, 'GetMyBundles')
  async getMyBundles(req: { actor: ActorContext }): Promise<JsonPayload> {
    return toJsonPayload(await this.bundles.getMyBundles(normalizeActor(req.actor)));
  }

  @GrpcMethod(GRPC_SERVICES.COMMERCE, 'GetBundleCertificate')
  async getBundleCertificate(req: { code: string }): Promise<JsonPayload> {
    return toJsonPayload(await this.bundles.getBundleCertificate(req.code || ''));
  }

  @GrpcMethod(GRPC_SERVICES.COMMERCE, 'ListAdminBundles')
  async listAdminBundles(req: { status: string; search: string }): Promise<JsonPayload> {
    return toJsonPayload(await this.bundles.listAdmin(req));
  }

  @GrpcMethod(GRPC_SERVICES.COMMERCE, 'CreateBundle')
  async createBundle(req: { actor: ActorContext; json: string }): Promise<JsonPayload> {
    normalizeActor(req.actor);
    return toJsonPayload(await this.bundles.create(parseJsonPayload(req.json)));
  }

  @GrpcMethod(GRPC_SERVICES.COMMERCE, 'UpdateBundle')
  async updateBundle(req: { actor: ActorContext; id: number; json: string }): Promise<JsonPayload> {
    normalizeActor(req.actor);
    return toJsonPayload(await this.bundles.update(req.id, parseJsonPayload(req.json)));
  }

  @GrpcMethod(GRPC_SERVICES.COMMERCE, 'DeleteBundle')
  deleteBundle(req: { actor: ActorContext; id: number }): Promise<MessageResponse> {
    normalizeActor(req.actor);
    return this.bundles.remove(req.id);
  }

  @GrpcMethod(GRPC_SERVICES.COMMERCE, 'SyncEvergreenBundle')
  async syncEvergreenBundle(req: { actor: ActorContext; id: number }): Promise<JsonPayload> {
    normalizeActor(req.actor);
    return toJsonPayload(await this.bundles.syncEvergreen(req.id));
  }

  // ---- Memberships & Subscriptions ----

  @GrpcMethod(GRPC_SERVICES.COMMERCE, 'ListPublicPlans')
  async listPublicPlans(req: { viewerUserId: number }): Promise<JsonPayload> {
    return toJsonPayload(await this.memberships.listPublicPlans(Number(req.viewerUserId) || 0));
  }

  @GrpcMethod(GRPC_SERVICES.COMMERCE, 'GetMySubscriptions')
  async getMySubscriptions(req: { actor: ActorContext }): Promise<JsonPayload> {
    return toJsonPayload(await this.memberships.getMySubscriptions(normalizeActor(req.actor)));
  }

  @GrpcMethod(GRPC_SERVICES.COMMERCE, 'SubscribePlan')
  async subscribePlan(req: { actor: ActorContext; id: number }): Promise<JsonPayload> {
    return toJsonPayload(await this.memberships.subscribe(normalizeActor(req.actor), req.id));
  }

  @GrpcMethod(GRPC_SERVICES.COMMERCE, 'CancelSubscription')
  async cancelSubscription(req: { actor: ActorContext; id: number }): Promise<JsonPayload> {
    return toJsonPayload(await this.memberships.cancel(normalizeActor(req.actor), req.id));
  }

  @GrpcMethod(GRPC_SERVICES.COMMERCE, 'EnrollViaMembership')
  async enrollViaMembership(req: { actor: ActorContext; id: number }): Promise<JsonPayload> {
    return toJsonPayload(await this.memberships.enrollCourseViaMembership(normalizeActor(req.actor), req.id));
  }

  @GrpcMethod(GRPC_SERVICES.COMMERCE, 'ListAdminPlans')
  async listAdminPlans(): Promise<JsonPayload> {
    return toJsonPayload(await this.memberships.listAdminPlans());
  }

  @GrpcMethod(GRPC_SERVICES.COMMERCE, 'CreatePlan')
  async createPlan(req: { actor: ActorContext; json: string }): Promise<JsonPayload> {
    normalizeActor(req.actor);
    return toJsonPayload(await this.memberships.createPlan(parseJsonPayload(req.json)));
  }

  @GrpcMethod(GRPC_SERVICES.COMMERCE, 'UpdatePlan')
  async updatePlan(req: { actor: ActorContext; id: number; json: string }): Promise<JsonPayload> {
    normalizeActor(req.actor);
    return toJsonPayload(await this.memberships.updatePlan(req.id, parseJsonPayload(req.json)));
  }

  @GrpcMethod(GRPC_SERVICES.COMMERCE, 'DeletePlan')
  deletePlan(req: { actor: ActorContext; id: number }): Promise<MessageResponse> {
    normalizeActor(req.actor);
    return this.memberships.deletePlan(req.id);
  }

  @GrpcMethod(GRPC_SERVICES.COMMERCE, 'ListAdminSubscriptions')
  async listAdminSubscriptions(req: { status: string; search: string; page: number; limit: number }): Promise<JsonPayload> {
    return toJsonPayload(await this.memberships.listAdminSubscriptions(req));
  }

  @GrpcMethod(GRPC_SERVICES.COMMERCE, 'AdminUpdateSubscription')
  async adminUpdateSubscription(req: { actor: ActorContext; id: number; json: string }): Promise<JsonPayload> {
    normalizeActor(req.actor);
    return toJsonPayload(await this.memberships.adminUpdateSubscription(req.id, parseJsonPayload(req.json)));
  }

  // ---- Instructor Earnings & Payouts ----

  @GrpcMethod(GRPC_SERVICES.COMMERCE, 'GetEarningsDashboard')
  async getEarningsDashboard(req: { actor: ActorContext; status: string }): Promise<JsonPayload> {
    return toJsonPayload(await this.earnings.getDashboard(normalizeActor(req.actor), req));
  }

  @GrpcMethod(GRPC_SERVICES.COMMERCE, 'RequestPayout')
  async requestPayout(req: { actor: ActorContext; json: string }): Promise<JsonPayload> {
    return toJsonPayload(await this.earnings.requestPayout(normalizeActor(req.actor), parseJsonPayload(req.json)));
  }

  @GrpcMethod(GRPC_SERVICES.COMMERCE, 'ProcessPayout')
  async processPayout(req: { actor: ActorContext; id: number; json: string }): Promise<JsonPayload> {
    return toJsonPayload(
      await this.earnings.processPayout(normalizeActor(req.actor), req.id, parseJsonPayload(req.json)),
    );
  }

  @GrpcMethod(GRPC_SERVICES.COMMERCE, 'InternalGetRevenueAnalytics')
  async internalGetRevenueAnalytics(req: JsonPayload): Promise<JsonPayload> {
    return toJsonPayload(await this.orders.getInternalRevenueAnalytics(parseJsonPayload(req.json)));
  }
}
