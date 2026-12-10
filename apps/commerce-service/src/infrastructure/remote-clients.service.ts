import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  GRPC_CLIENT_TOKENS,
  GRPC_SERVICES,
  type CourseDetailDto,
  type CourseSummaryDto,
  type IAuthGrpcClient,
  type ICourseGrpcClient,
  type ILearningGrpcClient,
  type UserDto,
} from '@lokshala/contracts';
import { lastValueFrom, timeout } from 'rxjs';

export interface UserCourseStates {
  enrollments: Array<{
    courseId: number;
    status: string;
    completedAt: string | null;
    expiresAt: string | null;
  }>;
  activeCourseIds: number[];
  revokedCourseIds: number[];
  completedCourseIds: number[];
}

@Injectable()
export class RemoteClientsService implements OnModuleInit {
  private readonly logger = new Logger(RemoteClientsService.name);
  private authClient!: IAuthGrpcClient;
  private courseClient!: ICourseGrpcClient;
  private learningClient!: ILearningGrpcClient;

  constructor(
    @Inject(GRPC_CLIENT_TOKENS.AUTH) private readonly authGrpc: ClientGrpc,
    @Inject(GRPC_CLIENT_TOKENS.COURSE) private readonly courseGrpc: ClientGrpc,
    @Inject(GRPC_CLIENT_TOKENS.LEARNING) private readonly learningGrpc: ClientGrpc,
  ) {}

  onModuleInit(): void {
    this.authClient = this.authGrpc.getService<IAuthGrpcClient>(GRPC_SERVICES.AUTH);
    this.courseClient = this.courseGrpc.getService<ICourseGrpcClient>(GRPC_SERVICES.COURSE);
    this.learningClient = this.learningGrpc.getService<ILearningGrpcClient>(GRPC_SERVICES.LEARNING);
  }

  async getCourseDetail(courseId: number): Promise<CourseDetailDto> {
    const res = await lastValueFrom(
      this.courseClient.getInternalCourseCurriculum({ id: courseId }).pipe(timeout(6000)),
    );
    return (JSON.parse(res.json) as { course: CourseDetailDto }).course;
  }

  async getCoursesByIds(ids: number[]): Promise<Map<number, CourseSummaryDto>> {
    const unique = [...new Set(ids.filter((id) => id > 0))];
    if (unique.length === 0) return new Map();
    const res = await lastValueFrom(
      this.courseClient.getCoursesByIds({ ids: unique }).pipe(timeout(6000)),
    );
    const parsed = JSON.parse(res.json) as { items: CourseSummaryDto[] };
    return new Map(parsed.items.map((c) => [c.id, c]));
  }

  async getUsersByIds(userIds: number[]): Promise<Map<number, UserDto>> {
    const unique = [...new Set(userIds.filter((id) => id > 0))];
    if (unique.length === 0) return new Map();
    const res = await lastValueFrom(
      this.authClient.getUsersByIds({ userIds: unique }).pipe(timeout(6000)),
    );
    return new Map((res.users ?? []).map((u) => [u.id, u]));
  }

  async getUserCourseStates(userId: number, courseIds: number[] = []): Promise<UserCourseStates> {
    try {
      const res = await lastValueFrom(
        this.learningClient
          .internalGetUserCourseStates({ json: JSON.stringify({ userId, courseIds }) })
          .pipe(timeout(6000)),
      );
      return JSON.parse(res.json) as UserCourseStates;
    } catch (err) {
      this.logger.warn(
        `learning-service state lookup fallback for user #${userId}: ${err instanceof Error ? err.message : String(err)}`,
      );
      return { enrollments: [], activeCourseIds: [], revokedCourseIds: [], completedCourseIds: [] };
    }
  }

  async provisionEnrollments(input: {
    userId: number;
    courseIds: number[];
    expiresAt?: string | null;
    repurchaseAction?: string | null;
    onlyMissing?: boolean;
  }): Promise<number> {
    if (input.courseIds.length === 0) return 0;
    try {
      const res = await lastValueFrom(
        this.learningClient
          .internalProvisionEnrollments({ json: JSON.stringify(input) })
          .pipe(timeout(8000)),
      );
      return (JSON.parse(res.json) as { provisioned?: number }).provisioned ?? 0;
    } catch (err) {
      this.logger.warn(
        `Synchronous enrollment sync skipped (RabbitMQ event still published): ${err instanceof Error ? err.message : String(err)}`,
      );
      return 0;
    }
  }

  async revokeEnrollments(userId: number, courseIds: number[]): Promise<void> {
    if (courseIds.length === 0) return;
    try {
      await lastValueFrom(
        this.learningClient
          .internalRevokeEnrollments({ json: JSON.stringify({ userId, courseIds }) })
          .pipe(timeout(8000)),
      );
    } catch (err) {
      this.logger.warn(
        `Synchronous enrollment revoke skipped (RabbitMQ event still published): ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
}
