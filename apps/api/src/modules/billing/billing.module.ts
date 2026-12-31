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
import { InvoiceStatus, PaymentMethod, Prisma } from "@prisma/client";
import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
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
  ValidateNested,
} from "class-validator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { RequirePermissions } from "../../common/decorators/require-permissions.decorator";
import type { AuthenticatedUser } from "../../common/types/authenticated-user";
import { AppException } from "../../common/errors/app.exception";
import { clean, makeNumber, money, parseDateTime, uniqueTarget } from "../../common/clinical.utils";
import { PrismaService } from "../../database/prisma.service";
import { AuditModule } from "../audit/audit.module";
import { AuditService } from "../audit/audit.service";

export class ListInvoicesQuery {
  @IsOptional() @IsEnum(InvoiceStatus) status?: InvoiceStatus;
  @IsOptional() @IsUUID() patientId?: string;
  @IsOptional() @IsString() @MaxLength(100) search?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
}

export class InvoiceItemDto {
  @IsString() @MinLength(2) @MaxLength(200) description!: string;
  @IsInt() @Min(1) @Max(1000) quantity!: number;
  @IsNumber() @Min(0) @Max(100_000_000) unitPrice!: number;
}

export class CreateInvoiceDto {
  @IsUUID() patientId!: string;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => InvoiceItemDto)
  items!: InvoiceItemDto[];
  @IsOptional() @IsNumber() @Min(0) @Max(100_000_000) discount?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(100_000_000) tax?: number;
  @IsOptional() @IsString() dueDate?: string;
  @IsOptional() @IsString() @MaxLength(2000) notes?: string;
  @IsOptional() @IsString() @MaxLength(200) insuranceProvider?: string;
  @IsOptional() @IsString() @MaxLength(120) insuranceClaimNumber?: string;
}

export class RecordPaymentDto {
  @IsNumber() @Min(0.01) @Max(100_000_000) amount!: number;
  @IsEnum(PaymentMethod) method!: PaymentMethod;
  @IsOptional() @IsString() @MaxLength(160) reference?: string;
  @IsOptional() @IsString() @MaxLength(1000) notes?: string;
}

export class CancelInvoiceDto {
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
}

export class RefundInvoiceDto {
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
}

const INCLUDE = {
  patient: {
    select: { id: true, medicalRecordNumber: true, firstName: true, lastName: true, phone: true, gender: true, dateOfBirth: true },
  },
  createdBy: { select: { id: true, fullName: true } },
  items: { orderBy: { createdAt: "asc" as const } },
} satisfies Prisma.InvoiceInclude;

const DETAIL_INCLUDE = {
  ...INCLUDE,
  payments: {
    orderBy: { paidAt: "desc" as const },
    include: { receivedBy: { select: { id: true, fullName: true } } },
  },
} satisfies Prisma.InvoiceInclude;

function serialiseInvoice<T extends Record<string, unknown>>(invoice: T) {
  const result: Record<string, unknown> = { ...invoice };
  for (const key of ["discount", "tax", "subtotal", "totalAmount", "paidAmount"]) {
    if (invoice[key] !== undefined) result[key] = money(invoice[key] as Prisma.Decimal);
  }
  if (Array.isArray(invoice.items)) {
    result.items = (invoice.items as Record<string, unknown>[]).map((item) => ({
      ...item,
      unitPrice: money(item.unitPrice as Prisma.Decimal),
      lineTotal: money(item.lineTotal as Prisma.Decimal),
    }));
  }
  if (Array.isArray(invoice.payments)) {
    result.payments = (invoice.payments as Record<string, unknown>[]).map((payment) => ({
      ...payment,
      amount: money(payment.amount as Prisma.Decimal),
    }));
  }
  return result;
}

@Injectable()
export class BillingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(actor: AuthenticatedUser, q: ListInvoicesQuery) {
    const where: Prisma.InvoiceWhereInput = {
      ...(q.status ? { status: q.status } : {}),
      ...(q.patientId ? { patientId: q.patientId } : {}),
      ...(q.search
        ? {
            OR: [
              { invoiceNumber: { contains: q.search, mode: "insensitive" } },
              { patient: { firstName: { contains: q.search, mode: "insensitive" } } },
              { patient: { lastName: { contains: q.search, mode: "insensitive" } } },
              { patient: { medicalRecordNumber: { contains: q.search, mode: "insensitive" } } },
            ],
          }
        : {}),
    };
    const page = q.page ?? 1;
    const pageSize = q.pageSize ?? 25;
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const [items, total] = await Promise.all([
        tx.invoice.findMany({
          where,
          orderBy: { createdAt: "desc" },
          skip: (page - 1) * pageSize,
          take: pageSize,
          include: INCLUDE,
        }),
        tx.invoice.count({ where }),
      ]);
      return { items: items.map(serialiseInvoice), total, page, pageSize };
    });
  }

  async overview(actor: AuthenticatedUser) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const dayStart = new Date();
      dayStart.setHours(0, 0, 0, 0);
      const [invoices, outstanding, collectedToday] = await Promise.all([
        tx.invoice.findMany({ select: { status: true } }),
        tx.invoice.findMany({
          where: { status: { in: [InvoiceStatus.ISSUED, InvoiceStatus.PARTIAL_PAID, InvoiceStatus.OVERDUE] } },
          select: { totalAmount: true, paidAmount: true },
        }),
        tx.payment.aggregate({ _sum: { amount: true }, where: { paidAt: { gte: dayStart } } }),
      ]);
      const sumOutstanding = outstanding.reduce(
        (sum, row) => sum.plus(row.totalAmount.minus(row.paidAmount)),
        new Prisma.Decimal(0),
      );
      return {
        total: invoices.length,
        draft: invoices.filter((row) => row.status === InvoiceStatus.DRAFT).length,
        issued: invoices.filter((row) => row.status === InvoiceStatus.ISSUED).length,
        partialPaid: invoices.filter((row) => row.status === InvoiceStatus.PARTIAL_PAID).length,
        paid: invoices.filter((row) => row.status === InvoiceStatus.PAID).length,
        cancelled: invoices.filter((row) => row.status === InvoiceStatus.CANCELLED).length,
        refunded: invoices.filter((row) => row.status === InvoiceStatus.REFUNDED).length,
        outstanding: money(sumOutstanding),
        collectedToday: money(collectedToday._sum.amount ?? 0),
      };
    });
  }

  async get(actor: AuthenticatedUser, id: string) {
    const row = await this.prisma.withRlsContext(actor.id, (tx) =>
      tx.invoice.findUnique({ where: { id }, include: DETAIL_INCLUDE }),
    );
    if (!row) throw AppException.notFound("Invoice");
    return serialiseInvoice(row);
  }

  async create(actor: AuthenticatedUser, dto: CreateInvoiceDto) {
    const discount = new Prisma.Decimal(dto.discount ?? 0);
    const tax = new Prisma.Decimal(dto.tax ?? 0);
    const lines = dto.items.map((item) => {
      const unitPrice = new Prisma.Decimal(item.unitPrice);
      const lineTotal = unitPrice.mul(item.quantity);
      return { description: item.description.trim(), quantity: item.quantity, unitPrice, lineTotal };
    });
    const subtotal = lines.reduce((sum, line) => sum.plus(line.lineTotal), new Prisma.Decimal(0));
    const totalAmount = subtotal.minus(discount).plus(tax);
    if (totalAmount.isNegative()) {
      throw AppException.unprocessable("INVOICE_TOTAL_INVALID", "The discount cannot exceed the invoice subtotal plus tax");
    }

    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const patient = await tx.patient.findFirst({ where: { id: dto.patientId, deletedAt: null }, select: { id: true } });
      if (!patient) throw AppException.notFound("Patient");

      let created: { id: string } | null = null;
      for (let attempt = 0; attempt < 6; attempt += 1) {
        try {
          created = await tx.invoice.create({
            data: {
              invoiceNumber: makeNumber("INV"),
              patientId: dto.patientId,
              createdById: actor.id,
              status: InvoiceStatus.DRAFT,
              discount,
              tax,
              subtotal,
              totalAmount,
              paidAmount: new Prisma.Decimal(0),
              dueDate: dto.dueDate ? parseDateTime(dto.dueDate, "due date") : null,
              notes: clean(dto.notes),
              insuranceProvider: clean(dto.insuranceProvider),
              insuranceClaimNumber: clean(dto.insuranceClaimNumber),
              items: {
                create: lines.map((line) => ({
                  description: line.description,
                  quantity: line.quantity,
                  unitPrice: line.unitPrice,
                  lineTotal: line.lineTotal,
                })),
              },
            },
            select: { id: true },
          });
          break;
        } catch (error) {
          if (uniqueTarget(error).includes("invoice_number") && attempt < 5) continue;
          throw error;
        }
      }
      if (!created) throw AppException.conflict("INVOICE_NUMBER_FAILED", "Could not make an invoice number. Try again.");
      const after = serialiseInvoice(
        await tx.invoice.findUniqueOrThrow({ where: { id: created.id }, include: DETAIL_INCLUDE }),
      );
      await this.audit.record(
        { actor, action: "billing.create", resourceType: "invoices", resourceId: created.id, after },
        tx,
      );
      return after;
    });
  }

  async issue(actor: AuthenticatedUser, id: string) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      await tx.$queryRaw`SELECT id FROM invoices WHERE id = ${id}::uuid FOR UPDATE`;
      const before = await tx.invoice.findUnique({ where: { id }, include: DETAIL_INCLUDE });
      if (!before) throw AppException.notFound("Invoice");
      if (before.status !== InvoiceStatus.DRAFT) {
        throw AppException.conflict("INVOICE_STATUS_INVALID", "Only a draft invoice can be issued");
      }
      const after = serialiseInvoice(
        await tx.invoice.update({
          where: { id },
          data: { status: InvoiceStatus.ISSUED },
          include: DETAIL_INCLUDE,
        }),
      );
      await this.audit.record(
        { actor, action: "billing.issue", resourceType: "invoices", resourceId: id, before: serialiseInvoice(before), after },
        tx,
      );
      return after;
    });
  }

  async recordPayment(actor: AuthenticatedUser, id: string, dto: RecordPaymentDto) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      await tx.$queryRaw`SELECT id FROM invoices WHERE id = ${id}::uuid FOR UPDATE`;
      const before = await tx.invoice.findUnique({ where: { id }, include: DETAIL_INCLUDE });
      if (!before) throw AppException.notFound("Invoice");
      if (
        before.status === InvoiceStatus.DRAFT ||
        before.status === InvoiceStatus.CANCELLED ||
        before.status === InvoiceStatus.REFUNDED
      ) {
        throw AppException.conflict("INVOICE_STATUS_INVALID", "This invoice cannot take a payment now");
      }
      const balance = before.totalAmount.minus(before.paidAmount);
      if (balance.lessThanOrEqualTo(0)) {
        throw AppException.conflict("INVOICE_ALREADY_PAID", "This invoice is already paid");
      }
      const amount = new Prisma.Decimal(dto.amount);
      if (amount.greaterThan(balance)) {
        throw AppException.unprocessable(
          "PAYMENT_EXCEEDS_BALANCE",
          `The payment cannot be more than the balance (${money(balance)})`,
        );
      }
      await tx.payment.create({
        data: {
          invoiceId: id,
          amount,
          method: dto.method,
          reference: clean(dto.reference),
          notes: clean(dto.notes),
          receivedById: actor.id,
        },
      });
      const paidAmount = before.paidAmount.plus(amount);
      const status = paidAmount.greaterThanOrEqualTo(before.totalAmount) ? InvoiceStatus.PAID : InvoiceStatus.PARTIAL_PAID;
      const after = serialiseInvoice(
        await tx.invoice.update({ where: { id }, data: { paidAmount, status }, include: DETAIL_INCLUDE }),
      );
      await this.audit.record(
        {
          actor,
          action: "billing.record_payment",
          resourceType: "invoices",
          resourceId: id,
          before: serialiseInvoice(before),
          after,
          metadata: { amount: money(amount), method: dto.method },
        },
        tx,
      );
      return after;
    });
  }

  async cancel(actor: AuthenticatedUser, id: string, dto: CancelInvoiceDto) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      await tx.$queryRaw`SELECT id FROM invoices WHERE id = ${id}::uuid FOR UPDATE`;
      const before = await tx.invoice.findUnique({ where: { id }, include: DETAIL_INCLUDE });
      if (!before) throw AppException.notFound("Invoice");
      if (before.status !== InvoiceStatus.DRAFT && before.status !== InvoiceStatus.ISSUED) {
        throw AppException.conflict("INVOICE_STATUS_INVALID", "Only an unpaid invoice can be cancelled");
      }
      if (before.paidAmount.greaterThan(0)) {
        throw AppException.conflict("INVOICE_HAS_PAYMENTS", "An invoice with payments cannot be cancelled");
      }
      const after = serialiseInvoice(
        await tx.invoice.update({
          where: { id },
          data: {
            status: InvoiceStatus.CANCELLED,
            notes: clean(dto.reason) ? `${before.notes ? `${before.notes}\n` : ""}Cancelled: ${dto.reason}` : before.notes,
          },
          include: DETAIL_INCLUDE,
        }),
      );
      await this.audit.record(
        { actor, action: "billing.cancel", resourceType: "invoices", resourceId: id, before: serialiseInvoice(before), after },
        tx,
      );
      return after;
    });
  }

  async refund(actor: AuthenticatedUser, id: string, dto: RefundInvoiceDto) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      await tx.$queryRaw`SELECT id FROM invoices WHERE id = ${id}::uuid FOR UPDATE`;
      const before = await tx.invoice.findUnique({ where: { id }, include: DETAIL_INCLUDE });
      if (!before) throw AppException.notFound("Invoice");
      if (before.status === InvoiceStatus.CANCELLED || before.status === InvoiceStatus.REFUNDED) {
        throw AppException.conflict("INVOICE_STATUS_INVALID", "This invoice is already closed");
      }
      const after = serialiseInvoice(
        await tx.invoice.update({
          where: { id },
          data: {
            status: InvoiceStatus.REFUNDED,
            notes: clean(dto.reason) ? `${before.notes ? `${before.notes}\n` : ""}Refunded: ${dto.reason}` : before.notes,
          },
          include: DETAIL_INCLUDE,
        }),
      );
      await this.audit.record(
        { actor, action: "billing.refund", resourceType: "invoices", resourceId: id, before: serialiseInvoice(before), after },
        tx,
      );
      return after;
    });
  }
}

@ApiTags("billing")
@ApiBearerAuth()
@Controller("invoices")
export class BillingController {
  constructor(private readonly service: BillingService) {}

  @Get()
  @RequirePermissions("billing.view")
  @ApiOperation({ summary: "List invoices" })
  list(@CurrentUser() user: AuthenticatedUser, @Query() query: ListInvoicesQuery) {
    return this.service.list(user, { ...query, search: query.search?.trim() || undefined });
  }

  @Get("overview")
  @RequirePermissions("billing.view")
  @ApiOperation({ summary: "Invoice and payment counters" })
  overview(@CurrentUser() user: AuthenticatedUser) {
    return this.service.overview(user);
  }

  @Get(":id")
  @RequirePermissions("billing.view")
  @ApiOperation({ summary: "One invoice with items and payments" })
  get(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.service.get(user, id);
  }

  @Post()
  @RequirePermissions("billing.create")
  @ApiOperation({ summary: "Create a draft invoice" })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateInvoiceDto) {
    return this.service.create(user, dto);
  }

  @Patch(":id/issue")
  @RequirePermissions("billing.create")
  @ApiOperation({ summary: "Issue a draft invoice" })
  issue(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.service.issue(user, id);
  }

  @Post(":id/payments")
  @RequirePermissions("billing.record_payment")
  @ApiOperation({ summary: "Record a payment against an invoice" })
  payment(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: RecordPaymentDto,
  ) {
    return this.service.recordPayment(user, id, dto);
  }

  @Patch(":id/cancel")
  @RequirePermissions("billing.create")
  @ApiOperation({ summary: "Cancel an unpaid invoice" })
  cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: CancelInvoiceDto,
  ) {
    return this.service.cancel(user, id, dto);
  }

  @Patch(":id/refund")
  @RequirePermissions("billing.refund")
  @ApiOperation({ summary: "Mark an invoice refunded" })
  refund(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: RefundInvoiceDto,
  ) {
    return this.service.refund(user, id, dto);
  }
}

@Module({
  imports: [AuditModule],
  controllers: [BillingController],
  providers: [BillingService],
})
export class BillingModule {}
