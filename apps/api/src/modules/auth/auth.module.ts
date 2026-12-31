import { Module } from "@nestjs/common";
import { AuditModule } from "../audit/audit.module";
import { RbacModule } from "../rbac/rbac.module";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { AuthenticationGuard } from "./authentication.guard";
import { SupabaseAdminClient } from "./supabase-admin.client";
import { SupabaseAuthClient } from "./supabase-auth.client";
import { TokenVerifier } from "./token-verifier.service";

@Module({
  imports: [RbacModule, AuditModule],
  controllers: [AuthController],
  providers: [TokenVerifier, SupabaseAuthClient, SupabaseAdminClient, AuthService, AuthenticationGuard],
  exports: [TokenVerifier, AuthenticationGuard, SupabaseAdminClient],
})
export class AuthModule {}
