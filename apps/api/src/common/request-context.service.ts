import { Injectable } from "@nestjs/common";
import { AsyncLocalStorage } from "node:async_hooks";

export interface RequestStore {
  requestId: string;
  ipAddress: string | null;
  userAgent: string | null;
}

/** Per-request metadata used by the audit trail and the logger. */
@Injectable()
export class RequestContext {
  private readonly storage = new AsyncLocalStorage<RequestStore>();

  run<T>(store: RequestStore, callback: () => T): T {
    return this.storage.run(store, callback);
  }

  get(): RequestStore | undefined {
    return this.storage.getStore();
  }

  requestId(): string | undefined {
    return this.storage.getStore()?.requestId;
  }

  ipAddress(): string | null {
    return this.storage.getStore()?.ipAddress ?? null;
  }

  userAgent(): string | null {
    return this.storage.getStore()?.userAgent ?? null;
  }
}
