import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { PatientStatus } from "@prisma/client";
import { Type } from "class-transformer";
import { IsEnum, IsInt, IsOptional, IsString, Max, MaxLength, Min } from "class-validator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { RequirePermissions } from "../../common/decorators/require-permissions.decorator";
import type { AuthenticatedUser } from "../../common/types/authenticated-user";
import { CreatePatientDto, UpdatePatientDto, UpdatePatientStatusDto } from "./dto/patient.dto";
import { PatientsService } from "./patients.service";

class ListPatientsQuery {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @IsOptional()
  @IsEnum(PatientStatus)
  status?: PatientStatus;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  pageSize?: number;
}

@ApiTags("patients")
@ApiBearerAuth()
@Controller("patients")
export class PatientsController {
  constructor(private readonly patients: PatientsService) {}

  @Get()
  @RequirePermissions("patients.view")
  @ApiOperation({ summary: "List patients with search and pagination" })
  list(@CurrentUser() user: AuthenticatedUser, @Query() query: ListPatientsQuery) {
    return this.patients.list(user, {
      search: query.search?.trim() || undefined,
      status: query.status,
      page: query.page ?? 1,
      pageSize: query.pageSize ?? 25,
    });
  }

  @Get(":id")
  @RequirePermissions("patients.view")
  @ApiOperation({ summary: "One patient" })
  findOne(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.patients.findOne(user, id);
  }

  @Post()
  @RequirePermissions("patients.create")
  @ApiOperation({ summary: "Register a patient and make the medical record number" })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreatePatientDto) {
    return this.patients.create(user, dto);
  }

  @Patch(":id")
  @RequirePermissions("patients.update")
  @ApiOperation({ summary: "Update patient details" })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: UpdatePatientDto,
  ) {
    return this.patients.update(user, id, dto);
  }

  @Patch(":id/status")
  @RequirePermissions("patients.update")
  @ApiOperation({ summary: "Set the patient lifecycle status" })
  setStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: UpdatePatientStatusDto,
  ) {
    return this.patients.setStatus(user, id, dto.status);
  }

  @Delete(":id")
  @HttpCode(204)
  @RequirePermissions("patients.delete")
  @ApiOperation({ summary: "Archive a patient (soft delete)" })
  async archive(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    await this.patients.archive(user, id);
  }
}
