import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { mapGrpcCodeToHttpStatus } from '@lokshala/common';
import type { Request, Response } from 'express';
import { TimeoutError } from 'rxjs';

interface GrpcLikeError {
  code?: number;
  details?: string;
  message?: string;
}

@Catch()
export class GrpcToHttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GrpcToHttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      const payload = typeof body === 'string' ? { message: body } : body;
      res.status(status).json({
        statusCode: status,
        path: req.url,
        timestamp: new Date().toISOString(),
        ...payload,
      });
      return;
    }

    if (exception instanceof TimeoutError) {
      res.status(HttpStatus.GATEWAY_TIMEOUT).json({
        statusCode: HttpStatus.GATEWAY_TIMEOUT,
        message: 'Downstream microservice timed out.',
        path: req.url,
        timestamp: new Date().toISOString(),
      });
      return;
    }

    const grpcErr = exception as GrpcLikeError;
    if (typeof grpcErr?.code === 'number') {
      const status = mapGrpcCodeToHttpStatus(grpcErr.code);
      const message =
        grpcErr.details ||
        grpcErr.message?.replace(/^\d+\s+[A-Z_]+:\s*/, '') ||
        'Microservice request failed.';
      res.status(status).json({
        statusCode: status,
        message,
        path: req.url,
        timestamp: new Date().toISOString(),
      });
      return;
    }

    const errMsg = exception instanceof Error ? exception.message : String(exception);
    this.logger.error(`Unhandled gateway error on ${req.method} ${req.url}: ${errMsg}`);
    res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'Internal gateway error.',
      path: req.url,
      timestamp: new Date().toISOString(),
    });
  }
}
