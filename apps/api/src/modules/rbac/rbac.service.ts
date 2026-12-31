import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../database/prisma.service";
import { resolveEffectivePermissions, type EffectivePermissions } from "./permission-resolution";

export interface UserIdentity {
  id: string;
  authUserId: string;
  email: string;
  fullName: string;
  departmentId: string | null;
  isActive: boolean;
}

@Injectable()
export class RbacService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Maps a Supabase auth id (`sub`) to an internal user. The mapping is the
   * only trusted source of identity: a token can never name an internal user id.
   */
  async loadIdentity(authUserId: string): Promise<UserIdentity | null> {
    const user = await this.prisma.user.findFirst({
      where: { authUserId, deletedAt: null },
      select: {
        id: true,
        authUserId: true,
        email: true,
        fullName: true,
        departmentId: true,
        isActive: true,
      },
    });
    return user;
  }

  async resolvePermissions(userId: string, now = new Date()): Promise<EffectivePermissions> {
    const [rolePermissions, overrides] = await Promise.all([
      this.prisma.rolePermission.findMany({
        where: { role: { userRoles: { some: { userId } } } },
        select: { role: { select: { slug: true } }, permission: { select: { key: true } } },
      }),
      this.prisma.userPermissionOverride.findMany({
        where: { userId },
        select: { effect: true, expiresAt: true, permission: { select: { key: true } } },
      }),
    ]);

    return resolveEffectivePermissions({ rolePermissions, overrides, now });
  }

  /** Roles with their permission count, for the administration screens. */
  async listRoles() {
    const roles = await this.prisma.role.findMany({
      orderBy: { rank: "desc" },
      select: {
        id: true,
        slug: true,
        name: true,
        description: true,
        rank: true,
        isSystem: true,
        _count: { select: { rolePermissions: true, userRoles: true } },
      },
    });
    return roles.map((role) => ({
      id: role.id,
      slug: role.slug,
      name: role.name,
      description: role.description,
      rank: role.rank,
      isSystem: role.isSystem,
      permissionCount: role._count.rolePermissions,
      userCount: role._count.userRoles,
    }));
  }

  /** Active, unexpired break-glass grant for one permission, if any. */
  async findActiveBreakGlass(userId: string, permissionKey: string, now = new Date()) {
    return this.prisma.breakGlassGrant.findFirst({
      where: {
        userId,
        permissionKey,
        reviewedAt: null,
        expiresAt: { gt: now },
      },
      orderBy: { expiresAt: "desc" },
    });
  }
}
