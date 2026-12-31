import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { Request, Response } from "express";
import { AppException } from "./app.exception";

interface ErrorBody {
  statusCode: number;
  code: string;
  message: string;
  details?: unknown;
  requestId?: string;
  timestamp: string;
  path: string;
}

/**
 * One error shape for the whole API. Unexpected errors are logged with the
 * stack trace but returned as a generic message, so internals never leak.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const response = context.getResponse<Response>();
    const request = context.getRequest<Request & { requestId?: string }>();
    const requestId = request.requestId;

    const body = this.toBody(exception, request, requestId);
    if (body.statusCode >= 500) {
      this.logger.error(
        `${request.method} ${request.originalUrl} -> ${body.statusCode} [${requestId ?? "-"}]`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    response.status(body.statusCode).json(body);
  }

  private toBody(exception: unknown, request: Request, requestId?: string): ErrorBody {
    const base = {
      requestId,
      timestamp: new Date().toISOString(),
      path: request.originalUrl,
    };

    if (exception instanceof AppException) {
      const payload = exception.getResponse() as { code: string; message: string; details?: unknown };
      return {
        ...base,
        statusCode: exception.getStatus(),
        code: payload.code,
        message: payload.message,
        details: payload.details,
      };
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const payload = exception.getResponse();
      const message =
        typeof payload === "string"
          ? payload
          : ((payload as { message?: string | string[] }).message ?? exception.message);
      return {
        ...base,
        statusCode: status,
        code: status === HttpStatus.UNAUTHORIZED ? "AUTH_REQUIRED" : `HTTP_${status}`,
        message: Array.isArray(message) ? message.join("; ") : message,
        details: Array.isArray(message) ? message : undefined,
      };
    }

    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === "P2002") {
        return {
          ...base,
          statusCode: HttpStatus.CONFLICT,
          code: "DUPLICATE_VALUE",
          message: "A record with these unique values already exists",
          details: exception.meta,
        };
      }
      if (exception.code === "P2025") {
        return {
          ...base,
          statusCode: HttpStatus.NOT_FOUND,
          code: "NOT_FOUND",
          message: "The requested record was not found",
        };
      }
      if (exception.code === "P2003") {
        return {
          ...base,
          statusCode: HttpStatus.CONFLICT,
          code: "REFERENCE_CONFLICT",
          message: "This record is still referenced by other records",
        };
      }
    }

    return {
      ...base,
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      code: "INTERNAL_ERROR",
      message: "An unexpected error occurred",
    };
  }
}
