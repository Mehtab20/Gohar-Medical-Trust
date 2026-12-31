import { Module } from "@nestjs/common";
import { AuditModule } from "../audit/audit.module";
import { DepartmentsController, RoomsController } from "./departments.controller";
import { DepartmentsService } from "./departments.service";
import { RoomsService } from "./rooms.service";

@Module({
  imports: [AuditModule],
  controllers: [DepartmentsController, RoomsController],
  providers: [DepartmentsService, RoomsService],
})
export class DepartmentsModule {}
