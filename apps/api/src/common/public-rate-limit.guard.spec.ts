import { HttpException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { PublicRateLimitGuard, RateLimit } from "./public-rate-limit.guard";

function contextFor(ip: string, handler: () => void, cls: new () => unknown) {
  const headers = new Map<string, string>();
  const response = { setHeader: (key: string, value: string) => headers.set(key, value) };
  const request = { ip, method: "POST", route: { path: "/public/contact" }, path: "/public/contact" };
  return {
    headers,
    context: {
      getHandler: () => handler,
      getClass: () => cls,
      switchToHttp: () => ({ getRequest: () => request, getResponse: () => response }),
    } as never,
  };
}

class DemoController {
  @RateLimit({ limit: 2, windowMs: 60_000 })
  contact() {}
  site() {}
}

describe("PublicRateLimitGuard", () => {
  it("allows requests up to the limit, then refuses with 429", () => {
    const guard = new PublicRateLimitGuard(new Reflector());
    const handler = DemoController.prototype.contact;
    const first = contextFor("198.51.100.1", handler, DemoController);
    expect(guard.canActivate(first.context)).toBe(true);
    expect(guard.canActivate(first.context)).toBe(true);
    try {
      guard.canActivate(first.context);
      throw new Error("expected refusal");
    } catch (error) {
      expect(error).toBeInstanceOf(HttpException);
      expect((error as HttpException).getStatus()).toBe(429);
    }
    expect(first.headers.get("Retry-After")).toBeDefined();
    expect(first.headers.get("X-RateLimit-Limit")).toBe("2");
  });

  it("keeps separate counters per IP and per route", () => {
    const guard = new PublicRateLimitGuard(new Reflector());
    const handler = DemoController.prototype.contact;
    const otherIp = contextFor("198.51.100.2", handler, DemoController);
    expect(guard.canActivate(otherIp.context)).toBe(true);
    expect(guard.canActivate(otherIp.context)).toBe(true);
    const otherRoute = contextFor("198.51.100.2", DemoController.prototype.site, DemoController);
    expect(guard.canActivate(otherRoute.context)).toBe(true);
  });

  it("uses a default limit when the route has no decorator", () => {
    const guard = new PublicRateLimitGuard(new Reflector());
    const ctx = contextFor("198.51.100.3", DemoController.prototype.site, DemoController);
    for (let i = 0; i < 60; i += 1) expect(guard.canActivate(ctx.context)).toBe(true);
    expect(() => guard.canActivate(ctx.context)).toThrow(HttpException);
  });
});
