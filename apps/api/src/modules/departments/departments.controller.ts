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
import { RoomStatus } from "@prisma/client";
import { Type } from "class-transformer";
import { IsBooleanString, IsEnum, IsInt, IsOptional, IsString, IsUUID, Max, Min } from "class-validator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { RequirePermissions } from "../../common/decorators/require-permissions.decorator";
import type { AuthenticatedUser } from "../../common/types/authenticated-user";
import { DepartmentsService } from "./departments.service";
import { CreateDepartmentDto, UpdateDepartmentDto } from "./dto/department.dto";
import { CreateRoomDto, UpdateRoomDto } from "./dto/room.dto";
import { RoomsService } from "./rooms.service";

class ListDepartmentsQuery {
  @IsOptional()
  @IsBooleanString()
  includeInactive?: string;

  @IsOptional()
  @IsString()
  search?: string;
}

@ApiTags("departments")
@ApiBearerAuth()
@Controller("departments")
export class DepartmentsController {
  constructor(private readonly departments: DepartmentsService) {}

  @Get()
  @RequirePermissions("departments.view")
  @ApiOperation({ summary: "List departments" })
  list(@Query() query: ListDepartmentsQuery) {
    return this.departments.list({
      includeInactive: query.includeInactive === "true",
      search: query.search,
    });
  }

  @Get(":id")
  @RequirePermissions("departments.view")
  @ApiOperation({ summary: "One department" })
  findOne(@Param("id", new ParseUUIDPipe()) id: string) {
    return this.departments.findOne(id);
  }

  @Post()
  @RequirePermissions("departments.manage")
  @ApiOperation({ summary: "Create a department" })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateDepartmentDto) {
    return this.departments.create(user, dto);
  }

  @Patch(":id")
  @RequirePermissions("departments.manage")
  @ApiOperation({ summary: "Update a department" })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateDepartmentDto,
  ) {
    return this.departments.update(user, id, dto);
  }

  @Delete(":id")
  @HttpCode(204)
  @RequirePermissions("departments.manage")
  @ApiOperation({ summary: "Archive a department (soft delete)" })
  async archive(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    await this.departments.archive(user, id);
  }
}

class ListRoomsQuery {
  @IsOptional()
  @IsUUID()
  departmentId?: string;

  @IsOptional()
  @IsEnum(RoomStatus)
  status?: RoomStatus;

  @IsOptional()
  @IsBooleanString()
  includeInactive?: string;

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

@ApiTags("rooms")
@ApiBearerAuth()
@Controller("rooms")
export class RoomsController {
  constructor(private readonly rooms: RoomsService) {}

  @Get()
  @RequirePermissions("departments.view")
  @ApiOperation({ summary: "List rooms with department and pagination" })
  list(@Query() query: ListRoomsQuery) {
    return this.rooms.list({
      departmentId: query.departmentId,
      status: query.status,
      includeInactive: query.includeInactive === "true",
      page: query.page ?? 1,
      pageSize: query.pageSize ?? 50,
    });
  }

  @Get("stats")
  @RequirePermissions("departments.view")
  @ApiOperation({ summary: "Bed and occupancy totals" })
  stats(@Query("departmentId") departmentId?: string) {
    return this.rooms.stats(departmentId);
  }

  @Get(":id")
  @RequirePermissions("departments.view")
  @ApiOperation({ summary: "One room" })
  findOne(@Param("id", new ParseUUIDPipe()) id: string) {
    return this.rooms.findOne(id);
  }

  @Post()
  @RequirePermissions("departments.manage")
  @ApiOperation({ summary: "Create a room" })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateRoomDto) {
    return this.rooms.create(user, dto);
  }

  @Patch(":id")
  @RequirePermissions("departments.manage")
  @ApiOperation({ summary: "Update a room" })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateRoomDto,
  ) {
    return this.rooms.update(user, id, dto);
  }

  @Delete(":id")
  @HttpCode(204)
  @RequirePermissions("departments.manage")
  @ApiOperation({ summary: "Archive a room (soft delete)" })
  async archive(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    await this.rooms.archive(user, id);
  }
}
