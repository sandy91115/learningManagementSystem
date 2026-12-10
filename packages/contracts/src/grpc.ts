import { join } from 'node:path';

export const GRPC_PACKAGES = {
  AUTH: 'lms.auth.v1',
  COURSE: 'lms.course.v1',
  LEARNING: 'lms.learning.v1',
  COMMERCE: 'lms.commerce.v1',
  ENGAGEMENT: 'lms.engagement.v1',
} as const;

export const GRPC_SERVICES = {
  AUTH: 'AuthService',
  COURSE: 'CourseService',
  LEARNING: 'LearningService',
  COMMERCE: 'CommerceService',
  ENGAGEMENT: 'EngagementService',
} as const;

export const GRPC_CLIENT_TOKENS = {
  AUTH: Symbol('AUTH_GRPC_CLIENT'),
  COURSE: Symbol('COURSE_GRPC_CLIENT'),
  LEARNING: Symbol('LEARNING_GRPC_CLIENT'),
  COMMERCE: Symbol('COMMERCE_GRPC_CLIENT'),
  ENGAGEMENT: Symbol('ENGAGEMENT_GRPC_CLIENT'),
} as const;

export function protoPath(fileName: string): string {
  return join(__dirname, '..', 'proto', fileName);
}

export const GRPC_PROTO_PATHS = {
  AUTH: protoPath('auth.proto'),
  COURSE: protoPath('course.proto'),
  LEARNING: protoPath('learning.proto'),
  COMMERCE: protoPath('commerce.proto'),
  ENGAGEMENT: protoPath('engagement.proto'),
} as const;

export const GRPC_LOADER_OPTIONS = {
  keepCase: false,
  longs: String,
  enums: String,
  defaults: true,
  arrays: true,
  objects: true,
  oneofs: true,
};
