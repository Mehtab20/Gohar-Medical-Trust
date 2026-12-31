import { SetMetadata } from "@nestjs/common";

export const PERMISSIONS_KEY = "gmt:permissions";

/**
 * Requires every listed permission on the route. The guard resolves the
 * caller's effective permissions from the database; role names in a token are
 * never trusted.
 */
export const RequirePermissions = (...permissions: string[]): MethodDecorator & ClassDecorator =>
  SetMetadata(PERMISSIONS_KEY, permissions);
