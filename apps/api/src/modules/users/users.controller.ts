import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { Type } from "class-transformer";
import { IsBooleanString, IsInt, IsOptional, IsString, Max, MaxLength, Min } from "class-validator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { RequirePermissions } from "../../common/decorators/require-permissions.decorator";
import type { AuthenticatedUser } from "../../common/types/authenticated-user";
import { CreateUserDto, SetUserRolesDto, UpdateUserDto } from "./dto/user.dto";
import { UsersService } from "./users.service";

class ListUsersQuery {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  roleSlug?: string;

  @IsOptional()
  @IsBooleanString()
  isActive?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;
}

@ApiTags("users")
@ApiBearerAuth()
@Controller("users")
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @RequirePermissions("users.view")
  @ApiOperation({ summary: "List staff accounts with roles and department" })
  list(@CurrentUser() user: AuthenticatedUser, @Query() query: ListUsersQuery) {
    return this.users.list(user, {
      search: query.search,
      roleSlug: query.roleSlug,
      isActive: query.isActive === undefined ? undefined : query.isActive === "true",
      page: query.page ?? 1,
      pageSize: query.pageSize ?? 25,
    });
  }

  @Get(":id")
  @RequirePermissions("users.view")
  @ApiOperation({ summary: "One staff account" })
  findOne(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.users.findOne(user, id);
  }

  @Post()
  @RequirePermissions("users.manage", "users.assign_roles")
  @ApiOperation({ summary: "Create a staff account and its login" })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateUserDto) {
    return this.users.create(user, dto);
  }

  @Patch(":id")
  @RequirePermissions("users.manage")
  @ApiOperation({ summary: "Change profile, department or MFA requirement" })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateUserDto,
  ) {
    return this.users.update(user, id, dto);
  }

  @Put(":id/roles")
  @RequirePermissions("users.assign_roles")
  @ApiOperation({ summary: "Replace the role set of an account" })
  setRoles(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: SetUserRolesDto,
  ) {
    return this.users.setRoles(user, id, dto);
  }

  @Post(":id/deactivate")
  @HttpCode(200)
  @RequirePermissions("users.manage")
  @ApiOperation({ summary: "Deactivate an account and end its sessions" })
  deactivate(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.users.deactivate(user, id);
  }

  @Post(":id/reactivate")
  @HttpCode(200)
  @RequirePermissions("users.manage")
  @ApiOperation({ summary: "Reactivate a deactivated account" })
  reactivate(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.users.reactivate(user, id);
  }
}
