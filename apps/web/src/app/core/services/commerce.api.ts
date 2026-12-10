import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open(): void };
  }
}

@Injectable({ providedIn: 'root' })
export class CommerceApi {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiBaseUrl;

  readonly cartCount = signal(0);

  formatInr(paise: number | null | undefined, freeLabel = 'Free'): string {
    const val = Number(paise ?? 0);
    if (val <= 0) return freeLabel;
    const rupees = val / 100;
    return `₹${rupees.toLocaleString('en-IN', {
      minimumFractionDigits: val % 100 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    })}`;
  }

  bundleCertificatePdfUrl(code: string): string {
    return `${this.base}/bundle-certificates/${encodeURIComponent(code)}/pdf`;
  }

  getPublicConfig() {
    return firstValueFrom(this.http.get<{ config: any }>(`${this.base}/commerce/config`));
  }

  // ---- Cart ----

  async getCart(coupon = '') {
    let params = new HttpParams();
    if (coupon.trim()) params = params.set('coupon', coupon.trim());
    const res = await firstValueFrom(this.http.get<any>(`${this.base}/cart`, { params }));
    this.cartCount.set(Number(res.count ?? 0));
    return res;
  }

  async addToCart(courseId: number) {
    const res = await firstValueFrom(this.http.post<{ count: number; message: string }>(`${this.base}/cart/${courseId}`, {}));
    this.cartCount.set(Number(res.count ?? 0));
    return res;
  }

  async removeFromCart(courseId: number) {
    const res = await firstValueFrom(this.http.delete<{ count: number; message: string }>(`${this.base}/cart/${courseId}`));
    this.cartCount.set(Number(res.count ?? 0));
    return res;
  }

  async clearCart() {
    const res = await firstValueFrom(this.http.delete<{ message: string }>(`${this.base}/cart`));
    this.cartCount.set(0);
    return res;
  }

  previewCoupon(payload: { code: string; courseId?: number; bundleId?: number }) {
    return firstValueFrom(this.http.post<any>(`${this.base}/coupons/preview`, payload));
  }

  // ---- Checkout & Orders ----

  async checkoutCart(couponCode = '') {
    const res = await firstValueFrom(this.http.post<any>(`${this.base}/checkout/cart`, { couponCode }));
    this.cartCount.set(0);
    return res;
  }

  checkoutCourse(courseId: number, payload: { couponCode?: string; repurchaseAction?: string } = {}) {
    return firstValueFrom(this.http.post<any>(`${this.base}/checkout/courses/${courseId}`, payload));
  }

  checkoutBundle(bundleId: number, couponCode = '') {
    return firstValueFrom(this.http.post<any>(`${this.base}/checkout/bundles/${bundleId}`, { couponCode }));
  }

  listMyOrders() {
    return firstValueFrom(this.http.get<{ items: any[]; paymentOptions: any }>(`${this.base}/my-orders`));
  }

  getOrderDetail(orderId: number) {
    return firstValueFrom(this.http.get<any>(`${this.base}/orders/${orderId}`));
  }

  downloadInvoicePdf(orderId: number) {
    return firstValueFrom(this.http.get(`${this.base}/orders/${orderId}/invoice.pdf`, { responseType: 'blob' }));
  }

  prepareRazorpay(orderId: number) {
    return firstValueFrom(this.http.post<any>(`${this.base}/orders/${orderId}/razorpay/prepare`, {}));
  }

  confirmRazorpay(orderId: number, paymentId: string, signature: string) {
    return firstValueFrom(
      this.http.post<any>(`${this.base}/orders/${orderId}/razorpay/confirm`, { paymentId, signature }),
    );
  }

  loadRazorpayScript(): Promise<void> {
    if (window.Razorpay) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('Unable to load Razorpay Checkout SDK.'));
      document.head.appendChild(script);
    });
  }

  // ---- Bundles ----

  listPublicBundles(search = '') {
    let params = new HttpParams();
    if (search.trim()) params = params.set('search', search.trim());
    return firstValueFrom(this.http.get<{ items: any[] }>(`${this.base}/bundles`, { params }));
  }

  getPublicBundle(slug: string) {
    return firstValueFrom(this.http.get<{ bundle: any }>(`${this.base}/bundles/${encodeURIComponent(slug)}`));
  }

  getMyBundles() {
    return firstValueFrom(this.http.get<{ items: any[] }>(`${this.base}/my-bundles`));
  }

  getBundleCertificate(code: string) {
    return firstValueFrom(this.http.get<{ certificate: any }>(`${this.base}/bundle-certificates/${encodeURIComponent(code)}`));
  }

  // ---- Memberships ----

  listPublicPlans() {
    return firstValueFrom(this.http.get<{ items: any[] }>(`${this.base}/memberships`));
  }

  getMySubscriptions() {
    return firstValueFrom(this.http.get<{ items: any[] }>(`${this.base}/my-subscriptions`));
  }

  subscribePlan(planId: number) {
    return firstValueFrom(this.http.post<any>(`${this.base}/memberships/${planId}/subscribe`, {}));
  }

  cancelSubscription(subId: number) {
    return firstValueFrom(this.http.post<any>(`${this.base}/subscriptions/${subId}/cancel`, {}));
  }

  enrollViaMembership(courseId: number) {
    return firstValueFrom(this.http.post<any>(`${this.base}/memberships/courses/${courseId}/enroll`, {}));
  }

  // ---- Admin ----

  updateBillingConfig(payload: Record<string, unknown>) {
    return firstValueFrom(this.http.put<any>(`${this.base}/admin/commerce/config`, payload));
  }

  updateCommissionConfig(payload: Record<string, unknown>) {
    return firstValueFrom(this.http.put<any>(`${this.base}/admin/earnings/config`, payload));
  }

  listAdminOrders(query: { status?: string; search?: string }) {
    let params = new HttpParams();
    if (query.status) params = params.set('status', query.status);
    if (query.search) params = params.set('search', query.search);
    return firstValueFrom(this.http.get<any>(`${this.base}/admin/orders`, { params }));
  }

  exportOrdersCsv(query: { status?: string; search?: string }) {
    let params = new HttpParams();
    if (query.status) params = params.set('status', query.status);
    if (query.search) params = params.set('search', query.search);
    return firstValueFrom(this.http.get(`${this.base}/admin/orders/export`, { params, responseType: 'blob' }));
  }

  settleOrder(id: number, status: 'paid' | 'cancelled', reference = '') {
    return firstValueFrom(this.http.put<{ message: string }>(`${this.base}/admin/orders/${id}/settle`, { status, reference }));
  }

  refundOrder(id: number, reference = '') {
    return firstValueFrom(this.http.post<{ message: string }>(`${this.base}/admin/orders/${id}/refund`, { reference }));
  }

  listAdminCoupons(query: { status?: string; search?: string } = {}) {
    let params = new HttpParams();
    if (query.status) params = params.set('status', query.status);
    if (query.search) params = params.set('search', query.search);
    return firstValueFrom(this.http.get<any>(`${this.base}/admin/coupons`, { params }));
  }

  createCoupon(payload: Record<string, unknown>) {
    return firstValueFrom(this.http.post<any>(`${this.base}/admin/coupons`, payload));
  }

  updateCoupon(id: number, payload: Record<string, unknown>) {
    return firstValueFrom(this.http.put<any>(`${this.base}/admin/coupons/${id}`, payload));
  }

  deleteCoupon(id: number) {
    return firstValueFrom(this.http.delete<{ message: string }>(`${this.base}/admin/coupons/${id}`));
  }

  listAdminBundles(query: { status?: string; search?: string } = {}) {
    let params = new HttpParams();
    if (query.status) params = params.set('status', query.status);
    if (query.search) params = params.set('search', query.search);
    return firstValueFrom(this.http.get<{ items: any[] }>(`${this.base}/admin/bundles`, { params }));
  }

  createBundle(payload: Record<string, unknown>) {
    return firstValueFrom(this.http.post<any>(`${this.base}/admin/bundles`, payload));
  }

  updateBundle(id: number, payload: Record<string, unknown>) {
    return firstValueFrom(this.http.put<any>(`${this.base}/admin/bundles/${id}`, payload));
  }

  deleteBundle(id: number) {
    return firstValueFrom(this.http.delete<{ message: string }>(`${this.base}/admin/bundles/${id}`));
  }

  syncBundle(id: number) {
    return firstValueFrom(this.http.post<{ added: number; message: string }>(`${this.base}/admin/bundles/${id}/sync`, {}));
  }

  listAdminPlans() {
    return firstValueFrom(this.http.get<{ items: any[] }>(`${this.base}/admin/membership-plans`));
  }

  createPlan(payload: Record<string, unknown>) {
    return firstValueFrom(this.http.post<any>(`${this.base}/admin/membership-plans`, payload));
  }

  updatePlan(id: number, payload: Record<string, unknown>) {
    return firstValueFrom(this.http.put<any>(`${this.base}/admin/membership-plans/${id}`, payload));
  }

  deletePlan(id: number) {
    return firstValueFrom(this.http.delete<{ message: string }>(`${this.base}/admin/membership-plans/${id}`));
  }

  listAdminSubscriptions(query: { status?: string; search?: string } = {}) {
    let params = new HttpParams();
    if (query.status) params = params.set('status', query.status);
    if (query.search) params = params.set('search', query.search);
    return firstValueFrom(this.http.get<any>(`${this.base}/admin/subscriptions`, { params }));
  }

  adminUpdateSubscription(id: number, status: string) {
    return firstValueFrom(this.http.put<any>(`${this.base}/admin/subscriptions/${id}`, { status }));
  }

  getEarnings(status = 'all') {
    const params = new HttpParams().set('status', status);
    return firstValueFrom(this.http.get<any>(`${this.base}/admin/earnings`, { params }));
  }

  requestPayout(payload: { amount: number; method: string; accountDetails: string }) {
    return firstValueFrom(this.http.post<any>(`${this.base}/admin/payouts`, payload));
  }

  processPayout(id: number, payload: { status: 'paid' | 'rejected'; reference?: string; adminNotes?: string }) {
    return firstValueFrom(this.http.put<any>(`${this.base}/admin/payouts/${id}`, payload));
  }

  saveBlob(blob: Blob, filename: string): void {
    const href = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = href;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  }
}
