import { Body, Controller, Get, HttpCode, Post, Put } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { IsEmail, IsInt, IsNumber, IsOptional, IsString, Max, MaxLength, Min, ValidateIf } from "class-validator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { RequirePermissions } from "../../common/decorators/require-permissions.decorator";
import type { AuthenticatedUser } from "../../common/types/authenticated-user";
import { SettingsService } from "./settings.service";

class UpdateSettingsDto {
  @IsString() @MaxLength(160)
  hospitalName!: string;

  @IsOptional() @IsString() @MaxLength(200)
  tagline?: string;

  @IsOptional() @IsString() @MaxLength(40)
  phone?: string;

  // The hospital may leave email blank. Validate only when a value is typed.
  @ValidateIf((_object, value) => typeof value === "string" && value.trim().length > 0)
  @IsEmail()
  email?: string;

  @IsOptional() @IsString() @MaxLength(500)
  address?: string;

  @IsOptional() @IsString() @MaxLength(10)
  currency?: string;

  @IsNumber() @Min(0) @Max(100)
  taxPercent!: number;

  @IsInt() @Min(5) @Max(240)
  appointmentSlotMinutes!: number;

  @IsOptional() @IsInt() @Min(0) @Max(100000)
  lowStockThreshold?: number;

  @IsOptional() @IsString() @MaxLength(20)
  invoicePrefix?: string;
}

interface SettingsInput {
  hospitalName: string;
  tagline?: string;
  phone?: string;
  email?: string;
  address?: string;
  currency?: string;
  taxPercent: number;
  appointmentSlotMinutes: number;
  lowStockThreshold?: number;
  invoicePrefix?: string;
}

function emptySafe(value: string | undefined, fallback = ""): string {
  return value === undefined ? fallback : value;
}

@ApiTags("settings")
@ApiBearerAuth()
@Controller("settings")
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get()
  @RequirePermissions("system.settings.manage")
  @ApiOperation({ summary: "Read hospital settings" })
  get(@CurrentUser() user: AuthenticatedUser) {
    return this.settings.get(user);
  }

  @Post("ensure")
  @HttpCode(200)
  @RequirePermissions("system.settings.manage")
  @ApiOperation({ summary: "Create default settings when none exist" })
  ensure(@CurrentUser() user: AuthenticatedUser) {
    return this.settings.ensure(user);
  }

  @Put()
  @RequirePermissions("system.settings.manage")
  @ApiOperation({ summary: "Create or update hospital settings" })
  update(@CurrentUser() user: AuthenticatedUser, @Body() dto: UpdateSettingsDto) {
    return this.settings.update(user, this.normalise(dto));
  }

  private normalise(dto: UpdateSettingsDto | SettingsInput) {
    return {
      hospitalName: dto.hospitalName,
      tagline: emptySafe(dto.tagline),
      phone: emptySafe(dto.phone),
      email: emptySafe(dto.email),
      address: emptySafe(dto.address),
      currency: emptySafe(dto.currency, "PKR"),
      taxPercent: Number(dto.taxPercent),
      appointmentSlotMinutes: Number(dto.appointmentSlotMinutes),
      lowStockThreshold: dto.lowStockThreshold ?? 0,
      invoicePrefix: emptySafe(dto.invoicePrefix, "INV"),
    };
  }
}
