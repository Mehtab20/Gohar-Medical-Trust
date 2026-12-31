import { Controller, Get, Injectable, Module, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  AdmissionStatus,
  AppointmentStatus,
  InvoiceStatus,
  LabOrderStatus,
  Prisma,
  PrescriptionStatus,
  RadiologyOrderStatus,
  StaffStatus,
} from "@prisma/client";
import { IsOptional, IsString, Matches } from "class-validator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { RequirePermissions } from "../../common/decorators/require-permissions.decorator";
import type { AuthenticatedUser } from "../../common/types/authenticated-user";
import { money, parseDateOnly } from "../../common/clinical.utils";
import { PrismaService } from "../../database/prisma.service";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export class ReportPeriodQuery {
  @IsOptional() @IsString() @Matches(DATE_PATTERN) from?: string;
  @IsOptional() @IsString() @Matches(DATE_PATTERN) to?: string;
}

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async overview(actor: AuthenticatedUser, q: ReportPeriodQuery) {
    const now = new Date();
    const defaultFrom = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const from = q.from ? parseDateOnly(q.from, "from date") : defaultFrom;
    const toBase = q.to ? parseDateOnly(q.to, "to date") : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const toExclusive = new Date(toBase);
    toExclusive.setUTCDate(toExclusive.getUTCDate() + 1);

    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const periodFilter = { gte: from, lt: toExclusive };
      const [
        patientsTotal,
        patientsNew,
        appointmentRows,
        admissionsActive,
        admissionsInPeriod,
        recordsTotal,
        labRows,
        radiologyRows,
        prescriptionRows,
        invoicesInPeriod,
        paymentsAgg,
        invoiceRows,
        inventoryItems,
        staffRows,
        departments,
      ] = await Promise.all([
        tx.patient.count({ where: { deletedAt: null } }),
        tx.patient.count({ where: { deletedAt: null, registrationDate: periodFilter } }),
        tx.appointment.findMany({
          where: { deletedAt: null, scheduledDate: periodFilter },
          select: { status: true },
        }),
        tx.admission.count({ where: { status: AdmissionStatus.ACTIVE } }),
        tx.admission.findMany({
          where: { admissionDate: periodFilter },
          select: { status: true, admissionType: true },
        }),
        tx.medicalRecord.count({ where: { deletedAt: null, createdAt: periodFilter } }),
        tx.labOrder.findMany({ where: { createdAt: periodFilter }, select: { status: true } }),
        tx.radiologyOrder.findMany({ where: { createdAt: periodFilter }, select: { status: true } }),
        tx.prescription.findMany({ where: { createdAt: periodFilter }, select: { status: true } }),
        tx.invoice.findMany({
          where: { createdAt: periodFilter },
          select: { totalAmount: true, paidAmount: true, status: true },
        }),
        tx.payment.aggregate({ _sum: { amount: true }, where: { paidAt: periodFilter } }),
        tx.invoice.findMany({
          where: { status: { in: [InvoiceStatus.ISSUED, InvoiceStatus.PARTIAL_PAID, InvoiceStatus.OVERDUE] } },
          select: { totalAmount: true, paidAmount: true },
        }),
        tx.inventoryItem.findMany({ select: { quantityOnHand: true, reorderLevel: true, unitPrice: true } }),
        tx.staffProfile.findMany({ select: { status: true } }),
        tx.department.count({ where: { deletedAt: null, isActive: true } }),
      ]);

      const countStatus = <T extends { status: string }>(rows: T[], status: string) =>
        rows.filter((row) => row.status === status).length;

      const totalBilled = invoicesInPeriod
        .filter((row) => row.status !== InvoiceStatus.CANCELLED && row.status !== InvoiceStatus.REFUNDED)
        .reduce((sum, row) => sum.plus(row.totalAmount), new Prisma.Decimal(0));
      const outstanding = invoiceRows.reduce(
        (sum, row) => sum.plus(row.totalAmount.minus(row.paidAmount)),
        new Prisma.Decimal(0),
      );
      const stockValue = inventoryItems.reduce(
        (sum, row) => sum.plus(row.unitPrice.mul(row.quantityOnHand)),
        new Prisma.Decimal(0),
      );

      return {
        period: { from: from.toISOString().slice(0, 10), to: toBase.toISOString().slice(0, 10) },
        patients: { total: patientsTotal, new: patientsNew },
        appointments: {
          total: appointmentRows.length,
          scheduled:
            countStatus(appointmentRows, AppointmentStatus.REQUESTED) +
            countStatus(appointmentRows, AppointmentStatus.PENDING_CONFIRMATION),
          confirmed: countStatus(appointmentRows, AppointmentStatus.CONFIRMED),
          completed: countStatus(appointmentRows, AppointmentStatus.COMPLETED),
          cancelled: countStatus(appointmentRows, AppointmentStatus.CANCELLED),
          noShow: countStatus(appointmentRows, AppointmentStatus.NO_SHOW),
        },
        admissions: {
          active: admissionsActive,
          inPeriod: admissionsInPeriod.length,
          inpatient: admissionsInPeriod.filter((row) => row.admissionType === "INPATIENT").length,
          discharged: countStatus(admissionsInPeriod, AdmissionStatus.DISCHARGED),
        },
        medicalRecords: { total: recordsTotal },
        laboratory: {
          total: labRows.length,
          completed: countStatus(labRows, LabOrderStatus.COMPLETED),
          pending: labRows.filter(
            (row) => row.status !== LabOrderStatus.COMPLETED && row.status !== LabOrderStatus.CANCELLED,
          ).length,
        },
        radiology: {
          total: radiologyRows.length,
          completed: countStatus(radiologyRows, RadiologyOrderStatus.COMPLETED),
          pending: radiologyRows.filter(
            (row) => row.status !== RadiologyOrderStatus.COMPLETED && row.status !== RadiologyOrderStatus.CANCELLED,
          ).length,
        },
        prescriptions: {
          total: prescriptionRows.length,
          dispensed: countStatus(prescriptionRows, PrescriptionStatus.DISPENSED),
          pending: countStatus(prescriptionRows, PrescriptionStatus.PENDING),
        },
        billing: {
          invoices: invoicesInPeriod.length,
          totalBilled: money(totalBilled),
          collected: money(paymentsAgg._sum.amount ?? 0),
          outstanding: money(outstanding),
        },
        inventory: {
          items: inventoryItems.length,
          lowStock: inventoryItems.filter((row) => row.quantityOnHand > 0 && row.quantityOnHand <= row.reorderLevel).length,
          outOfStock: inventoryItems.filter((row) => row.quantityOnHand === 0).length,
          stockValue: money(stockValue),
        },
        staff: {
          total: staffRows.length,
          active: countStatus(staffRows, StaffStatus.ACTIVE),
        },
        departments,
      };
    });
  }
}

@ApiTags("reports")
@ApiBearerAuth()
@Controller("reports")
export class ReportsController {
  constructor(private readonly service: ReportsService) {}

  @Get("overview")
  @RequirePermissions("reports.view")
  @ApiOperation({ summary: "Operational, clinical and financial totals for a date range" })
  overview(@CurrentUser() user: AuthenticatedUser, @Query() query: ReportPeriodQuery) {
    return this.service.overview(user, query);
  }
}

@Module({
  controllers: [ReportsController],
  providers: [ReportsService],
})
export class ReportsModule {}
