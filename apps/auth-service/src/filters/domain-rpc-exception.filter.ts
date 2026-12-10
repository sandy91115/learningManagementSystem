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
      return throwError(() => ({
        code: exception.grpcCode,
        message: exception.message,
      }));
    }
    const message = exception instanceof Error ? exception.message : 'Internal auth service error.';
    this.logger.error(message, exception instanceof Error ? exception.stack : undefined);
    return throwError(() => ({
      code: GrpcStatus.INTERNAL,
      message: 'Internal authentication service error.',
    }));
  }
}
