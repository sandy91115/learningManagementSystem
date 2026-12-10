export const LMS_EVENTS_EXCHANGE = 'lms.events';
export const LMS_EVENTS_DLX = 'lms.events.dlx';

export const EVENT_ROUTING_KEYS = {
  USER_REGISTERED: 'auth.user.registered',
  USER_OAUTH_LINKED: 'auth.user.oauth_linked',
  PASSWORD_RESET_REQUESTED: 'auth.password.reset_requested',
  EMAIL_VERIFICATION_REQUESTED: 'auth.email.verification_requested',
  EMAIL_VERIFIED: 'auth.email.verified',
  SESSION_REVOKED: 'auth.session.revoked',
  ROLE_UPDATED: 'auth.role.updated',
  COURSE_PUBLISHED: 'course.published',
  ENROLLMENT_CREATED: 'learning.enrollment.created',
  COURSE_COMPLETED: 'learning.course.completed',
  SUBMISSION_GRADED: 'learning.submission.graded',
  LIVE_SESSION_SCHEDULED: 'learning.live_session.scheduled',
  ORDER_PAID: 'commerce.order.paid',
  ORDER_REFUNDED: 'commerce.order.refunded',
  SUBSCRIPTION_UPDATED: 'commerce.subscription.updated',
  PAYOUT_PROCESSED: 'commerce.payout.processed',
} as const;

export type EventRoutingKey = (typeof EVENT_ROUTING_KEYS)[keyof typeof EVENT_ROUTING_KEYS];

export interface LmsEventMap {
  [EVENT_ROUTING_KEYS.USER_REGISTERED]: {
    userId: number;
    name: string;
    email: string;
    role: string;
    provider: 'local' | 'google' | 'meta';
  };
  [EVENT_ROUTING_KEYS.USER_OAUTH_LINKED]: {
    userId: number;
    provider: 'google' | 'meta';
    providerAccountId: string;
  };
  [EVENT_ROUTING_KEYS.PASSWORD_RESET_REQUESTED]: {
    userId: number;
    email: string;
    name: string;
    resetToken: string;
    expiresAt: string;
  };
  [EVENT_ROUTING_KEYS.EMAIL_VERIFICATION_REQUESTED]: {
    userId: number;
    email: string;
    name: string;
    verificationToken: string;
    expiresAt: string;
  };
  [EVENT_ROUTING_KEYS.EMAIL_VERIFIED]: {
    userId: number;
    email: string;
  };
  [EVENT_ROUTING_KEYS.SESSION_REVOKED]: {
    userId: number;
    sessionIds: string[];
    reason: 'logout' | 'user_revoke' | 'revoke_others' | 'admin_revoke' | 'limit_exceeded';
  };
  [EVENT_ROUTING_KEYS.ROLE_UPDATED]: {
    roleId: number;
    slug: string;
    action: 'created' | 'updated' | 'deleted';
  };
  [EVENT_ROUTING_KEYS.COURSE_PUBLISHED]: {
    courseId: number;
    slug: string;
    instructorId: number;
    title: string;
  };
  [EVENT_ROUTING_KEYS.ENROLLMENT_CREATED]: {
    enrollmentId: number;
    userId: number;
    courseId: number;
  };
  [EVENT_ROUTING_KEYS.COURSE_COMPLETED]: {
    enrollmentId: number;
    userId: number;
    courseId: number;
    certificateCode: string | null;
  };
  [EVENT_ROUTING_KEYS.SUBMISSION_GRADED]: {
    submissionId: number;
    assignmentId: number;
    userId: number;
    courseId: number;
    grade: number;
  };
  [EVENT_ROUTING_KEYS.LIVE_SESSION_SCHEDULED]: {
    sessionId: number;
    courseId: number;
    title: string;
    startsAt: string;
  };
  [EVENT_ROUTING_KEYS.ORDER_PAID]: {
    orderId: number;
    userId: number;
    courseIds: number[];
    bundleId: number | null;
    amount: number;
    currency: string;
  };
  [EVENT_ROUTING_KEYS.ORDER_REFUNDED]: {
    orderId: number;
    userId: number;
    courseIds: number[];
    amount: number;
  };
  [EVENT_ROUTING_KEYS.SUBSCRIPTION_UPDATED]: {
    subscriptionId: number;
    userId: number;
    planId: number;
    status: string;
  };
  [EVENT_ROUTING_KEYS.PAYOUT_PROCESSED]: {
    payoutId: number;
    instructorId: number;
    amount: number;
    status: string;
  };
}

export interface DomainEventEnvelope<K extends EventRoutingKey = EventRoutingKey> {
  id: string;
  event: K;
  producer: string;
  occurredAt: string;
  correlationId?: string;
  payload: LmsEventMap[K];
}
