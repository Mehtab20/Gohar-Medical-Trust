import { Injectable } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { PrismaService } from "../../database/prisma.service";
import { RequestContext } from "../../common/request-context.service";
import type { AuthenticatedUser } from "../../common/types/authenticated-user";

export interface AuditEntry {
  actor?: Pick<AuthenticatedUser, "id" | "email" | "roleSlugs"> | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  before?: unknown;
  after?: unknown;
  metadata?: unknown;
  isBreakGlass?: boolean;
  justification?: string | null;
}

/** Fields that must never reach the audit trail. */
const FORBIDDEN_KEYS = [
  "password",
  "passwordhash",
  "accesstoken",
  "refreshtoken",
  "token",
  "secret",
  "authorization",
  "cookie",
  "apikey",
];

@Injectable()
export class AuditService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly requestContext: RequestContext,
  ) {}

  /**
   * Appends one audit row. Pass the current transaction client so the audit
   * record commits or rolls back with the business change it describes.
   */
  async record(entry: AuditEntry, tx?: Prisma.TransactionClient): Promise<void> {
    const client = tx ?? this.prisma;
    const store = this.requestContext.get();

    await client.auditLog.create({
      data: {
        actorUserId: entry.actor?.id ?? null,
        actorEmail: entry.actor?.email ?? null,
        actorRole: entry.actor?.roleSlugs.join(",") || null,
        action: entry.action,
        resourceType: entry.resourceType,
        resourceId: entry.resourceId ?? null,
        before: entry.before === undefined ? undefined : toJson(entry.before),
        after: entry.after === undefined ? undefined : toJson(entry.after),
        metadata: entry.metadata === undefined ? undefined : toJson(sanitiseJson(entry.metadata)),
        isBreakGlass: entry.isBreakGlass ?? false,
        justification: entry.justification ?? null,
        ipAddress: store?.ipAddress ?? null,
        userAgent: store?.userAgent ?? null,
        requestId: store?.requestId ?? null,
      },
    });
  }

  async list(
    actor: AuthenticatedUser,
    input: { limit: number; cursor?: string; resourceType?: string; actorUserId?: string },
  ) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const rows = await tx.auditLog.findMany({
        where: {
          resourceType: input.resourceType,
          actorUserId: input.actorUserId,
          ...(input.cursor ? { id: { lt: BigInt(input.cursor) } } : {}),
        },
        orderBy: { id: "desc" },
        take: input.limit + 1,
        select: {
          id: true,
          actorEmail: true,
          actorRole: true,
          action: true,
          resourceType: true,
          resourceId: true,
          ipAddress: true,
          requestId: true,
          isBreakGlass: true,
          justification: true,
          createdAt: true,
        },
      });

      const hasMore = rows.length > input.limit;
      const page = hasMore ? rows.slice(0, input.limit) : rows;
      return {
        items: page.map((row) => ({ ...row, id: row.id.toString() })),
        nextCursor: hasMore ? (page[page.length - 1]?.id.toString() ?? null) : null,
      };
    });
  }

  /** Dashboard counters for the audit log screen. */
  async stats(actor: AuthenticatedUser) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const dayStart = new Date();
      dayStart.setUTCHours(0, 0, 0, 0);
      const [total, today, creates, deletes] = await Promise.all([
        tx.auditLog.count(),
        tx.auditLog.count({ where: { createdAt: { gte: dayStart } } }),
        tx.auditLog.count({ where: { action: { endsWith: ".create" } } }),
        tx.auditLog.count({
          where: { OR: [{ action: { endsWith: ".delete" } }, { action: { endsWith: ".archive" } }] },
        }),
      ]);
      return { total, today, creates, deletes };
    });
  }
}

/** Turns app objects (Decimal, Date, BigInt) into a JSON-safe Prisma value. */
export function toJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(
    JSON.stringify(value, (_key, item: unknown) => (typeof item === "bigint" ? item.toString() : item)),
  ) as Prisma.InputJsonValue;
}

/** Removes secret-bearing keys from before/after/metadata blobs. */
export function sanitiseJson(value: unknown, depth = 0): unknown {
  if (depth > 6 || value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map((item) => sanitiseJson(item, depth + 1));
  if (typeof value === "object") {
    const source = value as Record<string, unknown>;
    const output: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(source)) {
      if (FORBIDDEN_KEYS.includes(key.toLowerCase().replace(/[_-]/g, ""))) continue;
      output[key] = sanitiseJson(item, depth + 1);
    }
    return output;
  }
  return value;
}
