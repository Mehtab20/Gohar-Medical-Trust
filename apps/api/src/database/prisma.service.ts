import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { Prisma, PrismaClient } from "@prisma/client";
import { APP_CONFIG, type AppConfig } from "../config/configuration";

/**
 * Wrap Prisma with explicit lifecycle handling and transaction-scoped RLS.
 *
 * RLS rules:
 *  - `set_config('app.user_id', ..., true)` is transaction-local, so it must run
 *    on the same connection as the queries it protects. `$transaction` gives
 *    that: one connection for the whole callback.
 *  - A connection that owns the schema (or has BYPASSRLS) ignores policies.
 *    Production therefore switches to a non-owner role with `SET LOCAL ROLE`.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);
  private connected = false;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {
    super({
      datasources: { db: { url: config.database.url } },
      log: config.isProduction ? ["warn", "error"] : ["warn", "error"],
    });
  }

  async onModuleInit(): Promise<void> {
    try {
      await this.$connect();
      this.connected = true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (this.config.database.strictStartup) {
        throw new Error(`Database connection failed: ${message}`);
      }
      this.logger.error(`Database connection failed. API starts in degraded mode: ${message}`);
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }

  isConnected(): boolean {
    return this.connected;
  }

  /** Cheap liveness probe for the readiness endpoint. */
  async ping(): Promise<boolean> {
    try {
      await this.$queryRaw`SELECT 1`;
      this.connected = true;
      return true;
    } catch {
      this.connected = false;
      return false;
    }
  }

  /**
   * Run `work` inside one transaction with the caller identity exposed to RLS.
   * Pass `null` for anonymous work; policies then see an empty setting.
   */
  async withRlsContext<T>(
    userId: string | null,
    work: (tx: Prisma.TransactionClient) => Promise<T>,
    options?: { timeoutMs?: number; isolationLevel?: Prisma.TransactionIsolationLevel },
  ): Promise<T> {
    return this.$transaction(
      async (tx) => {
        if (this.config.database.rlsRole) {
          // Identifier is validated by the env schema (no quoting needed).
          await tx.$executeRawUnsafe(`SET LOCAL ROLE ${this.config.database.rlsRole}`);
        }
        await tx.$executeRaw`SELECT set_config('app.user_id', ${userId ?? ""}, true)`;
        return work(tx);
      },
      {
        timeout: options?.timeoutMs ?? 15_000,
        maxWait: 5_000,
        isolationLevel: options?.isolationLevel,
      },
    );
  }
}
