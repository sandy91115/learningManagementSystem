import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  GRPC_CLIENT_TOKENS,
  GRPC_SERVICES,
  type ActorContext,
  type CourseDetailDto,
  type CourseSummaryDto,
  type IAuthGrpcClient,
  type ICommerceGrpcClient,
  type ICourseGrpcClient,
  type ILearningGrpcClient,
  type UserDto,
} from '@lokshala/contracts';
import { lastValueFrom, timeout } from 'rxjs';

export interface LearningAnalyticsPayload {
  totalEnrollments: number;
  activeEnrollments: number;
  completedEnrollments: number;
  periodEnrollmentDates: string[];
  quizSubmitted: number;
  quizPassed: number;
  perCourse: Array<{ courseId: number; total: number; completed: number }>;
  lessonCompletions: Record<string, number>;
}

export interface PendingRemindersPayload {
  liveSessions: Array<{
    id: number;
    courseId: number;
    title: string;
    startsAt: string;
    joinUrl: string;
    userIds: number[];
  }>;
  assignments: Array<{
    id: number;
    courseId: number;
    title: string;
    dueAt: string;
    userIds: number[];
  }>;
  expiringEnrollments: Array<{
    id: number;
    userId: number;
    courseId: number;
    expiresAt: string;
  }>;
}

export interface RevenueAnalyticsPayload {
  gross: number;
  discounts: number;
  tax: number;
  net: number;
  paidCount: number;
  refunded: number;
  refundCount: number;
  activeSubscribers: number;
  pendingPayoutAmount: number;
  bundleEnrollments: number;
}

@Injectable()
export class RemoteClientsService implements OnModuleInit {
  private readonly logger = new Logger(RemoteClientsService.name);
  private authClient!: IAuthGrpcClient;
  private courseClient!: ICourseGrpcClient;
  private learningClient!: ILearningGrpcClient;
  private commerceClient!: ICommerceGrpcClient;

  constructor(
    @Inject(GRPC_CLIENT_TOKENS.AUTH) private readonly authGrpc: ClientGrpc,
    @Inject(GRPC_CLIENT_TOKENS.COURSE) private readonly courseGrpc: ClientGrpc,
    @Inject(GRPC_CLIENT_TOKENS.LEARNING) private readonly learningGrpc: ClientGrpc,
    @Inject(GRPC_CLIENT_TOKENS.COMMERCE) private readonly commerceGrpc: ClientGrpc,
  ) {}

  onModuleInit(): void {
    this.authClient = this.authGrpc.getService<IAuthGrpcClient>(GRPC_SERVICES.AUTH);
    this.courseClient = this.courseGrpc.getService<ICourseGrpcClient>(GRPC_SERVICES.COURSE);
    this.learningClient = this.learningGrpc.getService<ILearningGrpcClient>(GRPC_SERVICES.LEARNING);
    this.commerceClient = this.commerceGrpc.getService<ICommerceGrpcClient>(GRPC_SERVICES.COMMERCE);
  }

  async getUsersByIds(ids: number[]): Promise<Map<number, UserDto>> {
    const unique = [...new Set(ids.filter((id) => id > 0))];
    if (unique.length === 0) return new Map();
    try {
      const res = await lastValueFrom(this.authClient.getUsersByIds({ userIds: unique }).pipe(timeout(6000)));
      return new Map((res.users ?? []).map((u) => [u.id, u]));
    } catch (err) {
      this.logger.warn(`auth lookup skipped: ${err instanceof Error ? err.message : String(err)}`);
      return new Map();
    }
  }

  async getManagedCourseIds(actor: ActorContext): Promise<number[]> {
    try {
      const res = await lastValueFrom(this.courseClient.getManagedCourseIds({ actor }).pipe(timeout(6000)));
      return (JSON.parse(res.json) as { courseIds: number[] }).courseIds;
    } catch (err) {
      this.logger.warn(`course managed IDs lookup skipped: ${err instanceof Error ? err.message : String(err)}`);
      return [];
    }
  }

  async getCoursesByIds(ids: number[]): Promise<Map<number, CourseSummaryDto>> {
    const unique = [...new Set(ids.filter((id) => id > 0))];
    if (unique.length === 0) return new Map();
    try {
      const res = await lastValueFrom(this.courseClient.getCoursesByIds({ ids: unique }).pipe(timeout(6000)));
      const parsed = JSON.parse(res.json) as { items: CourseSummaryDto[] };
      return new Map(parsed.items.map((c) => [c.id, c]));
    } catch (err) {
      this.logger.warn(`course batch lookup skipped: ${err instanceof Error ? err.message : String(err)}`);
      return new Map();
    }
  }

  async getCourseDetail(courseId: number): Promise<CourseDetailDto | null> {
    try {
      const res = await lastValueFrom(
        this.courseClient.getInternalCourseCurriculum({ id: courseId }).pipe(timeout(6000)),
      );
      return (JSON.parse(res.json) as { course: CourseDetailDto }).course;
    } catch {
      return null;
    }
  }

  async getLearningAnalytics(input: {
    courseIds: number[];
    startIso: string;
    endIso: string;
    funnelCourseId?: number;
  }): Promise<LearningAnalyticsPayload> {
    try {
      const res = await lastValueFrom(
        this.learningClient.internalGetAnalytics({ json: JSON.stringify(input) }).pipe(timeout(8000)),
      );
      return JSON.parse(res.json) as LearningAnalyticsPayload;
    } catch (err) {
      this.logger.warn(`learning analytics fallback: ${err instanceof Error ? err.message : String(err)}`);
      return {
        totalEnrollments: 0,
        activeEnrollments: 0,
        completedEnrollments: 0,
        periodEnrollmentDates: [],
        quizSubmitted: 0,
        quizPassed: 0,
        perCourse: [],
        lessonCompletions: {},
      };
    }
  }

  async getPendingReminders(): Promise<PendingRemindersPayload> {
    const res = await lastValueFrom(this.learningClient.internalGetPendingReminders({}).pipe(timeout(8000)));
    return JSON.parse(res.json) as PendingRemindersPayload;
  }

  async getRevenueAnalytics(startIso: string, endIso: string): Promise<RevenueAnalyticsPayload | null> {
    try {
      const res = await lastValueFrom(
        this.commerceClient
          .internalGetRevenueAnalytics({ json: JSON.stringify({ startIso, endIso }) })
          .pipe(timeout(8000)),
      );
      return JSON.parse(res.json) as RevenueAnalyticsPayload;
    } catch (err) {
      this.logger.warn(`commerce analytics fallback: ${err instanceof Error ? err.message : String(err)}`);
      return null;
    }
  }
}
