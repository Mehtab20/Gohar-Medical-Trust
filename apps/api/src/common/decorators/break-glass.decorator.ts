import { SetMetadata } from "@nestjs/common";

export const BREAK_GLASS_KEY = "gmt:breakGlass";

/**
 * Marks a clinical route that a doctor or nurse may reach in an emergency.
 * The caller must send `x-break-glass-reason`; the grant is time limited and
 * audited both when it is created and when it is used.
 */
export const BreakGlassEligible = (permission: string): MethodDecorator =>
  SetMetadata(BREAK_GLASS_KEY, permission);
