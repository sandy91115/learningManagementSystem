import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  GRPC_CLIENT_TOKENS,
  GRPC_SERVICES,
  type ActorContext,
  type CourseDetailDto,
  type CourseSummaryDto,
  type IAuthGrpcClient,
  type ICourseGrpcClient,
  type UserDto,
} from '@lokshala/contracts';
import { lastValueFrom, timeout } from 'rxjs';
import { canManageCourse } from '../domain/learning.helpers';
import { DomainException } from '@lokshala/common';

@Injectable()
export class RemoteClientsService implements OnModuleInit {
  private authClient!: IAuthGrpcClient;
  private courseClient!: ICourseGrpcClient;

  constructor(
    @Inject(GRPC_CLIENT_TOKENS.AUTH) private readonly authGrpc: ClientGrpc,
    @Inject(GRPC_CLIENT_TOKENS.COURSE) private readonly courseGrpc: ClientGrpc,
  ) {}

  onModuleInit(): void {
    this.authClient = this.authGrpc.getService<IAuthGrpcClient>(GRPC_SERVICES.AUTH);
    this.courseClient = this.courseGrpc.getService<ICourseGrpcClient>(GRPC_SERVICES.COURSE);
  }

  async getCourseCurriculum(courseId: number): Promise<CourseDetailDto> {
    const res = await lastValueFrom(
      this.courseClient.getInternalCourseCurriculum({ id: courseId }).pipe(timeout(6000)),
    );
    return (JSON.parse(res.json) as { course: CourseDetailDto }).course;
  }

  async getCourseBySlug(slug: string): Promise<CourseDetailDto> {
    const res = await lastValueFrom(
      this.courseClient.getInternalCourseBySlug({ slug }).pipe(timeout(6000)),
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

  async getManagedCourseIds(actor: ActorContext): Promise<number[]> {
    const res = await lastValueFrom(
      this.courseClient.getManagedCourseIds({ actor }).pipe(timeout(6000)),
    );
    return (JSON.parse(res.json) as { courseIds: number[] }).courseIds;
  }

  async assertCanManageCourse(actor: ActorContext, courseId: number): Promise<CourseDetailDto> {
    const course = await this.getCourseCurriculum(courseId);
    if (!canManageCourse(actor, course)) {
      throw DomainException.permissionDenied('You do not have permission to manage this course.');
    }
    return course;
  }

  async getUsersByIds(userIds: number[]): Promise<Map<number, UserDto>> {
    const unique = [...new Set(userIds.filter((id) => id > 0))];
    if (unique.length === 0) return new Map();
    const res = await lastValueFrom(
      this.authClient.getUsersByIds({ userIds: unique }).pipe(timeout(6000)),
    );
    return new Map((res.users ?? []).map((u) => [u.id, u]));
  }

  async findUserByEmail(email: string): Promise<UserDto | null> {
    const res = await lastValueFrom(
      this.authClient.getUserByEmail({ email }).pipe(timeout(6000)),
    );
    return res.found && res.user ? res.user : null;
  }
}
