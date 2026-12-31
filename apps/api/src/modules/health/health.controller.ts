import { Controller, Get, Res } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import { Public } from "../../common/decorators/public.decorator";
import { PrismaService } from "../../database/prisma.service";

@ApiTags("health")
@Controller("health")
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get("live")
  @ApiOperation({ summary: "Process liveness. Does not touch the database." })
  live() {
    return {
      status: "ok",
      service: "gohar-medical-trust-api",
      version: process.env.npm_package_version ?? "0.1.0",
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    };
  }

  @Public()
  @Get("ready")
  @ApiOperation({ summary: "Readiness. Returns 503 when the database is unreachable." })
  async ready(@Res({ passthrough: true }) response: Response) {
    const databaseUp = await this.prisma.ping();
    response.status(databaseUp ? 200 : 503);
    return {
      status: databaseUp ? "ok" : "unavailable",
      checks: { database: databaseUp ? "up" : "down" },
      timestamp: new Date().toISOString(),
    };
  }
}
