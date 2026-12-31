import { Controller, Get, HttpCode, Post, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { RequirePermissions } from "../../common/decorators/require-permissions.decorator";
import type { AuthenticatedUser } from "../../common/types/authenticated-user";
import { PERMISSIONS } from "./permissions.catalog";
import { RbacService } from "./rbac.service";

@ApiTags("rbac")
@ApiBearerAuth()
@Controller("rbac")
export class RbacController {
  constructor(private readonly rbac: RbacService) {}

  @Get("me")
  @ApiOperation({ summary: "The caller's roles and effective permissions" })
  async me(@CurrentUser() user: AuthenticatedUser) {
    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      departmentId: user.departmentId,
      roles: user.roleSlugs,
      permissions: [...user.permissions].sort(),
      breakGlass: user.breakGlass,
    };
  }

  @Get("permissions")
  @RequirePermissions("users.view")
  @ApiOperation({ summary: "The permission catalogue used by this deployment" })
  catalogue(@Query("module") module?: string) {
    const items = module ? PERMISSIONS.filter((p) => p.module === module) : PERMISSIONS;
    return { items };
  }

  @Get("roles")
  @RequirePermissions("users.view")
  @ApiOperation({ summary: "Roles with their permission counts" })
  async roles() {
    const roles = await this.rbac.listRoles();
    return { items: roles };
  }

  @Post("cache/refresh")
  @HttpCode(200)
  @RequirePermissions("users.manage")
  @ApiOperation({ summary: "No-op acknowledgement: permissions are read per request" })
  refresh() {
    return { refreshed: true, strategy: "read-per-request" };
  }
}
