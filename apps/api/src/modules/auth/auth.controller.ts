import { Body, Controller, Delete, HttpCode, Inject, Post, Req, Res } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { IsInt, IsOptional, IsString, Max, Min, MinLength } from "class-validator";
import type { Request, Response } from "express";
import { APP_CONFIG, type AppConfig } from "../../config/configuration";
import { Public } from "../../common/decorators/public.decorator";
import { AppException } from "../../common/errors/app.exception";
import { AuthService } from "./auth.service";
import { parseCookies } from "./authentication.guard";

class CreateSessionDto {
  @IsString()
  @MinLength(20)
  accessToken!: string;

  @IsString()
  @MinLength(10)
  refreshToken!: string;

  @IsOptional()
  @IsInt()
  @Min(60)
  @Max(86_400)
  expiresIn?: number;
}

@ApiTags("auth")
@Controller("auth")
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Public()
  @Post("session")
  @HttpCode(201)
  @ApiOperation({ summary: "Exchange a Supabase session for HTTP-only cookies" })
  async createSession(@Body() body: CreateSessionDto, @Res({ passthrough: true }) response: Response) {
    return this.auth.establishSession(
      {
        accessToken: body.accessToken,
        refreshToken: body.refreshToken,
        expiresIn: body.expiresIn ?? 3600,
      },
      response,
    );
  }

  @Public()
  @Post("refresh")
  @HttpCode(200)
  @ApiOperation({ summary: "Rotate the session using the refresh cookie" })
  async refresh(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    const refreshToken = parseCookies(request.header("cookie"))[this.refreshCookieName];
    if (!refreshToken) throw AppException.unauthenticated("No refresh token was provided");
    await this.auth.refresh(refreshToken, response);
    return { refreshed: true };
  }

  @Delete("session")
  @HttpCode(204)
  @ApiBearerAuth()
  @ApiOperation({ summary: "Sign out and revoke the refresh token" })
  async revoke(@Req() request: Request, @Res({ passthrough: true }) response: Response): Promise<void> {
    const refreshToken = parseCookies(request.header("cookie"))[this.refreshCookieName] ?? null;
    await this.auth.logout(refreshToken, response);
  }

  private get refreshCookieName(): string {
    return `${this.config.auth.cookieName}_refresh`;
  }
}
