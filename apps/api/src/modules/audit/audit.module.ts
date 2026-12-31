import { Module } from "@nestjs/common";
import { AuditController, BreakGlassController } from "./audit.controller";
import { AuditService } from "./audit.service";
import { BreakGlassService } from "./break-glass.service";

@Module({
  controllers: [AuditController, BreakGlassController],
  providers: [AuditService, BreakGlassService],
  exports: [AuditService, BreakGlassService],
})
export class AuditModule {}
