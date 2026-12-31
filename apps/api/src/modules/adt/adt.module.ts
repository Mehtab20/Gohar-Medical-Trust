import { Module } from "@nestjs/common";
import { AuditModule } from "../audit/audit.module";
import { AdtController } from "./adt.controller";
import { AdtService } from "./adt.service";

@Module({
  imports: [AuditModule],
  controllers: [AdtController],
  providers: [AdtService],
  exports: [AdtService],
})
export class AdtModule {}
