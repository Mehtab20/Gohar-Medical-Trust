import {
  Body,
  Controller,
  Get,
  Injectable,
  Module,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  InventoryTransactionType,
  Prisma,
  PurchaseOrderStatus,
} from "@prisma/client";
import { Type } from "class-transformer";
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { RequirePermissions } from "../../common/decorators/require-permissions.decorator";
import type { AuthenticatedUser } from "../../common/types/authenticated-user";
import { AppException } from "../../common/errors/app.exception";
import { clean, makeNumber, money, uniqueTarget } from "../../common/clinical.utils";
import { PrismaService } from "../../database/prisma.service";
import { AuditModule } from "../audit/audit.module";
import { AuditService } from "../audit/audit.service";

export class ListOrdersQuery {
  @IsOptional() @IsEnum(PurchaseOrderStatus) status?: PurchaseOrderStatus;
  @IsOptional() @IsString() @MaxLength(100) search?: string;
}

export class PurchaseOrderLineDto {
  @IsUUID() itemId!: string;
  @IsInt() @Min(1) @Max(10_000_000) quantity!: number;
  @IsNumber() @Min(0) @Max(100_000_000) unitCost!: number;
}

export class CreatePurchaseOrderDto {
  @IsUUID() supplierId!: string;
  @IsOptional() @IsDateString() expectedDate?: string;
  @IsOptional() @IsString() @MaxLength(1000) notes?: string;
  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => PurchaseOrderLineDto) items!: PurchaseOrderLineDto[];
}

export class UpdatePurchaseOrderDto {
  @IsOptional() @IsUUID() supplierId?: string;
  @IsOptional() @IsDateString() expectedDate?: string;
  @IsOptional() @IsString() @MaxLength(1000) notes?: string;
  @IsOptional() @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => PurchaseOrderLineDto) items?: PurchaseOrderLineDto[];
}

const ORDER_INCLUDE = {
  supplier: { select: { id: true, name: true } },
  createdBy: { select: { id: true, fullName: true } },
  items: {
    orderBy: { createdAt: "asc" as const },
    include: { item: { select: { id: true, code: true, name: true, unit: true } } },
  },
} satisfies Prisma.PurchaseOrderInclude;

type OrderWithRelations = Prisma.PurchaseOrderGetPayload<{ include: typeof ORDER_INCLUDE }>;

function serialiseOrder(order: OrderWithRelations) {
  const items = order.items.map((line) => ({
    ...line,
    unitCost: money(line.unitCost),
    lineTotal: money(line.unitCost.mul(line.quantity)),
  }));
  const total = order.items.reduce(
    (sum, line) => sum.plus(line.unitCost.mul(line.quantity)),
    new Prisma.Decimal(0),
  );
  return { ...order, total: money(total), items };
}

@Injectable()
export class ProcurementService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private validateLines(lines: PurchaseOrderLineDto[]) {
    const seen = new Set<string>();
    for (const line of lines) {
      if (seen.has(line.itemId)) {
        throw AppException.unprocessable("DUPLICATE_ITEM", "Each inventory item can appear only once per order");
      }
      seen.add(line.itemId);
    }
  }

  async overview(actor: AuthenticatedUser) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const orders = await tx.purchaseOrder.findMany({
        select: { status: true, items: { select: { quantity: true, unitCost: true } } },
      });
      const count = (status: PurchaseOrderStatus) => orders.filter((o) => o.status === status).length;
      const openValue = orders
        .filter((o) => o.status === PurchaseOrderStatus.DRAFT || o.status === PurchaseOrderStatus.ORDERED)
        .reduce(
          (sum, o) => sum.plus(o.items.reduce((s, l) => s.plus(l.unitCost.mul(l.quantity)), new Prisma.Decimal(0))),
          new Prisma.Decimal(0),
        );
      return {
        totalOrders: orders.length,
        draftOrders: count(PurchaseOrderStatus.DRAFT),
        orderedOrders: count(PurchaseOrderStatus.ORDERED),
        receivedOrders: count(PurchaseOrderStatus.RECEIVED),
        cancelledOrders: count(PurchaseOrderStatus.CANCELLED),
        openValue: money(openValue),
      };
    });
  }

  async list(actor: AuthenticatedUser, q: ListOrdersQuery) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const rows = await tx.purchaseOrder.findMany({
        where: {
          ...(q.status ? { status: q.status } : {}),
          ...(q.search
            ? {
                OR: [
                  { orderNumber: { contains: q.search, mode: "insensitive" } },
                  { supplier: { name: { contains: q.search, mode: "insensitive" } } },
                ],
              }
            : {}),
        },
        orderBy: { createdAt: "desc" },
        take: 100,
        include: ORDER_INCLUDE,
      });
      return rows.map(serialiseOrder);
    });
  }

  async get(actor: AuthenticatedUser, id: string) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const order = await tx.purchaseOrder.findUnique({ where: { id }, include: ORDER_INCLUDE });
      if (!order) throw AppException.notFound("Purchase order");
      return serialiseOrder(order);
    });
  }

  async create(actor: AuthenticatedUser, dto: CreatePurchaseOrderDto) {
    this.validateLines(dto.items);
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const supplier = await tx.supplier.findFirst({ where: { id: dto.supplierId, isActive: true }, select: { id: true } });
      if (!supplier) throw AppException.unprocessable("SUPPLIER_NOT_FOUND", "The supplier was not found");
      const itemIds = dto.items.map((line) => line.itemId);
      const found = await tx.inventoryItem.findMany({ where: { id: { in: itemIds } }, select: { id: true } });
      if (found.length !== itemIds.length) {
        throw AppException.unprocessable("ITEM_NOT_FOUND", "One or more inventory items were not found");
      }

      let createdId: string | null = null;
      for (let attempt = 0; attempt < 6; attempt += 1) {
        try {
          const created = await tx.purchaseOrder.create({
            data: {
              orderNumber: makeNumber("PO"),
              supplierId: dto.supplierId,
              expectedDate: dto.expectedDate ? new Date(dto.expectedDate) : null,
              notes: clean(dto.notes),
              createdById: actor.id,
              items: {
                create: dto.items.map((line) => ({
                  itemId: line.itemId,
                  quantity: line.quantity,
                  unitCost: new Prisma.Decimal(line.unitCost),
                })),
              },
            },
            select: { id: true },
          });
          createdId = created.id;
          break;
        } catch (error) {
          if (uniqueTarget(error).includes("order_number") && attempt < 5) continue;
          throw error;
        }
      }
      if (!createdId) throw AppException.conflict("ORDER_NUMBER_FAILED", "Could not make an order number. Try again.");
      const order = await tx.purchaseOrder.findUniqueOrThrow({ where: { id: createdId }, include: ORDER_INCLUDE });
      const after = serialiseOrder(order);
      await this.audit.record({ actor, action: "procurement.create_order", resourceType: "purchase_orders", resourceId: createdId, after }, tx);
      return after;
    });
  }

  async update(actor: AuthenticatedUser, id: string, dto: UpdatePurchaseOrderDto) {
    if (dto.items) this.validateLines(dto.items);
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const before = await tx.purchaseOrder.findUnique({ where: { id }, include: ORDER_INCLUDE });
      if (!before) throw AppException.notFound("Purchase order");
      if (before.status !== PurchaseOrderStatus.DRAFT) {
        throw AppException.conflict("ORDER_LOCKED", "Only draft purchase orders can be edited");
      }
      if (dto.supplierId) {
        const supplier = await tx.supplier.findFirst({ where: { id: dto.supplierId, isActive: true }, select: { id: true } });
        if (!supplier) throw AppException.unprocessable("SUPPLIER_NOT_FOUND", "The supplier was not found");
      }
      if (dto.items) {
        const itemIds = dto.items.map((line) => line.itemId);
        const found = await tx.inventoryItem.findMany({ where: { id: { in: itemIds } }, select: { id: true } });
        if (found.length !== itemIds.length) {
          throw AppException.unprocessable("ITEM_NOT_FOUND", "One or more inventory items were not found");
        }
        await tx.purchaseOrderItem.deleteMany({ where: { purchaseOrderId: id } });
        await tx.purchaseOrderItem.createMany({
          data: dto.items.map((line) => ({
            purchaseOrderId: id,
            itemId: line.itemId,
            quantity: line.quantity,
            unitCost: new Prisma.Decimal(line.unitCost),
          })),
        });
      }
      await tx.purchaseOrder.update({
        where: { id },
        data: {
          ...(dto.supplierId !== undefined ? { supplierId: dto.supplierId } : {}),
          ...(dto.expectedDate !== undefined ? { expectedDate: dto.expectedDate ? new Date(dto.expectedDate) : null } : {}),
          ...(dto.notes !== undefined ? { notes: clean(dto.notes) } : {}),
        },
      });
      const afterRow = await tx.purchaseOrder.findUniqueOrThrow({ where: { id }, include: ORDER_INCLUDE });
      const after = serialiseOrder(afterRow);
      await this.audit.record(
        { actor, action: "procurement.update_order", resourceType: "purchase_orders", resourceId: id, before: serialiseOrder(before), after },
        tx,
      );
      return after;
    });
  }

  async markOrdered(actor: AuthenticatedUser, id: string) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const before = await tx.purchaseOrder.findUnique({ where: { id }, include: ORDER_INCLUDE });
      if (!before) throw AppException.notFound("Purchase order");
      if (before.status !== PurchaseOrderStatus.DRAFT) {
        throw AppException.conflict("INVALID_STATE", "Only draft purchase orders can be sent to the supplier");
      }
      await tx.purchaseOrder.update({ where: { id }, data: { status: PurchaseOrderStatus.ORDERED, orderedAt: new Date() } });
      const afterRow = await tx.purchaseOrder.findUniqueOrThrow({ where: { id }, include: ORDER_INCLUDE });
      const after = serialiseOrder(afterRow);
      await this.audit.record(
        { actor, action: "procurement.order", resourceType: "purchase_orders", resourceId: id, before: serialiseOrder(before), after },
        tx,
      );
      return after;
    });
  }

  async cancel(actor: AuthenticatedUser, id: string) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const before = await tx.purchaseOrder.findUnique({ where: { id }, include: ORDER_INCLUDE });
      if (!before) throw AppException.notFound("Purchase order");
      if (before.status !== PurchaseOrderStatus.DRAFT && before.status !== PurchaseOrderStatus.ORDERED) {
        throw AppException.conflict("INVALID_STATE", "Only draft or ordered purchase orders can be cancelled");
      }
      await tx.purchaseOrder.update({ where: { id }, data: { status: PurchaseOrderStatus.CANCELLED } });
      const afterRow = await tx.purchaseOrder.findUniqueOrThrow({ where: { id }, include: ORDER_INCLUDE });
      const after = serialiseOrder(afterRow);
      await this.audit.record(
        { actor, action: "procurement.cancel_order", resourceType: "purchase_orders", resourceId: id, before: serialiseOrder(before), after },
        tx,
      );
      return after;
    });
  }

  /** Receives all order lines into stock, adds stock-ledger entries and closes the order. */
  async receive(actor: AuthenticatedUser, id: string) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const before = await tx.purchaseOrder.findUnique({ where: { id }, include: ORDER_INCLUDE });
      if (!before) throw AppException.notFound("Purchase order");
      if (before.status !== PurchaseOrderStatus.ORDERED) {
        throw AppException.conflict("INVALID_STATE", "Only ordered purchase orders can be received");
      }
      for (const line of before.items) {
        // Lock the stock row so two receipts cannot overwrite each other.
        await tx.$queryRaw`SELECT id FROM inventory_items WHERE id = ${line.itemId}::uuid FOR UPDATE`;
        const item = await tx.inventoryItem.findUnique({ where: { id: line.itemId } });
        if (!item) throw AppException.unprocessable("ITEM_NOT_FOUND", "An inventory item on this order no longer exists");
        const balanceAfter = item.quantityOnHand + line.quantity;
        await tx.inventoryItem.update({ where: { id: line.itemId }, data: { quantityOnHand: balanceAfter } });
        await tx.inventoryTransaction.create({
          data: {
            itemId: line.itemId,
            type: InventoryTransactionType.IN,
            quantity: line.quantity,
            balanceAfter,
            reason: `Purchase order ${before.orderNumber}`,
            performedById: actor.id,
          },
        });
        await tx.purchaseOrderItem.update({ where: { id: line.id }, data: { receivedQuantity: line.quantity } });
      }
      await tx.purchaseOrder.update({ where: { id }, data: { status: PurchaseOrderStatus.RECEIVED, receivedAt: new Date() } });
      const afterRow = await tx.purchaseOrder.findUniqueOrThrow({ where: { id }, include: ORDER_INCLUDE });
      const after = serialiseOrder(afterRow);
      await this.audit.record(
        { actor, action: "procurement.receive_order", resourceType: "purchase_orders", resourceId: id, before: serialiseOrder(before), after },
        tx,
      );
      return after;
    });
  }
}

@ApiTags("procurement")
@ApiBearerAuth()
@Controller("procurement")
export class ProcurementController {
  constructor(private readonly service: ProcurementService) {}

  @Get("overview")
  @RequirePermissions("procurement.view")
  @ApiOperation({ summary: "Purchase order counters" })
  overview(@CurrentUser() user: AuthenticatedUser) {
    return this.service.overview(user);
  }

  @Get("orders")
  @RequirePermissions("procurement.view")
  @ApiOperation({ summary: "List purchase orders" })
  list(@CurrentUser() user: AuthenticatedUser, @Query() query: ListOrdersQuery) {
    return this.service.list(user, { ...query, search: query.search?.trim() || undefined });
  }

  @Get("orders/:id")
  @RequirePermissions("procurement.view")
  @ApiOperation({ summary: "One purchase order with its lines" })
  get(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.service.get(user, id);
  }

  @Post("orders")
  @RequirePermissions("procurement.manage")
  @ApiOperation({ summary: "Create a draft purchase order" })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreatePurchaseOrderDto) {
    return this.service.create(user, dto);
  }

  @Patch("orders/:id")
  @RequirePermissions("procurement.manage")
  @ApiOperation({ summary: "Edit a draft purchase order" })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: UpdatePurchaseOrderDto,
  ) {
    return this.service.update(user, id, dto);
  }

  @Post("orders/:id/order")
  @RequirePermissions("procurement.manage")
  @ApiOperation({ summary: "Mark a draft purchase order as ordered" })
  markOrdered(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.service.markOrdered(user, id);
  }

  @Post("orders/:id/cancel")
  @RequirePermissions("procurement.manage")
  @ApiOperation({ summary: "Cancel a draft or ordered purchase order" })
  cancel(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.service.cancel(user, id);
  }

  @Post("orders/:id/receive")
  @RequirePermissions("procurement.receive")
  @ApiOperation({ summary: "Receive an ordered purchase order into stock" })
  receive(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.service.receive(user, id);
  }
}

@Module({
  imports: [AuditModule],
  controllers: [ProcurementController],
  providers: [ProcurementService],
})
export class ProcurementModule {}
