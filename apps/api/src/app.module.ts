import { Module, ValidationPipe } from "@nestjs/common";
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from "@nestjs/core";
import { CommonModule } from "./common/common.module";
import { AllExceptionsFilter } from "./common/errors/all-exceptions.filter";
import { RequestContextInterceptor } from "./common/request-context.interceptor";
import { AppConfigModule } from "./config/config.module";
import { DatabaseModule } from "./database/database.module";
import { AuditModule } from "./modules/audit/audit.module";
import { AuthModule } from "./modules/auth/auth.module";
import { AuthenticationGuard } from "./modules/auth/authentication.guard";
import { DepartmentsModule } from "./modules/departments/departments.module";
import { HealthModule } from "./modules/health/health.module";
import { PatientsModule } from "./modules/patients/patients.module";
import { RbacModule } from "./modules/rbac/rbac.module";
import { AdminModule } from "./modules/admin/admin.module";
import { AdtModule } from "./modules/adt/adt.module";
import { AppointmentsModule } from "./modules/appointments/appointments.module";
import { MedicalRecordsModule } from "./modules/medical-records/medical-records.module";
import { LabModule } from "./modules/lab/lab.module";
import { RadiologyModule } from "./modules/radiology/radiology.module";
import { PharmacyModule } from "./modules/pharmacy/pharmacy.module";
import { BillingModule } from "./modules/billing/billing.module";
import { InventoryModule } from "./modules/inventory/inventory.module";
import { StaffModule } from "./modules/staff/staff.module";
import { HrModule } from "./modules/hr/hr.module";
import { ReportsModule } from "./modules/reports/reports.module";
import { MarketingModule } from "./modules/marketing/marketing.module";
import { NotificationsModule } from "./modules/notifications/notifications.module";
import { ProcurementModule } from "./modules/procurement/procurement.module";
import { SettingsModule } from "./modules/settings/settings.module";
import { UsersModule } from "./modules/users/users.module";
import { PermissionsGuard } from "./modules/rbac/permissions.guard";

@Module({
  imports: [
    AppConfigModule,
    CommonModule,
    DatabaseModule,
    AuditModule,
    RbacModule,
    AuthModule,
    DepartmentsModule,
    PatientsModule,
    UsersModule,
    AdminModule,
    AdtModule,
    AppointmentsModule,
    MedicalRecordsModule,
    LabModule,
    RadiologyModule,
    PharmacyModule,
    BillingModule,
    InventoryModule,
    StaffModule,
    HrModule,
    ReportsModule,
    MarketingModule,
    ProcurementModule,
    NotificationsModule,
    SettingsModule,
    HealthModule,
  ],
  providers: [
    {
      provide: APP_PIPE,
      useValue: new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: false },
      }),
    },
    { provide: APP_INTERCEPTOR, useClass: RequestContextInterceptor },
    // Order matters: authenticate, then authorize.
    { provide: APP_GUARD, useClass: AuthenticationGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
