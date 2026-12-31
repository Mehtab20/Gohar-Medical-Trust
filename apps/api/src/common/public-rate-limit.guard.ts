import {
  HttpException,
  HttpStatus,
  Injectable,
  SetMetadata,
  type CanActivate,
  type ExecutionContext,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request, Response } from "express";

export const RATE_LIMIT_KEY = "gmt:rateLimit";

export interface RateLimitOptions {
  /** Allowed requests in one window, per client IP and route. */
  limit: number;
  /** Window length in milliseconds. */
  windowMs: number;
}

/** Marks a public route with its own rate limit. */
export const RateLimit = (options: RateLimitOptions) => SetMetadata(RATE_LIMIT_KEY, options);

/**
 * Simple fixed-window limiter for unauthenticated public endpoints.
 *
 * Limits are per API process and per client IP (Express `trust proxy` gives the
 * real client address behind the proxy). If the API scales to several
 * processes, move this counter to a shared store such as Redis.
 */
@Injectable()
export class PublicRateLimitGuard implements CanActivate {
  private readonly hits = new Map<string, { count: number; resetAt: number }>();
  private lastSweep = Date.now();

  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const options = this.reflector.getAllAndOverride<RateLimitOptions>(RATE_LIMIT_KEY, [
      context.getHandler(),
      context.getClass(),
    ]) ?? { limit: 60, windowMs: 60_000 };

    const http = context.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    const now = Date.now();

    this.sweep(now);

    const ip = request.ip || request.socket?.remoteAddress || "unknown";
    const route = `${request.method} ${request.route?.path ?? request.path}`;
    const key = `${ip}|${route}`;
    const entry = this.hits.get(key);

    if (!entry || entry.resetAt <= now) {
      this.hits.set(key, { count: 1, resetAt: now + options.windowMs });
      response.setHeader("X-RateLimit-Limit", String(options.limit));
      response.setHeader("X-RateLimit-Remaining", String(Math.max(0, options.limit - 1)));
      return true;
    }

    if (entry.count >= options.limit) {
      const retryAfter = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      response.setHeader("Retry-After", String(retryAfter));
      response.setHeader("X-RateLimit-Limit", String(options.limit));
      response.setHeader("X-RateLimit-Remaining", "0");
      throw new HttpException(
        {
          code: "RATE_LIMITED",
          message: "Too many requests. Please try again later.",
          details: { retryAfterSeconds: retryAfter },
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    entry.count += 1;
    response.setHeader("X-RateLimit-Limit", String(options.limit));
    response.setHeader("X-RateLimit-Remaining", String(Math.max(0, options.limit - entry.count)));
    return true;
  }

  /** Drops expired windows so the map cannot grow without bound. */
  private sweep(now: number): void {
    if (now - this.lastSweep < 60_000 && this.hits.size < 5_000) return;
    this.lastSweep = now;
    for (const [key, entry] of this.hits) {
      if (entry.resetAt <= now) this.hits.delete(key);
    }
  }
}
