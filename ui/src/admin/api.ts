import type {
  AuthenticationResponseJSON,
  RegistrationResponseJSON,
} from "@simplewebauthn/browser";
import type {
  AdminStatsResponse,
  AuthResponse,
  PasskeyItem,
  PasskeyLoginStartResponse,
  PasskeyRegisterStartResponse,
  PasskeyStatusResponse,
} from "./types";

const TOKEN_STORAGE_KEY = "ssr_admin_token";

export class AdminApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "AdminApiError";
    this.status = status;
  }
}

// The token also lives in memory, so a browser that refuses localStorage
// (privacy mode, quota) still keeps the session for this page.
let memoryToken: string | null = null;

export function getStoredToken(): string | null {
  try {
    const token = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (token && token.trim().length > 0) {
      return token;
    }
  } catch {
    // fall back to the in-memory token
  }
  return memoryToken;
}

export function setStoredToken(token: string): void {
  memoryToken = token;
  try {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function clearStoredToken(): void {
  memoryToken = null;
  try {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function extractApiErrorMessage(
  payload: unknown,
  fallback: string
): string {
  if (payload && typeof payload === "object") {
    const record = payload as Record<string, unknown>;
    if (typeof record.error === "string" && record.error.trim().length > 0) {
      return record.error.trim();
    }
    if (
      typeof record.message === "string" &&
      record.message.trim().length > 0
    ) {
      return record.message.trim();
    }
  }
  return fallback;
}

interface RequestConfig {
  method?: "GET" | "POST" | "DELETE";
  body?: unknown;
  auth?: boolean;
  onUnauthorized?: () => void;
  signal?: AbortSignal;
}

async function requestJson<T>(
  path: string,
  config: RequestConfig = {}
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: "application/json",
  };

  if (config.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  let sentToken: string | null = null;
  if (config.auth) {
    const token = getStoredToken();
    sentToken = token;
    if (!token) {
      clearStoredToken();
      config.onUnauthorized?.();
      throw new AdminApiError(401, "未登录或登录已过期");
    }
    headers.Authorization = `Bearer ${token}`;
  }

  let res: Response;
  try {
    res = await fetch(path, {
      method: config.method ?? "GET",
      headers,
      body: config.body !== undefined ? JSON.stringify(config.body) : undefined,
      cache: "no-store",
      signal: config.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw err;
    }
    throw new AdminApiError(0, "网络请求失败，请检查服务端连接");
  }

  let payload: unknown = null;
  const contentType = res.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    try {
      payload = await res.json();
    } catch {
      payload = null;
    }
  } else {
    try {
      const text = await res.text();
      if (text) {
        payload = JSON.parse(text);
      }
    } catch {
      payload = null;
    }
  }

  if (config.auth && (res.status === 401 || res.status === 403)) {
    // Only the session this request was sent with ends; a login that
    // happened while it was in flight stays.
    if (getStoredToken() === sentToken) {
      clearStoredToken();
      config.onUnauthorized?.();
    }
    const message = extractApiErrorMessage(payload, "登录已过期，请重新登录");
    throw new AdminApiError(res.status, message);
  }

  if (!res.ok) {
    const message = extractApiErrorMessage(
      payload,
      `请求失败（HTTP ${res.status}）`
    );
    throw new AdminApiError(res.status, message);
  }

  return payload as T;
}

export function loginWithPassword(
  username: string,
  password: string
): Promise<AuthResponse> {
  return requestJson<AuthResponse>("/api/admin/authorize", {
    method: "POST",
    body: { username, password },
  });
}

export function getPasskeyStatus(
  signal?: AbortSignal
): Promise<PasskeyStatusResponse> {
  return requestJson<PasskeyStatusResponse>("/api/admin/passkey/status", {
    signal,
  });
}

export function startPasskeyLogin(): Promise<PasskeyLoginStartResponse> {
  return requestJson<PasskeyLoginStartResponse>(
    "/api/admin/passkey/login/start",
    { method: "POST" }
  );
}

export function finishPasskeyLogin(
  challengeId: string,
  credential: AuthenticationResponseJSON
): Promise<AuthResponse> {
  return requestJson<AuthResponse>("/api/admin/passkey/login/finish", {
    method: "POST",
    body: { challenge_id: challengeId, credential },
  });
}

export function getAdminStats(
  onUnauthorized?: () => void,
  signal?: AbortSignal
): Promise<AdminStatsResponse> {
  return requestJson<AdminStatsResponse>("/api/admin/stats.json", {
    auth: true,
    onUnauthorized,
    signal,
  });
}

export function listPasskeys(
  onUnauthorized?: () => void,
  signal?: AbortSignal
): Promise<PasskeyItem[]> {
  return requestJson<PasskeyItem[]>("/api/admin/passkeys", {
    auth: true,
    onUnauthorized,
    signal,
  });
}

export function startPasskeyRegister(
  name: string,
  onUnauthorized?: () => void
): Promise<PasskeyRegisterStartResponse> {
  return requestJson<PasskeyRegisterStartResponse>(
    "/api/admin/passkeys/register/start",
    {
      method: "POST",
      body: { name },
      auth: true,
      onUnauthorized,
    }
  );
}

export function finishPasskeyRegister(
  challengeId: string,
  credential: RegistrationResponseJSON,
  onUnauthorized?: () => void
): Promise<PasskeyItem> {
  return requestJson<PasskeyItem>("/api/admin/passkeys/register/finish", {
    method: "POST",
    body: { challenge_id: challengeId, credential },
    auth: true,
    onUnauthorized,
  });
}

export function deletePasskey(
  id: string,
  onUnauthorized?: () => void
): Promise<{ ok: boolean }> {
  return requestJson<{ ok: boolean }>(
    `/api/admin/passkeys/${encodeURIComponent(id)}`,
    {
      method: "DELETE",
      auth: true,
      onUnauthorized,
    }
  );
}
