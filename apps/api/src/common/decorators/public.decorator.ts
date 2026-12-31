import { SetMetadata } from "@nestjs/common";

export const IS_PUBLIC_KEY = "gmt:isPublic";

/** Marks a route as reachable without a session. Keep this list short. */
export const Public = (): MethodDecorator & ClassDecorator => SetMetadata(IS_PUBLIC_KEY, true);
