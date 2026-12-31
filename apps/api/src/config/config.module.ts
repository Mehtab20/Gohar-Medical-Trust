import { Global, Module } from "@nestjs/common";
import { APP_CONFIG, buildConfig } from "./configuration";
import { validateEnv } from "./env.validation";

/**
 * Validates the environment once at startup and exposes a typed config object.
 * `validateEnv` throws, so the process exits instead of running half-configured.
 */
@Global()
@Module({
  providers: [
    {
      provide: APP_CONFIG,
      useFactory: () => buildConfig(validateEnv(process.env as Record<string, unknown>)),
    },
  ],
  exports: [APP_CONFIG],
})
export class AppConfigModule {}
