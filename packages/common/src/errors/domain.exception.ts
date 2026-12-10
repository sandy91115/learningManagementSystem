import { status as GrpcStatus } from '@grpc/grpc-js';

export class DomainException extends Error {
  constructor(
    public readonly grpcCode: GrpcStatus,
    message: string,
  ) {
    super(message);
    this.name = 'DomainException';
  }

  static invalidArgument(message: string): DomainException {
    return new DomainException(GrpcStatus.INVALID_ARGUMENT, message);
  }

  static unauthenticated(message: string): DomainException {
    return new DomainException(GrpcStatus.UNAUTHENTICATED, message);
  }

  static permissionDenied(message: string): DomainException {
    return new DomainException(GrpcStatus.PERMISSION_DENIED, message);
  }

  static notFound(message: string): DomainException {
    return new DomainException(GrpcStatus.NOT_FOUND, message);
  }

  static alreadyExists(message: string): DomainException {
    return new DomainException(GrpcStatus.ALREADY_EXISTS, message);
  }

  static failedPrecondition(message: string): DomainException {
    return new DomainException(GrpcStatus.FAILED_PRECONDITION, message);
  }

  static unavailable(message: string): DomainException {
    return new DomainException(GrpcStatus.UNAVAILABLE, message);
  }
}

export function mapGrpcCodeToHttpStatus(code: number | undefined): number {
  switch (code) {
    case GrpcStatus.INVALID_ARGUMENT:
    case GrpcStatus.OUT_OF_RANGE:
      return 400;
    case GrpcStatus.UNAUTHENTICATED:
      return 401;
    case GrpcStatus.PERMISSION_DENIED:
      return 403;
    case GrpcStatus.NOT_FOUND:
      return 404;
    case GrpcStatus.ALREADY_EXISTS:
    case GrpcStatus.ABORTED:
      return 409;
    case GrpcStatus.FAILED_PRECONDITION:
      return 422;
    case GrpcStatus.RESOURCE_EXHAUSTED:
      return 429;
    case GrpcStatus.UNIMPLEMENTED:
      return 501;
    case GrpcStatus.UNAVAILABLE:
      return 503;
    case GrpcStatus.DEADLINE_EXCEEDED:
      return 504;
    default:
      return 500;
  }
}
