import { Injectable } from "@nestjs/common";
import { BedStatus, Prisma, RoomStatus } from "@prisma/client";
import { PrismaService } from "../../database/prisma.service";
import { AppException } from "../../common/errors/app.exception";
import type { AuthenticatedUser } from "../../common/types/authenticated-user";
import { AuditService } from "../audit/audit.service";
import type { CreateRoomDto, UpdateRoomDto } from "./dto/room.dto";

const ROOM_SELECT = {
  id: true,
  code: true,
  name: true,
  departmentId: true,
  type: true,
  floor: true,
  capacity: true,
  occupiedBeds: true,
  dailyRate: true,
  status: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.RoomSelect;

type RoomRow = Prisma.RoomGetPayload<{ select: typeof ROOM_SELECT }>;

@Injectable()
export class RoomsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(input: {
    departmentId?: string;
    status?: RoomStatus;
    includeInactive: boolean;
    page: number;
    pageSize: number;
  }) {
    const where: Prisma.RoomWhereInput = {
      deletedAt: null,
      departmentId: input.departmentId,
      status: input.status,
      ...(input.includeInactive ? {} : { isActive: true }),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.room.findMany({
        where,
        orderBy: [{ department: { name: "asc" } }, { code: "asc" }],
        skip: (input.page - 1) * input.pageSize,
        take: input.pageSize,
        select: { ...ROOM_SELECT, department: { select: { id: true, code: true, name: true } } },
      }),
      this.prisma.room.count({ where }),
    ]);

    return {
      items: items.map(serialiseRoom),
      page: input.page,
      pageSize: input.pageSize,
      total,
    };
  }

  async findOne(id: string) {
    const room = await this.prisma.room.findFirst({
      where: { id, deletedAt: null },
      select: { ...ROOM_SELECT, department: { select: { id: true, code: true, name: true } } },
    });
    if (!room) throw AppException.notFound("Room");
    return serialiseRoom(room);
  }

  async stats(departmentId?: string) {
    const rooms = await this.prisma.room.findMany({
      where: { deletedAt: null, isActive: true, departmentId },
      select: { status: true, capacity: true, occupiedBeds: true },
    });

    const totalCapacity = rooms.reduce((sum, room) => sum + room.capacity, 0);
    const occupiedBeds = rooms.reduce((sum, room) => sum + room.occupiedBeds, 0);

    return {
      total: rooms.length,
      available: rooms.filter((room) => room.status === RoomStatus.AVAILABLE).length,
      occupied: rooms.filter((room) => room.status === RoomStatus.OCCUPIED).length,
      maintenance: rooms.filter((room) => room.status === RoomStatus.MAINTENANCE).length,
      reserved: rooms.filter((room) => room.status === RoomStatus.RESERVED).length,
      totalCapacity,
      occupiedBeds,
      occupancyRate: totalCapacity === 0 ? 0 : Math.round((occupiedBeds / totalCapacity) * 1000) / 10,
    };
  }

  async create(actor: AuthenticatedUser, dto: CreateRoomDto) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const department = await tx.department.findFirst({
        where: { id: dto.departmentId, deletedAt: null, isActive: true },
        select: { id: true },
      });
      if (!department) {
        throw AppException.unprocessable(
          "DEPARTMENT_NOT_ACTIVE",
          "The department does not exist or is not active",
        );
      }

      const clash = await tx.room.findFirst({ where: { code: dto.code }, select: { id: true } });
      if (clash) throw AppException.conflict("ROOM_CODE_TAKEN", "A room with this code already exists");

      const created = await tx.room.create({
        data: {
          code: dto.code,
          name: dto.name,
          departmentId: dto.departmentId,
          type: dto.type,
          floor: dto.floor ?? null,
          capacity: dto.capacity ?? 1,
          dailyRate: new Prisma.Decimal(dto.dailyRate ?? 0),
          status: dto.status ?? RoomStatus.AVAILABLE,
          isActive: dto.isActive ?? true,
        },
        select: ROOM_SELECT,
      });

      await syncRoomBeds(tx, created.id, created.capacity);

      await this.audit.record(
        {
          actor,
          action: "rooms.create",
          resourceType: "rooms",
          resourceId: created.id,
          after: serialiseRoom(created),
        },
        tx,
      );

      return serialiseRoom(created);
    });
  }

  async update(actor: AuthenticatedUser, id: string, dto: UpdateRoomDto) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      if (dto.capacity !== undefined) {
        const occupied = await tx.bed.count({
          where: { roomId: id, status: BedStatus.OCCUPIED, isActive: true },
        });
        if (dto.capacity < occupied) {
          throw AppException.unprocessable(
            "CAPACITY_BELOW_OCCUPANCY",
            `Capacity cannot be lower than the number of occupied beds (${occupied})`,
          );
        }
      }
      const before = await tx.room.findFirst({ where: { id, deletedAt: null }, select: ROOM_SELECT });
      if (!before) throw AppException.notFound("Room");

      if (dto.code && dto.code !== before.code) {
        const clash = await tx.room.findFirst({
          where: { code: dto.code, id: { not: id } },
          select: { id: true },
        });
        if (clash) throw AppException.conflict("ROOM_CODE_TAKEN", "A room with this code already exists");
      }
      if (dto.capacity !== undefined && dto.capacity < before.occupiedBeds) {
        throw AppException.unprocessable(
          "CAPACITY_BELOW_OCCUPANCY",
          `Capacity cannot be lower than the current occupancy (${before.occupiedBeds})`,
        );
      }

      const after = await tx.room.update({
        where: { id },
        data: {
          code: dto.code,
          name: dto.name,
          departmentId: dto.departmentId,
          type: dto.type,
          floor: dto.floor,
          capacity: dto.capacity,
          dailyRate: dto.dailyRate === undefined ? undefined : new Prisma.Decimal(dto.dailyRate),
          status: dto.status,
          isActive: dto.isActive,
        },
        select: ROOM_SELECT,
      });

      if (dto.capacity !== undefined && dto.capacity !== before.capacity) {
        await syncRoomBeds(tx, id, dto.capacity);
      }

      await this.audit.record(
        {
          actor,
          action: "rooms.update",
          resourceType: "rooms",
          resourceId: id,
          before: serialiseRoom(before),
          after: serialiseRoom(after),
        },
        tx,
      );

      return serialiseRoom(after);
    });
  }

  /** Soft delete. A room with beds in use must be freed first. */
  async archive(actor: AuthenticatedUser, id: string): Promise<void> {
    await this.prisma.withRlsContext(actor.id, async (tx) => {
      const before = await tx.room.findFirst({ where: { id, deletedAt: null }, select: ROOM_SELECT });
      if (!before) throw AppException.notFound("Room");
      if (before.occupiedBeds > 0) {
        throw AppException.conflict("ROOM_OCCUPIED", "Discharge or transfer the patients in this room first");
      }

      const after = await tx.room.update({
        where: { id },
        data: { isActive: false, deletedAt: new Date(), status: RoomStatus.MAINTENANCE },
        select: ROOM_SELECT,
      });

      await this.audit.record(
        {
          actor,
          action: "rooms.archive",
          resourceType: "rooms",
          resourceId: id,
          before: serialiseRoom(before),
          after: serialiseRoom(after),
        },
        tx,
      );
    });
  }
}

/**
 * Keeps one bed row per capacity slot (`B1..Bn`). Called inside the room
 * transaction, so a room never exists without its beds.
 */
async function syncRoomBeds(
  tx: Prisma.TransactionClient,
  roomId: string,
  capacity: number,
): Promise<void> {
  const existing = await tx.bed.findMany({
    where: { roomId },
    orderBy: { bedCode: "asc" },
  });
  const keep = new Set(Array.from({ length: capacity }, (_, index) => `B${index + 1}`));

  const occupiedToRemove = existing.filter(
    (bed) => bed.isActive && !keep.has(bed.bedCode) && bed.status === BedStatus.OCCUPIED,
  );
  if (occupiedToRemove.length > 0) {
    throw AppException.unprocessable(
      "CAPACITY_BELOW_OCCUPANCY",
      "A bed above the new capacity is occupied. Transfer or discharge that patient first.",
    );
  }

  for (const bed of existing) {
    if (bed.isActive && !keep.has(bed.bedCode)) {
      await tx.bed.update({ where: { id: bed.id }, data: { isActive: false } });
    }
  }

  const byCode = new Map(existing.map((bed) => [bed.bedCode, bed]));
  for (const bedCode of keep) {
    const bed = byCode.get(bedCode);
    if (!bed) {
      await tx.bed.create({ data: { roomId, bedCode } });
    } else if (!bed.isActive) {
      await tx.bed.update({ where: { id: bed.id }, data: { isActive: true } });
    }
  }
}

/** Money leaves the API as a string so no cents are lost in JSON. */
function serialiseRoom<T extends RoomRow & { department?: unknown }>(room: T) {
  return { ...room, dailyRate: room.dailyRate.toFixed(2) };
}
