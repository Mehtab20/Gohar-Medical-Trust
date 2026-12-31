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
import { InventoryCategory, InventoryTransactionType, Prisma } from "@prisma/client";
import { Type } from "class-transformer";
import {
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from "class-validator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { RequirePermissions } from "../../common/decorators/require-permissions.decorator";
import type { AuthenticatedUser } from "../../common/types/authenticated-user";
import { AppException } from "../../common/errors/app.exception";
import { clean, makeNumber, money, parseDateTime, uniqueTarget } from "../../common/clinical.utils";
import { PrismaService } from "../../database/prisma.service";
import { AuditModule } from "../audit/audit.module";
import { AuditService } from "../audit/audit.service";

export class ListItemsQuery {
  @IsOptional() @IsEnum(InventoryCategory) category?: InventoryCategory;
  @IsOptional() @IsString() @MaxLength(100) search?: string;
  @IsOptional() @IsString() stock?: "low" | "out" | "all";
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
}

export class CreateItemDto {
  @IsOptional() @IsString() @MaxLength(40) code?: string;
  @IsString() @MinLength(2) @MaxLength(160) name!: string;
  @IsOptional() @IsEnum(InventoryCategory) category?: InventoryCategory;
  @IsOptional() @IsString() @MaxLength(40) unit?: string;
  @IsOptional() @IsInt() @Min(0) @Max(10_000_000) quantityOnHand?: number;
  @IsOptional() @IsInt() @Min(0) @Max(10_000_000) reorderLevel?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(100_000_000) unitPrice?: number;
  @IsOptional() @IsUUID() supplierId?: string;
  @IsOptional() @IsString() expiryDate?: string;
  @IsOptional() @IsString() @MaxLength(120) location?: string;
  @IsOptional() @IsString() @MaxLength(1000) notes?: string;
}

export class UpdateItemDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(160) name?: string;
  @IsOptional() @IsEnum(InventoryCategory) category?: InventoryCategory;
  @IsOptional() @IsString() @MaxLength(40) unit?: string;
  @IsOptional() @IsInt() @Min(0) @Max(10_000_000) reorderLevel?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(100_000_000) unitPrice?: number;
  @IsOptional() @IsUUID() supplierId?: string;
  @IsOptional() @IsString() expiryDate?: string;
  @IsOptional() @IsString() @MaxLength(120) location?: string;
  @IsOptional() @IsString() @MaxLength(1000) notes?: string;
}

export class StockMovementDto {
  @IsEnum(InventoryTransactionType) type!: InventoryTransactionType;
  @IsInt() @Min(0) @Max(10_000_000) quantity!: number;
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
}

export class CreateSupplierDto {
  @IsString() @MinLength(2) @MaxLength(160) name!: string;
  @IsOptional() @IsString() @MaxLength(120) contactPerson?: string;
  @IsOptional() @IsString() @MaxLength(40) phone?: string;
  @IsOptional() @IsString() @MaxLength(160) email?: string;
  @IsOptional() @IsString() @MaxLength(300) address?: string;
}

export class UpdateSupplierDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(160) name?: string;
  @IsOptional() @IsString() @MaxLength(120) contactPerson?: string;
  @IsOptional() @IsString() @MaxLength(40) phone?: string;
  @IsOptional() @IsString() @MaxLength(160) email?: string;
  @IsOptional() @IsString() @MaxLength(300) address?: string;
  @IsOptional() isActive?: boolean;
}

const ITEM_INCLUDE = { supplier: { select: { id: true, name: true } } } satisfies Prisma.InventoryItemInclude;
const DETAIL_INCLUDE = {
  ...ITEM_INCLUDE,
  transactions: {
    orderBy: { createdAt: "desc" as const },
    take: 100,
    include: { performedBy: { select: { id: true, fullName: true } } },
  },
} satisfies Prisma.InventoryItemInclude;

function serialiseItem<T extends Record<string, unknown>>(item: T) {
  const result: Record<string, unknown> = { ...item };
  if (item.unitPrice !== undefined) result.unitPrice = money(item.unitPrice as Prisma.Decimal);
  return result;
}

@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async listItems(actor: AuthenticatedUser, q: ListItemsQuery) {
    const where: Prisma.InventoryItemWhereInput = {
      ...(q.category ? { category: q.category } : {}),
      ...(q.search
        ? {
            OR: [
              { code: { contains: q.search, mode: "insensitive" } },
              { name: { contains: q.search, mode: "insensitive" } },
            ],
          }
        : {}),
    };
    const page = q.page ?? 1;
    const pageSize = q.pageSize ?? 25;
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const rows = await tx.inventoryItem.findMany({
        where,
        orderBy: { name: "asc" },
        include: ITEM_INCLUDE,
      });
      const filtered = rows.filter((row) => {
        if (q.stock === "out") return row.quantityOnHand === 0;
        if (q.stock === "low") return row.quantityOnHand > 0 && row.quantityOnHand <= row.reorderLevel;
        return true;
      });
      const total = filtered.length;
      const items = filtered.slice((page - 1) * pageSize, page * pageSize).map(serialiseItem);
      return { items, total, page, pageSize };
    });
  }

  async overview(actor: AuthenticatedUser) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const items = await tx.inventoryItem.findMany({
        select: { quantityOnHand: true, reorderLevel: true, unitPrice: true },
      });
      const lowStock = items.filter((row) => row.quantityOnHand > 0 && row.quantityOnHand <= row.reorderLevel).length;
      const outOfStock = items.filter((row) => row.quantityOnHand === 0).length;
      const stockValue = items.reduce(
        (sum, row) => sum.plus(row.unitPrice.mul(row.quantityOnHand)),
        new Prisma.Decimal(0),
      );
      return {
        totalItems: items.length,
        lowStock,
        outOfStock,
        inStock: items.length - outOfStock,
        stockValue: money(stockValue),
      };
    });
  }

  async getItem(actor: AuthenticatedUser, id: string) {
    const row = await this.prisma.withRlsContext(actor.id, (tx) =>
      tx.inventoryItem.findUnique({ where: { id }, include: DETAIL_INCLUDE }),
    );
    if (!row) throw AppException.notFound("Inventory item");
    const serialised = serialiseItem(row);
    serialised.transactions = row.transactions.map((entry) => ({ ...entry }));
    return serialised;
  }

  async createItem(actor: AuthenticatedUser, dto: CreateItemDto) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      if (dto.supplierId) {
        const supplier = await tx.supplier.findFirst({ where: { id: dto.supplierId, isActive: true }, select: { id: true } });
        if (!supplier) throw AppException.unprocessable("SUPPLIER_NOT_FOUND", "The supplier was not found");
      }
      let created: { id: string } | null = null;
      for (let attempt = 0; attempt < 6; attempt += 1) {
        try {
          created = await tx.inventoryItem.create({
            data: {
              code: dto.code?.trim().toUpperCase() || makeNumber("ITM"),
              name: dto.name.trim(),
              category: dto.category ?? InventoryCategory.GENERAL,
              unit: dto.unit?.trim() || "unit",
              quantityOnHand: dto.quantityOnHand ?? 0,
              reorderLevel: dto.reorderLevel ?? 10,
              unitPrice: new Prisma.Decimal(dto.unitPrice ?? 0),
              supplierId: dto.supplierId ?? null,
              expiryDate: dto.expiryDate ? parseDateTime(dto.expiryDate, "expiry date") : null,
              location: clean(dto.location),
              notes: clean(dto.notes),
            },
            select: { id: true },
          });
          break;
        } catch (error) {
          const target = uniqueTarget(error);
          if ((target.includes("code") || target.includes("legacy")) && attempt < 5) continue;
          if (target.includes("code")) throw AppException.conflict("ITEM_CODE_TAKEN", "An item with this code already exists");
          throw error;
        }
      }
      if (!created) throw AppException.conflict("ITEM_CODE_FAILED", "Could not make an item code. Try again.");
      if ((dto.quantityOnHand ?? 0) > 0) {
        await tx.inventoryTransaction.create({
          data: {
            itemId: created.id,
            type: InventoryTransactionType.IN,
            quantity: dto.quantityOnHand ?? 0,
            balanceAfter: dto.quantityOnHand ?? 0,
            reason: "Opening stock",
            performedById: actor.id,
          },
        });
      }
      const after = serialiseItem(await tx.inventoryItem.findUniqueOrThrow({ where: { id: created.id }, include: ITEM_INCLUDE }));
      await this.audit.record(
        { actor, action: "inventory.create_item", resourceType: "inventory_items", resourceId: created.id, after },
        tx,
      );
      return after;
    });
  }

  async updateItem(actor: AuthenticatedUser, id: string, dto: UpdateItemDto) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const before = await tx.inventoryItem.findUnique({ where: { id }, include: ITEM_INCLUDE });
      if (!before) throw AppException.notFound("Inventory item");
      if (dto.supplierId) {
        const supplier = await tx.supplier.findFirst({ where: { id: dto.supplierId, isActive: true }, select: { id: true } });
        if (!supplier) throw AppException.unprocessable("SUPPLIER_NOT_FOUND", "The supplier was not found");
      }
      const after = await tx.inventoryItem.update({
        where: { id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.category !== undefined ? { category: dto.category } : {}),
          ...(dto.unit !== undefined ? { unit: dto.unit.trim() || "unit" } : {}),
          ...(dto.reorderLevel !== undefined ? { reorderLevel: dto.reorderLevel } : {}),
          ...(dto.unitPrice !== undefined ? { unitPrice: new Prisma.Decimal(dto.unitPrice) } : {}),
          ...(dto.supplierId !== undefined ? { supplierId: dto.supplierId || null } : {}),
          ...(dto.expiryDate !== undefined
            ? { expiryDate: dto.expiryDate ? parseDateTime(dto.expiryDate, "expiry date") : null }
            : {}),
          ...(dto.location !== undefined ? { location: clean(dto.location) } : {}),
          ...(dto.notes !== undefined ? { notes: clean(dto.notes) } : {}),
        },
        include: ITEM_INCLUDE,
      });
      await this.audit.record(
        {
          actor,
          action: "inventory.update_item",
          resourceType: "inventory_items",
          resourceId: id,
          before: serialiseItem(before),
          after: serialiseItem(after),
        },
        tx,
      );
      return serialiseItem(after);
    });
  }

  async moveStock(actor: AuthenticatedUser, id: string, dto: StockMovementDto) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      await tx.$queryRaw`SELECT id FROM inventory_items WHERE id = ${id}::uuid FOR UPDATE`;
      const before = await tx.inventoryItem.findUnique({ where: { id }, include: ITEM_INCLUDE });
      if (!before) throw AppException.notFound("Inventory item");

      let balanceAfter: number;
      let quantity: number;
      if (dto.type === InventoryTransactionType.IN) {
        if (dto.quantity <= 0) throw AppException.unprocessable("QUANTITY_INVALID", "Stock in quantity must be more than zero");
        balanceAfter = before.quantityOnHand + dto.quantity;
        quantity = dto.quantity;
      } else if (dto.type === InventoryTransactionType.OUT) {
        if (dto.quantity <= 0) throw AppException.unprocessable("QUANTITY_INVALID", "Stock out quantity must be more than zero");
        if (dto.quantity > before.quantityOnHand) {
          throw AppException.conflict("INSUFFICIENT_STOCK", `Only ${before.quantityOnHand} ${before.unit} in stock`);
        }
        balanceAfter = before.quantityOnHand - dto.quantity;
        quantity = dto.quantity;
      } else {
        if (dto.quantity < 0) throw AppException.unprocessable("QUANTITY_INVALID", "Stock count cannot be negative");
        balanceAfter = dto.quantity;
        quantity = dto.quantity - before.quantityOnHand;
      }

      await tx.inventoryItem.update({
        where: { id },
        data: { quantityOnHand: balanceAfter },
      });
      await tx.inventoryTransaction.create({
        data: {
          itemId: id,
          type: dto.type,
          quantity,
          balanceAfter,
          reason: clean(dto.reason),
          performedById: actor.id,
        },
      });
      const after = serialiseItem(await tx.inventoryItem.findUniqueOrThrow({ where: { id }, include: ITEM_INCLUDE }));
      await this.audit.record(
        {
          actor,
          action: "inventory.move_stock",
          resourceType: "inventory_items",
          resourceId: id,
          before: serialiseItem(before),
          after,
          metadata: { type: dto.type, quantity, balanceAfter, reason: clean(dto.reason) },
        },
        tx,
      );
      return after;
    });
  }

  async listSuppliers(actor: AuthenticatedUser) {
    return this.prisma.withRlsContext(actor.id, (tx) =>
      tx.supplier.findMany({
        orderBy: { name: "asc" },
        include: { _count: { select: { items: true } } },
      }),
    );
  }

  async createSupplier(actor: AuthenticatedUser, dto: CreateSupplierDto) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      try {
        const created = await tx.supplier.create({
          data: {
            name: dto.name.trim(),
            contactPerson: clean(dto.contactPerson),
            phone: clean(dto.phone),
            email: clean(dto.email),
            address: clean(dto.address),
          },
        });
        await this.audit.record(
          { actor, action: "inventory.create_supplier", resourceType: "suppliers", resourceId: created.id, after: created },
          tx,
        );
        return created;
      } catch (error) {
        if (uniqueTarget(error).includes("name")) {
          throw AppException.conflict("SUPPLIER_EXISTS", "A supplier with this name already exists");
        }
        throw error;
      }
    });
  }

  async updateSupplier(actor: AuthenticatedUser, id: string, dto: UpdateSupplierDto) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const before = await tx.supplier.findUnique({ where: { id } });
      if (!before) throw AppException.notFound("Supplier");
      try {
        const after = await tx.supplier.update({
          where: { id },
          data: {
            ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
            ...(dto.contactPerson !== undefined ? { contactPerson: clean(dto.contactPerson) } : {}),
            ...(dto.phone !== undefined ? { phone: clean(dto.phone) } : {}),
            ...(dto.email !== undefined ? { email: clean(dto.email) } : {}),
            ...(dto.address !== undefined ? { address: clean(dto.address) } : {}),
            ...(dto.isActive !== undefined ? { isActive: Boolean(dto.isActive) } : {}),
          },
        });
        await this.audit.record(
          { actor, action: "inventory.update_supplier", resourceType: "suppliers", resourceId: id, before, after },
          tx,
        );
        return after;
      } catch (error) {
        if (uniqueTarget(error).includes("name")) {
          throw AppException.conflict("SUPPLIER_EXISTS", "A supplier with this name already exists");
        }
        throw error;
      }
    });
  }
}

@ApiTags("inventory")
@ApiBearerAuth()
@Controller("inventory")
export class InventoryController {
  constructor(private readonly service: InventoryService) {}

  @Get("overview")
  @RequirePermissions("inventory.view")
  @ApiOperation({ summary: "Stock counters" })
  overview(@CurrentUser() user: AuthenticatedUser) {
    return this.service.overview(user);
  }

  @Get("items")
  @RequirePermissions("inventory.view")
  @ApiOperation({ summary: "List inventory items" })
  listItems(@CurrentUser() user: AuthenticatedUser, @Query() query: ListItemsQuery) {
    return this.service.listItems(user, { ...query, search: query.search?.trim() || undefined });
  }

  @Get("items/:id")
  @RequirePermissions("inventory.view")
  @ApiOperation({ summary: "One inventory item with its stock ledger" })
  getItem(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.service.getItem(user, id);
  }

  @Post("items")
  @RequirePermissions("inventory.manage_items")
  @ApiOperation({ summary: "Create an inventory item" })
  createItem(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateItemDto) {
    return this.service.createItem(user, dto);
  }

  @Patch("items/:id")
  @RequirePermissions("inventory.manage_items")
  @ApiOperation({ summary: "Update an inventory item" })
  updateItem(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateItemDto,
  ) {
    return this.service.updateItem(user, id, dto);
  }

  @Post("items/:id/transactions")
  @RequirePermissions("inventory.move_stock")
  @ApiOperation({ summary: "Record stock in, stock out or a stock count" })
  moveStock(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: StockMovementDto,
  ) {
    return this.service.moveStock(user, id, dto);
  }

  @Get("suppliers")
  @RequirePermissions("inventory.view")
  @ApiOperation({ summary: "List suppliers" })
  listSuppliers(@CurrentUser() user: AuthenticatedUser) {
    return this.service.listSuppliers(user);
  }

  @Post("suppliers")
  @RequirePermissions("inventory.manage_suppliers")
  @ApiOperation({ summary: "Create a supplier" })
  createSupplier(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateSupplierDto) {
    return this.service.createSupplier(user, dto);
  }

  @Patch("suppliers/:id")
  @RequirePermissions("inventory.manage_suppliers")
  @ApiOperation({ summary: "Update a supplier" })
  updateSupplier(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateSupplierDto,
  ) {
    return this.service.updateSupplier(user, id, dto);
  }
}

@Module({
  imports: [AuditModule],
  controllers: [InventoryController],
  providers: [InventoryService],
})
export class InventoryModule {}
