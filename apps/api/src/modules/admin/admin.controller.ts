import { Controller, Get } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { RequirePermissions } from "../../common/decorators/require-permissions.decorator";
import type { AuthenticatedUser } from "../../common/types/authenticated-user";
import { PrismaService } from "../../database/prisma.service";

@ApiTags("admin")
@ApiBearerAuth()
@Controller("admin")
export class AdminController {
  constructor(private readonly prisma: PrismaService) {}

  @Get("overview")
  @RequirePermissions("users.view")
  @ApiOperation({ summary: "Counts for the admin overview hub" })
  overview(@CurrentUser() user: AuthenticatedUser) {
    return this.prisma.withRlsContext(user.id, async (tx) => {
      const dayStart = new Date();
      dayStart.setUTCHours(0, 0, 0, 0);
      const dayEnd = new Date(dayStart);
      dayEnd.setUTCDate(dayEnd.getUTCDate() + 1);
      const [users, departments, rooms, staff, appointmentsToday, activeAdmissions] = await Promise.all([
        tx.user.findMany({
          where: { deletedAt: null },
          select: { isActive: true, roles: { select: { role: { select: { slug: true } } } } },
        }),
        tx.department.findMany({
          where: { deletedAt: null, isActive: true },
          select: { id: true },
        }),
        tx.room.findMany({
          where: { deletedAt: null },
          select: { id: true, capacity: true },
        }),
        tx.staffProfile.count(),
        tx.appointment.count({
          where: { deletedAt: null, scheduledDate: { gte: dayStart, lt: dayEnd } },
        }),
        tx.admission.count({ where: { status: "ACTIVE" } }),
      ]);

      const byRoleMap = new Map<string, number>();
      for (const account of users) {
        const slugs = account.roles.map((link) => link.role.slug);
        for (const slug of slugs.length > 0 ? slugs : ["unknown"]) {
          byRoleMap.set(slug, (byRoleMap.get(slug) ?? 0) + 1);
        }
      }

      return {
        users: users.length,
        activeUsers: users.filter((account) => account.isActive).length,
        staff,
        appointmentsToday,
        activeAdmissions,
        departments: departments.length,
        rooms: rooms.length,
        beds: rooms.reduce((sum, room) => sum + room.capacity, 0),
        byRole: [...byRoleMap.entries()]
          .map(([role, count]) => ({ role, count }))
          .sort((a, b) => b.count - a.count),
      };
    });
  }
}
