import { Catch, Logger, type RpcExceptionFilter } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { status as GrpcStatus } from '@grpc/grpc-js';
import { DomainException } from '@lokshala/common';
import { throwError, type Observable } from 'rxjs';

@Catch()
export class DomainRpcExceptionFilter implements RpcExceptionFilter<unknown> {
  private readonly logger = new Logger(DomainRpcExceptionFilter.name);

  catch(exception: unknown): Observable<never> {
    if (exception instanceof RpcException) {
      return throwError(() => exception.getError());
    }
    if (exception instanceof DomainException) {
      return throwError(() => ({ code: exception.grpcCode, message: exception.message }));
    }

    const prismaCode = (exception as { code?: string })?.code;
    if (prismaCode === 'P2002') {
      return throwError(() => ({
        code: GrpcStatus.ALREADY_EXISTS,
        message: 'A record with that unique value already exists.',
      }));
    }
    if (prismaCode === 'P2003') {
      return throwError(() => ({
        code: GrpcStatus.FAILED_PRECONDITION,
        message: 'Cannot delete or update this record because other items reference it.',
      }));
    }
    if (prismaCode === 'P2025') {
      return throwError(() => ({
        code: GrpcStatus.NOT_FOUND,
        message: 'Requested record was not found.',
      }));
    }

    const message = exception instanceof Error ? exception.message : 'Internal course service error.';
    this.logger.error(message, exception instanceof Error ? exception.stack : undefined);
    return throwError(() => ({
      code: GrpcStatus.INTERNAL,
      message: 'Internal course service error.',
    }));
  }
}
