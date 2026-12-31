const configuredBaseUrl = import.meta.env.VITE_API_URL;

/** REST base URL. The default relies on the Vite proxy in development. */
export const API_BASE_URL = (
  configuredBaseUrl && configuredBaseUrl.length > 0 ? configuredBaseUrl : "/api/v1"
).replace(/\/+$/, "");

interface ApiErrorBody {
  code?: unknown;
  message?: unknown;
  details?: unknown;
  requestId?: unknown;
}

/** One error type for every REST call, built from the API error contract. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;
  readonly requestId?: string;

  constructor(input: {
    message: string;
    status: number;
    code: string;
    details?: unknown;
    requestId?: string;
  }) {
    super(input.message);
    this.name = "ApiError";
    this.status = input.status;
    this.code = input.code;
    this.details = input.details;
    this.requestId = input.requestId;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function errorBody(value: unknown): ApiErrorBody {
  return isRecord(value) ? value : {};
}

/** Sends one request with the session cookie. No token comes from storage. */
async function send(path: string, init: RequestInit): Promise<Response> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  try {
    return await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers,
      credentials: "include",
    });
  } catch {
    throw new ApiError({
      message: "The server could not be reached. Check your connection and try again.",
      status: 0,
      code: "NETWORK_ERROR",
    });
  }
}

async function readBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (text.length === 0) return null;
  try {
    return JSON.parse(text);
  } catch {
    throw new ApiError({
      message: "The server returned an invalid response.",
      status: response.status,
      code: "INVALID_RESPONSE",
    });
  }
}

/**
 * Uses the refresh cookie once, so a lapsed one-hour access cookie does not
 * sign the user out while the refresh cookie is still valid.
 */
async function tryRefreshSession(): Promise<boolean> {
  try {
    const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
      method: "POST",
      credentials: "include",
    });
    return response.ok;
  } catch {
    return false;
  }
}

function toError(response: Response, body: unknown): ApiError {
  const parsed = errorBody(body);
  return new ApiError({
    message:
      typeof parsed.message === "string" && parsed.message.length > 0
        ? parsed.message
        : `The request failed (${response.status}).`,
    status: response.status,
    code: typeof parsed.code === "string" ? parsed.code : `HTTP_${response.status}`,
    details: parsed.details,
    requestId: typeof parsed.requestId === "string" ? parsed.requestId : undefined,
  });
}

/**
 * Calls the API. On a 401 the call refreshes the session once and retries.
 * `/auth/*` calls never refresh, so a bad sign-in report stays as it is.
 */
export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
  options: { retryOnUnauthorized?: boolean } = {},
): Promise<T> {
  const mayRefresh = (options.retryOnUnauthorized ?? true) && !path.startsWith("/auth/");

  let response = await send(path, init);
  if (response.status === 401 && mayRefresh && (await tryRefreshSession())) {
    response = await send(path, init);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const body = await readBody(response);

  if (!response.ok) {
    throw toError(response, body);
  }

  return body as T;
}

/** A message that a hospital user can act on. */
export function getApiErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    if (error.status === 401 || error.code === "AUTH_REQUIRED") {
      return "Your session has expired. Sign in again.";
    }
    if (error.status === 403) {
      return error.message || "You do not have permission for this action.";
    }
    if (error.status === 0) {
      return error.message;
    }
    return error.message || fallback;
  }
  if (error instanceof Error && error.message.length > 0) {
    return error.message;
  }
  return fallback;
}
