import type { Observable } from 'rxjs';
import type { EmptyRequest, MessageResponse } from './auth.types';
import type { ActorContext, JsonPayload } from './course.types';
import type { HealthRequest, HealthResponse } from './health.types';

export interface CommerceConfigDto {
  currency: string;
  razorpayEnabled: boolean;
  razorpayKeyId: string | null;
  manualPaymentsEnabled: boolean;
  gstEnabled: boolean;
  gstRatePercent: number;
  gstCompanyName: string;
  gstNumber: string;
  gstAddress: string;
  defaultCommissionPercent: number;
  minPayoutAmount: number;
}

export interface InvoiceLineItemDto {
  courseId: number;
  courseTitle: string;
  unitPrice: number;
  discountAmount: number;
  taxAmount: number;
  totalAmount: number;
}

export interface InvoiceDocumentDto {
  orderId: number;
  invoiceNumber: string;
  status: string;
  gateway: string;
  reference: string | null;
  currency: string;
  subtotalAmount: number;
  discountAmount: number;
  couponCode: string | null;
  taxRate: number;
  taxAmount: number;
  amount: number;
  bundleTitle: string | null;
  buyerName: string;
  buyerEmail: string;
  sellerName: string;
  sellerGstin: string;
  sellerAddress: string;
  issuedAt: string;
  paidAt: string | null;
  refundedAt: string | null;
  items: InvoiceLineItemDto[];
}

export interface BundleCertificateDto {
  certificateCode: string;
  studentName: string;
  studentEmail: string;
  bundleId: number;
  bundleTitle: string;
  bundleSlug: string;
  courseCount: number;
  courseTitles: string[];
  completedAt: string;
  verifyPath: string;
}

export interface ICommerceGrpcClient {
  health(req: HealthRequest): Observable<HealthResponse>;
  getCommerceConfig(req: EmptyRequest): Observable<JsonPayload>;
  updateCommerceConfig(req: { actor: ActorContext; json: string }): Observable<JsonPayload>;

  getCart(req: { actor: ActorContext; couponCode: string }): Observable<JsonPayload>;
  addToCart(req: { actor: ActorContext; id: number }): Observable<JsonPayload>;
  removeFromCart(req: { actor: ActorContext; id: number }): Observable<JsonPayload>;
  clearCart(req: { actor: ActorContext }): Observable<MessageResponse>;
  previewCoupon(req: { actor: ActorContext; json: string }): Observable<JsonPayload>;

  createCourseOrder(req: { actor: ActorContext; id: number; json: string }): Observable<JsonPayload>;
  checkoutCart(req: { actor: ActorContext; json: string }): Observable<JsonPayload>;
  createBundleOrder(req: { actor: ActorContext; id: number; json: string }): Observable<JsonPayload>;
  listMyOrders(req: { actor: ActorContext }): Observable<JsonPayload>;
  getOrderDetail(req: { actor: ActorContext; id: number }): Observable<JsonPayload>;
  prepareRazorpayOrder(req: { actor: ActorContext; id: number }): Observable<JsonPayload>;
  confirmRazorpayPayment(req: { actor: ActorContext; id: number; json: string }): Observable<JsonPayload>;
  processRazorpayWebhook(req: { rawBody: string; signature: string; eventId: string }): Observable<JsonPayload>;

  listAdminOrders(req: { actor: ActorContext; status: string; search: string; page: number; limit: number }): Observable<JsonPayload>;
  adminSettleOrder(req: { actor: ActorContext; id: number; json: string }): Observable<JsonPayload>;
  adminRefundOrder(req: { actor: ActorContext; id: number; json: string }): Observable<JsonPayload>;

  listAdminCoupons(req: { actor: ActorContext; status: string; search: string; page: number; limit: number }): Observable<JsonPayload>;
  createCoupon(req: { actor: ActorContext; json: string }): Observable<JsonPayload>;
  updateCoupon(req: { actor: ActorContext; id: number; json: string }): Observable<JsonPayload>;
  deleteCoupon(req: { actor: ActorContext; id: number }): Observable<MessageResponse>;

  listPublicBundles(req: { viewerUserId: number; search: string }): Observable<JsonPayload>;
  getPublicBundle(req: { viewerUserId: number; slug: string }): Observable<JsonPayload>;
  getMyBundles(req: { actor: ActorContext }): Observable<JsonPayload>;
  getBundleCertificate(req: { code: string }): Observable<JsonPayload>;
  listAdminBundles(req: { actor: ActorContext; status: string; search: string; page: number; limit: number }): Observable<JsonPayload>;
  createBundle(req: { actor: ActorContext; json: string }): Observable<JsonPayload>;
  updateBundle(req: { actor: ActorContext; id: number; json: string }): Observable<JsonPayload>;
  deleteBundle(req: { actor: ActorContext; id: number }): Observable<MessageResponse>;
  syncEvergreenBundle(req: { actor: ActorContext; id: number }): Observable<JsonPayload>;

  listPublicPlans(req: { viewerUserId: number; search: string }): Observable<JsonPayload>;
  getMySubscriptions(req: { actor: ActorContext }): Observable<JsonPayload>;
  subscribePlan(req: { actor: ActorContext; id: number }): Observable<JsonPayload>;
  cancelSubscription(req: { actor: ActorContext; id: number }): Observable<JsonPayload>;
  enrollViaMembership(req: { actor: ActorContext; id: number }): Observable<JsonPayload>;
  listAdminPlans(req: EmptyRequest): Observable<JsonPayload>;
  createPlan(req: { actor: ActorContext; json: string }): Observable<JsonPayload>;
  updatePlan(req: { actor: ActorContext; id: number; json: string }): Observable<JsonPayload>;
  deletePlan(req: { actor: ActorContext; id: number }): Observable<MessageResponse>;
  listAdminSubscriptions(req: { actor: ActorContext; status: string; search: string; page: number; limit: number }): Observable<JsonPayload>;
  adminUpdateSubscription(req: { actor: ActorContext; id: number; json: string }): Observable<JsonPayload>;

  getEarningsDashboard(req: { actor: ActorContext; status: string; search: string; page: number; limit: number }): Observable<JsonPayload>;
  requestPayout(req: { actor: ActorContext; json: string }): Observable<JsonPayload>;
  processPayout(req: { actor: ActorContext; id: number; json: string }): Observable<JsonPayload>;
  internalGetRevenueAnalytics(req: JsonPayload): Observable<JsonPayload>;
}
