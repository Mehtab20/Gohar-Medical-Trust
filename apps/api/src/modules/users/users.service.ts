import { Injectable, Logger } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../database/prisma.service";
import { AppException } from "../../common/errors/app.exception";
import type { AuthenticatedUser } from "../../common/types/authenticated-user";
import { AuditService } from "../audit/audit.service";
import { SupabaseAdminClient, SupabaseAdminError } from "../auth/supabase-admin.client";
import type { CreateUserDto, SetUserRolesDto, UpdateUserDto } from "./dto/user.dto";
import {
  SUPER_ADMIN_ROLE_SLUG,
  assertMayManageSuperAdmin,
  assertNotSelfDeactivation,
  assertNotSelfRoleChange,
  assertSuperAdminRemains,
  assertValidRoleSlugs,
  hasRole,
} from "./user-admin-guards";

const USER_RECORD_SELECT = {
  id: true,
  authUserId: true,
  email: true,
  fullName: true,
  phone: true,
  staffNumber: true,
  departmentId: true,
  isActive: true,
  mfaRequired: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
  department: { select: { id: true, code: true, name: true } },
  roles: { select: { role: { select: { id: true, slug: true, name: true } } } },
} satisfies Prisma.UserSelect;

type UserRecord = Prisma.UserGetPayload<{ select: typeof USER_RECORD_SELECT }>;

/** Explicit field list: internal auth fields never leave the service. */
function present(record: UserRecord) {
  return {
    id: record.id,
    email: record.email,
    fullName: record.fullName,
    phone: record.phone,
    staffNumber: record.staffNumber,
    departmentId: record.departmentId,
    department: record.department,
    isActive: record.isActive,
    mfaRequired: record.mfaRequired,
    lastLoginAt: record.lastLoginAt,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    roles: record.roles.map((link) => link.role),
  };
}

function roleSlugsOf(record: UserRecord): string[] {
  return record.roles.map((link) => link.role.slug);
}

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly admin: SupabaseAdminClient,
  ) {}

  async list(
    actor: AuthenticatedUser,
    input: {
      search?: string;
      roleSlug?: string;
      isActive?: boolean;
      page: number;
      pageSize: number;
    },
  ) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const where: Prisma.UserWhereInput = {
        deletedAt: null,
        ...(input.isActive === undefined ? {} : { isActive: input.isActive }),
        ...(input.roleSlug ? { roles: { some: { role: { slug: input.roleSlug } } } } : {}),
        ...(input.search
          ? {
              OR: [
                { fullName: { contains: input.search, mode: "insensitive" } },
                { email: { contains: input.search, mode: "insensitive" } },
                { staffNumber: { contains: input.search, mode: "insensitive" } },
                { phone: { contains: input.search, mode: "insensitive" } },
              ],
            }
          : {}),
      };

      const [total, rows] = await Promise.all([
        tx.user.count({ where }),
        tx.user.findMany({
          where,
          orderBy: [{ isActive: "desc" }, { fullName: "asc" }],
          skip: (input.page - 1) * input.pageSize,
          take: input.pageSize,
          select: USER_RECORD_SELECT,
        }),
      ]);

      return {
        items: rows.map(present),
        total,
        page: input.page,
        pageSize: input.pageSize,
      };
    });
  }

  async findOne(actor: AuthenticatedUser, id: string) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const user = await tx.user.findFirst({
        where: { id, deletedAt: null },
        select: USER_RECORD_SELECT,
      });
      if (!user) throw AppException.notFound("User");
      return present(user);
    });
  }

  /**
   * Creates the login (Supabase Auth) and the hospital account in one step.
   * If the database write fails, the new login is deleted again so no orphan
   * auth identity is left behind.
   */
  async create(actor: AuthenticatedUser, dto: CreateUserDto) {
    const email = dto.email.trim().toLowerCase();
    const fullName = dto.fullName.trim();
    const roleSlugs = [...new Set(dto.roleSlugs)];

    const prepared = await this.prisma.withRlsContext(actor.id, async (tx) => {
      const roles = await tx.role.findMany({
        where: { slug: { in: roleSlugs } },
        select: { id: true, slug: true },
      });
      assertValidRoleSlugs(
        roleSlugs,
        roles.map((role) => role.slug),
      );

      if (dto.departmentId) await this.assertDepartmentExists(tx, dto.departmentId);

      const duplicate = await tx.user.findFirst({
        where: { OR: [{ email }, ...(dto.staffNumber ? [{ staffNumber: dto.staffNumber }] : [])] },
        select: { email: true, staffNumber: true },
      });
      if (duplicate) {
        if (duplicate.email === email) {
          throw AppException.conflict("USER_EMAIL_TAKEN", "A user with this e-mail already exists");
        }
        throw AppException.conflict(
          "USER_STAFF_NUMBER_TAKEN",
          "A user with this staff number already exists",
        );
      }

      return roles;
    });

    if (!this.admin.configured) {
      throw AppException.unprocessable(
        "AUTH_PROVISIONING_UNAVAILABLE",
        "Login creation is not configured: SUPABASE_SERVICE_ROLE_KEY is missing",
      );
    }

    let authUserId: string;
    let authUserCreated = false;
    try {
      const provisioned = await this.admin.createUser({
        email,
        fullName,
        temporaryPassword: dto.temporaryPassword,
      });
      authUserId = provisioned.id;
      authUserCreated = provisioned.created;
    } catch (error) {
      throw this.toProvisioningError(error);
    }

    try {
      return await this.prisma.withRlsContext(actor.id, async (tx) => {
        const created = await tx.user.create({
          data: {
            authUserId,
            email,
            fullName,
            phone: dto.phone ?? null,
            staffNumber: dto.staffNumber ?? null,
            departmentId: dto.departmentId ?? null,
            mfaRequired: dto.mfaRequired ?? false,
          },
          select: USER_RECORD_SELECT,
        });

        await tx.userRole.createMany({
          data: prepared.map((role) => ({ userId: created.id, roleId: role.id, grantedById: actor.id })),
          skipDuplicates: true,
        });

        const withRoles = await tx.user.findFirstOrThrow({
          where: { id: created.id },
          select: USER_RECORD_SELECT,
        });

        const output = present(withRoles);
        await this.audit.record(
          {
            actor,
            action: "users.create",
            resourceType: "users",
            resourceId: created.id,
            after: output,
          },
          tx,
        );
        return output;
      });
    } catch (error) {
      if (authUserCreated) {
        await this.admin.deleteUser(authUserId).catch((cleanupError: unknown) => {
          this.logger.error(
            `Could not delete auth user ${authUserId} after a failed user create: ${
              cleanupError instanceof Error ? cleanupError.message : String(cleanupError)
            }`,
          );
        });
      }
      throw this.toDatabaseError(error);
    }
  }

  async update(actor: AuthenticatedUser, id: string, dto: UpdateUserDto) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const before = await tx.user.findFirst({
        where: { id, deletedAt: null },
        select: USER_RECORD_SELECT,
      });
      if (!before) throw AppException.notFound("User");

      assertMayManageSuperAdmin(actor.roleSlugs, roleSlugsOf(before));

      if (dto.departmentId) await this.assertDepartmentExists(tx, dto.departmentId);

      if (dto.staffNumber) {
        const clash = await tx.user.findFirst({
          where: { staffNumber: dto.staffNumber, id: { not: id } },
          select: { id: true },
        });
        if (clash) {
          throw AppException.conflict(
            "USER_STAFF_NUMBER_TAKEN",
            "A user with this staff number already exists",
          );
        }
      }

      const after = await tx.user.update({
        where: { id },
        data: {
          fullName: dto.fullName?.trim(),
          phone: dto.phone,
          staffNumber: dto.staffNumber,
          departmentId: dto.departmentId,
          mfaRequired: dto.mfaRequired,
        },
        select: USER_RECORD_SELECT,
      });

      const output = present(after);
      await this.audit.record(
        {
          actor,
          action: "users.update",
          resourceType: "users",
          resourceId: id,
          before: present(before),
          after: output,
        },
        tx,
      );
      return output;
    });
  }

  async setRoles(actor: AuthenticatedUser, id: string, dto: SetUserRolesDto) {
    const roleSlugs = [...new Set(dto.roleSlugs)];

    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const target = await tx.user.findFirst({
        where: { id, deletedAt: null },
        select: USER_RECORD_SELECT,
      });
      if (!target) throw AppException.notFound("User");

      const currentSlugs = roleSlugsOf(target);
      assertNotSelfRoleChange(actor.id, id);
      assertMayManageSuperAdmin(actor.roleSlugs, currentSlugs, roleSlugs);

      const roles = await tx.role.findMany({
        where: { slug: { in: roleSlugs } },
        select: { id: true, slug: true },
      });
      assertValidRoleSlugs(
        roleSlugs,
        roles.map((role) => role.slug),
      );

      const losesSuperAdmin =
        hasRole(currentSlugs, SUPER_ADMIN_ROLE_SLUG) &&
        !hasRole(roleSlugs, SUPER_ADMIN_ROLE_SLUG) &&
        target.isActive;
      if (losesSuperAdmin) {
        assertSuperAdminRemains(await this.countOtherActiveSuperAdmins(tx, id));
      }

      await tx.userRole.deleteMany({ where: { userId: id } });
      await tx.userRole.createMany({
        data: roles.map((role) => ({ userId: id, roleId: role.id, grantedById: actor.id })),
        skipDuplicates: true,
      });

      const after = await tx.user.findFirstOrThrow({ where: { id }, select: USER_RECORD_SELECT });

      await this.audit.record(
        {
          actor,
          action: "users.roles.update",
          resourceType: "users",
          resourceId: id,
          before: { roleSlugs: [...currentSlugs].sort() },
          after: { roleSlugs: [...roleSlugs].sort() },
        },
        tx,
      );

      return present(after);
    });
  }

  async deactivate(actor: AuthenticatedUser, id: string) {
    interface DeactivateResult {
      user: ReturnType<typeof present>;
      changed: boolean;
      authUserId: string;
    }

    const result = await this.prisma.withRlsContext<DeactivateResult>(actor.id, async (tx) => {
      const target = await tx.user.findFirst({
        where: { id, deletedAt: null },
        select: USER_RECORD_SELECT,
      });
      if (!target) throw AppException.notFound("User");

      assertNotSelfDeactivation(actor.id, id);
      assertMayManageSuperAdmin(actor.roleSlugs, roleSlugsOf(target));

      if (!target.isActive) {
        return { user: present(target), changed: false, authUserId: target.authUserId };
      }

      if (hasRole(roleSlugsOf(target), SUPER_ADMIN_ROLE_SLUG)) {
        assertSuperAdminRemains(await this.countOtherActiveSuperAdmins(tx, id));
      }

      const after = await tx.user.update({
        where: { id },
        data: { isActive: false },
        select: USER_RECORD_SELECT,
      });

      await this.audit.record(
        {
          actor,
          action: "users.deactivate",
          resourceType: "users",
          resourceId: id,
          before: present(target),
          after: present(after),
        },
        tx,
      );

      return { user: present(after), changed: true, authUserId: target.authUserId };
    });

    if (result.changed) {
      const revoked = await this.admin.signOutAll(result.authUserId);
      if (!revoked) {
        this.logger.warn(
          `Deactivated ${id} but could not end its Supabase sessions. Issued tokens stay valid until they expire.`,
        );
      }
    }

    return result.user;
  }

  async reactivate(actor: AuthenticatedUser, id: string) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const target = await tx.user.findFirst({
        where: { id, deletedAt: null },
        select: USER_RECORD_SELECT,
      });
      if (!target) throw AppException.notFound("User");

      assertMayManageSuperAdmin(actor.roleSlugs, roleSlugsOf(target));
      if (target.isActive) return present(target);

      const after = await tx.user.update({
        where: { id },
        data: { isActive: true },
        select: USER_RECORD_SELECT,
      });

      await this.audit.record(
        {
          actor,
          action: "users.reactivate",
          resourceType: "users",
          resourceId: id,
          before: present(target),
          after: present(after),
        },
        tx,
      );

      return present(after);
    });
  }

  private async assertDepartmentExists(tx: Prisma.TransactionClient, departmentId: string): Promise<void> {
    const department = await tx.department.findFirst({
      where: { id: departmentId, deletedAt: null, isActive: true },
      select: { id: true },
    });
    if (!department) {
      throw AppException.unprocessable(
        "UNKNOWN_DEPARTMENT",
        "The department does not exist or is not active",
      );
    }
  }

  private async countOtherActiveSuperAdmins(tx: Prisma.TransactionClient, userId: string): Promise<number> {
    return tx.user.count({
      where: {
        id: { not: userId },
        isActive: true,
        deletedAt: null,
        roles: { some: { role: { slug: SUPER_ADMIN_ROLE_SLUG } } },
      },
    });
  }

  private toProvisioningError(error: unknown): AppException {
    if (error instanceof SupabaseAdminError) {
      if (error.code === "AUTH_EMAIL_TAKEN") {
        return AppException.conflict("USER_EMAIL_TAKEN", "This e-mail already has a login");
      }
      if (error.code === "AUTH_PROVISIONING_UNAVAILABLE") {
        return AppException.unprocessable("AUTH_PROVISIONING_UNAVAILABLE", error.message);
      }
      return new AppException("AUTH_PROVISIONING_FAILED", error.message, 502);
    }
    return new AppException("AUTH_PROVISIONING_FAILED", "The login could not be created", 502);
  }

  private toDatabaseError(error: unknown): unknown {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const target = Array.isArray(error.meta?.target)
        ? error.meta?.target.join(",")
        : String(error.meta?.target ?? "");
      if (target.includes("staff_number")) {
        return AppException.conflict(
          "USER_STAFF_NUMBER_TAKEN",
          "A user with this staff number already exists",
        );
      }
      return AppException.conflict("USER_EMAIL_TAKEN", "A user with this e-mail already exists");
    }
    return error;
  }
}
