import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { legacyHashPath, parseRoute } from "../router";
import { extractLocatedHosts } from "./mapUtils";
import {
  AdminApiError,
  clearStoredToken,
  deletePasskey,
  finishPasskeyLogin,
  finishPasskeyRegister,
  getAdminStats,
  getPasskeyStatus,
  getStoredToken,
  listPasskeys,
  loginWithPassword,
  setStoredToken,
  startPasskeyLogin,
  startPasskeyRegister,
} from "./api";
import { isWebAuthnCancelError } from "./passkey";
import type { AdminHostData } from "./types";

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? (store.get(key) ?? null) : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

describe("parseRoute", () => {
  it("routes /admin paths to admin and everything else to public", () => {
    expect(parseRoute("/")).toBe("public");
    expect(parseRoute("")).toBe("public");
    expect(parseRoute("/status")).toBe("public");
    expect(parseRoute("/administrator")).toBe("public");
    expect(parseRoute("/admin")).toBe("admin");
    expect(parseRoute("/admin/")).toBe("admin");
    expect(parseRoute("/admin/detail")).toBe("admin");
  });
});

describe("legacyHashPath", () => {
  it("maps old #/admin links to /admin and ignores other hashes", () => {
    expect(legacyHashPath("#/admin")).toBe("/admin");
    expect(legacyHashPath("#admin")).toBe("/admin");
    expect(legacyHashPath("#/admin?tab=detail")).toBe("/admin?tab=detail");
    expect(legacyHashPath("#/")).toBeNull();
    expect(legacyHashPath("")).toBeNull();
    expect(legacyHashPath("#section")).toBeNull();
  });
});

describe("extractLocatedHosts", () => {
  it("keeps hosts with valid numeric lat/lon and skips hosts without coordinates", () => {
    const base = {
      name: "n1",
      alias: "N1",
      type: "kvm",
      location: "US",
      online4: true,
      online6: false,
      uptime: "1d",
      load_1: 0,
      load_5: 0,
      load_15: 0,
      cpu: 0,
      memory_total: 1,
      memory_used: 0,
      swap_total: 0,
      swap_used: 0,
      hdd_total: 1,
      hdd_used: 0,
      ping_10010: 0,
      ping_189: 0,
      ping_10086: 0,
      time_10010: 0,
      time_189: 0,
      time_10086: 0,
      network_rx: 0,
      network_tx: 0,
      network_in: 0,
      network_out: 0,
      last_network_in: 0,
      last_network_out: 0,
      tcp_count: 0,
      udp_count: 0,
      process_count: 0,
      thread_count: 0,
      gid: "",
      custom: "",
      labels: "",
      si: false,
    } satisfies AdminHostData;

    const hosts: AdminHostData[] = [
      { ...base, name: "ok", ip_info: { query: "192.0.2.1", lat: 35.6, lon: 139.6 } },
      { ...base, name: "no-ip", ip_info: null },
      { ...base, name: "no-lat", ip_info: { query: "192.0.2.2" } },
      { ...base, name: "nan-lon", ip_info: { query: "192.0.2.3", lat: 10, lon: Number.NaN } },
      { ...base, name: "out-of-range", ip_info: { query: "192.0.2.4", lat: 120, lon: 202 } },
      { ...base, name: "zero", ip_info: { query: "192.0.2.5", lat: 0, lon: 0 } },
    ];

    const located = extractLocatedHosts(hosts);
    expect(located).toHaveLength(1);
    expect(located[0].host.name).toBe("ok");
    expect(located[0].lat).toBe(35.6);
    expect(located[0].lon).toBe(139.6);
  });
});

describe("isWebAuthnCancelError", () => {
  it("recognizes NotAllowedError and AbortError as cancel/disallowed", () => {
    expect(isWebAuthnCancelError({ name: "NotAllowedError" })).toBe(true);
    expect(isWebAuthnCancelError({ name: "AbortError" })).toBe(true);
    expect(
      isWebAuthnCancelError({ code: "ERROR_CEREMONY_ABORTED" })
    ).toBe(true);
    expect(
      isWebAuthnCancelError({ cause: { name: "NotAllowedError" } })
    ).toBe(true);
    expect(isWebAuthnCancelError(new Error("network failed"))).toBe(false);
  });
});

describe("admin API client", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal("localStorage", createMemoryStorage());
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    clearStoredToken();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function jsonResponse(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  }

  it("handles password login success and error responses", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ access_token: "tok-1", token_type: "Bearer" })
    );

    const ok = await loginWithPassword("admin", "secret");
    expect(ok).toEqual({ access_token: "tok-1", token_type: "Bearer" });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/admin/authorize",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ username: "admin", password: "secret" }),
      })
    );

    fetchMock.mockResolvedValueOnce(
      jsonResponse({ error: "invalid credentials" }, 401)
    );
    await expect(loginWithPassword("admin", "bad")).rejects.toMatchObject({
      status: 401,
      message: "invalid credentials",
    });
  });

  it("sends Bearer token on authenticated endpoints and clears token on 401/403", async () => {
    setStoredToken("tok-valid");
    fetchMock.mockResolvedValueOnce(jsonResponse({ updated: 10, servers: [] }));

    const stats = await getAdminStats();
    expect(stats).toEqual({ updated: 10, servers: [] });
    const [, init] = fetchMock.mock.calls[0];
    expect((init?.headers as Record<string, string>).Authorization).toBe(
      "Bearer tok-valid"
    );

    const onUnauthorized = vi.fn();
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ error: "token expired" }, 401)
    );
    await expect(getAdminStats(onUnauthorized)).rejects.toBeInstanceOf(
      AdminApiError
    );
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(getStoredToken()).toBeNull();

    setStoredToken("tok-forbidden");
    fetchMock.mockResolvedValueOnce(jsonResponse({ error: "forbidden" }, 403));
    await expect(listPasskeys(onUnauthorized)).rejects.toMatchObject({
      status: 403,
      message: "forbidden",
    });
    expect(onUnauthorized).toHaveBeenCalledTimes(2);
    expect(getStoredToken()).toBeNull();
  });

  it("a late 401 for an old session keeps a newer login", async () => {
    setStoredToken("tok-old");
    let answer: (r: Response) => void = () => {};
    fetchMock.mockReturnValueOnce(new Promise<Response>((r) => (answer = r)));
    const onUnauthorized = vi.fn();
    const pending = getAdminStats(onUnauthorized);
    setStoredToken("tok-new");
    answer(jsonResponse({ error: "token expired" }, 401));
    await expect(pending).rejects.toBeInstanceOf(AdminApiError);
    expect(onUnauthorized).not.toHaveBeenCalled();
    expect(getStoredToken()).toBe("tok-new");
  });

  it("keeps the session in memory when localStorage refuses writes", async () => {
    const broken = createMemoryStorage();
    broken.setItem = () => {
      throw new DOMException("quota", "QuotaExceededError");
    };
    vi.stubGlobal("localStorage", broken);
    setStoredToken("tok-mem");
    expect(getStoredToken()).toBe("tok-mem");
    fetchMock.mockResolvedValueOnce(jsonResponse({ updated: 1, servers: [] }));
    await getAdminStats();
    const [, init] = fetchMock.mock.calls[0];
    expect((init?.headers as Record<string, string>).Authorization).toBe("Bearer tok-mem");
  });

  it("covers passkey status, login, register, and delete endpoints", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ enabled: true }));
    expect(await getPasskeyStatus()).toEqual({ enabled: true });

    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        challenge_id: "cid-login",
        options: { publicKey: { challenge: "abc" } },
      })
    );
    const loginStart = await startPasskeyLogin();
    expect(loginStart.challenge_id).toBe("cid-login");

    fetchMock.mockResolvedValueOnce(
      jsonResponse({ access_token: "tok-pk", token_type: "Bearer" })
    );
    const loginFinish = await finishPasskeyLogin(
      "cid-login",
      { id: "cred-1" } as never
    );
    expect(loginFinish.access_token).toBe("tok-pk");

    setStoredToken("tok-pk");
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        challenge_id: "cid-reg",
        options: { publicKey: { challenge: "def" } },
      })
    );
    const regStart = await startPasskeyRegister("My Key");
    expect(regStart.challenge_id).toBe("cid-reg");

    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        id: "pk-1",
        name: "My Key",
        created_at: 1700000000,
        last_used_at: null,
      })
    );
    const created = await finishPasskeyRegister(
      "cid-reg",
      { id: "cred-2" } as never
    );
    expect(created.name).toBe("My Key");

    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }));
    expect(await deletePasskey("pk/1")).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenLastCalledWith(
      "/api/admin/passkeys/pk%2F1",
      expect.objectContaining({ method: "DELETE" })
    );

    clearStoredToken();
    expect(getStoredToken()).toBeNull();
  });
});
