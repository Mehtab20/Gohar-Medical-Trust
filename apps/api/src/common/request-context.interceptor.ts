import { type CallHandler, type ExecutionContext, Injectable, type NestInterceptor } from "@nestjs/common";
import type { Request, Response } from "express";
import { randomUUID } from "node:crypto";
import { Observable } from "rxjs";
import { RequestContext } from "./request-context.service";

@Injectable()
export class RequestContextInterceptor implements NestInterceptor {
  constructor(private readonly requestContext: RequestContext) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const request = http.getRequest<Request & { requestId?: string }>();
    const response = http.getResponse<Response>();

    const incoming = request.header("x-request-id");
    const requestId = isSafeRequestId(incoming) ? incoming : randomUUID();
    request.requestId = requestId;
    response.setHeader("x-request-id", requestId);

    const forwarded = request.headers["x-forwarded-for"];
    const forwardedIp = Array.isArray(forwarded) ? forwarded[0] : forwarded?.split(",")[0];
    const ipAddress = (forwardedIp?.trim() || request.ip || null) ?? null;

    return this.requestContext.run(
      {
        requestId,
        ipAddress,
        userAgent: request.header("user-agent") ?? null,
      },
      () => next.handle(),
    );
  }
}

function isSafeRequestId(value: string | undefined): value is string {
  return Boolean(value && /^[A-Za-z0-9._:-]{8,128}$/.test(value));
}
