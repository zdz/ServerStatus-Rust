import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";

export interface MockPasskey {
  id: string;
  name: string;
  created_at: number;
  last_used_at: number | null;
}

export interface DevMockOptions {
  /**
   * 混合模式（SSR_MOCK=1 且同时设置了 SSR_API）：
   * 仅 mock /json/stats.json 与 /api/admin/stats.json；
   * /api/admin/authorize 和全部 passkey 接口交给 Vite proxy 转发到真实服务端。
   */
  hybrid?: boolean;
}

export const MOCK_TOKEN = "dev-mock-bearer-token";

const GiB = 1024 ** 3;
const GB = 1000 ** 3;

export function buildMockServers(now = Math.floor(Date.now() / 1000)) {
  const wave = now % 6;
  const rxSmall = [820, 14500, 245760, 1_840_000, 9_420_000, 42_500][wave];
  const txSmall = [1240, 28300, 198400, 920_000, 6_150_000, 18_900][wave];

  return {
    updated: now,
    servers: [
      {
        name: "mock-us-01",
        alias: "Atlas-US",
        type: "kvm",
        location: "US",
        notify: true,
        vnstat: false,
        online4: true,
        online6: true,
        uptime: "42 天",
        load_1: Number((0.18 + wave * 0.03).toFixed(2)),
        load_5: 0.21,
        load_15: 0.16,
        ping_10010: 0,
        ping_189: 0,
        ping_10086: 2,
        time_10010: 132,
        time_189: 148,
        time_10086: 160,
        tcp_count: 88 + wave * 2,
        udp_count: 8,
        process_count: 132,
        thread_count: 304,
        network_rx: rxSmall,
        network_tx: txSmall,
        network_in: 382_450_000_000 + wave * 1_000_000,
        network_out: 310_120_000_000 + wave * 800_000,
        last_network_in: 120_000_000_000,
        last_network_out: 95_000_000_000,
        cpu: 12 + wave * 2,
        memory_total: 2048 * 1024,
        memory_used: 512 * 1024,
        swap_total: 1024 * 1024,
        swap_used: 128 * 1024,
        hdd_total: 40 * 1024,
        hdd_used: 12 * 1024,
        gid: "core",
        weight: 100,
        latest_ts: now,
        custom: "",
        labels: "os=debian;spec=2C/2G/40G;ndd=2027/01/01",
        si: false,
        ip_info: {
          query: "192.0.2.10",
          source: "mock",
          continent: "North America",
          country: "United States",
          region_name: "California",
          city: "San Jose",
          isp: "Example Transit LLC",
          org: "Example Cloud",
          as: "AS64512 Example Net",
          asname: "EXAMPLE-NET",
          lat: 37.3382,
          lon: -121.8863,
          timezone: "America/Los_Angeles",
        },
        sys_info: {
          name: "mock-us-01",
          version: "1.9.0-mock",
          os_name: "Debian GNU/Linux 12",
          os_arch: "x86_64",
          os_family: "unix",
          os_release: "12",
          kernel_version: "6.1.0-26-amd64",
          cpu_num: 2,
          cpu_brand: "AMD EPYC 7763",
          cpu_vender_id: "AuthenticAMD",
          host_name: "mock-us-01",
        },
        disks: [
          {
            name: "/dev/vda1",
            mount_point: "/",
            file_system: "ext4",
            total: 40 * GiB,
            used: 12 * GiB,
            free: 28 * GiB,
          },
        ],
      },
      {
        name: "mock-jp-02",
        alias: "Orion-JP",
        type: "kvm",
        location: "JP",
        notify: true,
        vnstat: true,
        online4: true,
        online6: false,
        uptime: "128 天",
        load_1: Number((0.58 + wave * 0.04).toFixed(2)),
        load_5: 0.54,
        load_15: 0.49,
        ping_10010: 14,
        ping_189: 28,
        ping_10086: 6,
        time_10010: 52,
        time_189: 66,
        time_10086: 74,
        tcp_count: 184,
        udp_count: 14,
        process_count: 162,
        thread_count: 420,
        network_rx: 1_520_000 + wave * 95_000,
        network_tx: 2_380_000 + wave * 110_000,
        network_in: 912_000_000_000,
        network_out: 840_000_000_000,
        last_network_in: 610_000_000_000,
        last_network_out: 590_000_000_000,
        cpu: 42 + wave,
        memory_total: 4096 * 1024,
        memory_used: 2450 * 1024,
        swap_total: 2048 * 1024,
        swap_used: 256 * 1024,
        hdd_total: 80 * 1024,
        hdd_used: 68 * 1024,
        gid: "core",
        weight: 90,
        latest_ts: now,
        custom: "",
        labels: "os=ubuntu;spec=4C/4G/80G;ndd=2027/06/15",
        si: false,
        ip_info: {
          query: "192.0.2.20",
          source: "mock",
          continent: "Asia",
          country: "Japan",
          region_name: "Tokyo",
          city: "Tokyo",
          isp: "Example Fiber JP",
          org: "Example Hosting JP",
          as: "AS64513 Example JP",
          asname: "EXAMPLE-JP",
          lat: 35.6762,
          lon: 139.6503,
          timezone: "Asia/Tokyo",
        },
        sys_info: {
          name: "mock-jp-02",
          version: "1.9.0-mock",
          os_name: "Ubuntu 24.04 LTS",
          os_arch: "x86_64",
          os_family: "unix",
          os_release: "24.04",
          kernel_version: "6.8.0-45-generic",
          cpu_num: 4,
          cpu_brand: "Intel Xeon Platinum 8358",
          cpu_vender_id: "GenuineIntel",
          host_name: "mock-jp-02",
        },
        disks: [
          {
            name: "/dev/nvme0n1p2",
            mount_point: "/",
            file_system: "ext4",
            total: 50 * GiB,
            used: 41 * GiB,
            free: 9 * GiB,
          },
          {
            name: "/dev/nvme0n1p3",
            mount_point: "/data",
            file_system: "xfs",
            total: 30 * GiB,
            used: 27 * GiB,
            free: 3 * GiB,
          },
        ],
      },
      {
        name: "mock-sg-03",
        alias: "Vega-SG",
        type: "kvm",
        location: "SG",
        notify: true,
        vnstat: false,
        online4: true,
        online6: true,
        uptime: "19 天",
        load_1: 1.85,
        load_5: 1.62,
        load_15: 1.44,
        ping_10010: 76,
        ping_189: 18,
        ping_10086: 8,
        time_10010: 195,
        time_189: 84,
        time_10086: 92,
        tcp_count: 340,
        udp_count: 26,
        process_count: 214,
        thread_count: 580,
        network_rx: 512_000,
        network_tx: 410_000,
        network_in: 620_000_000_000,
        network_out: 540_000_000_000,
        last_network_in: 410_000_000_000,
        last_network_out: 390_000_000_000,
        cpu: 74,
        memory_total: 4096 * 1024,
        memory_used: 3820 * 1024,
        swap_total: 1024 * 1024,
        swap_used: 640 * 1024,
        hdd_total: 60 * 1024,
        hdd_used: 28 * 1024,
        gid: "core",
        weight: 80,
        latest_ts: now,
        custom: "",
        labels: "os=arch;spec=4C/4G/60G;ndd=2027/09/01",
        si: true,
        ip_info: {
          query: "198.51.100.30",
          source: "mock",
          continent: "Asia",
          country: "Singapore",
          region_name: "Central Singapore",
          city: "Singapore",
          isp: "Example SG Backbone",
          org: "Example SG",
          as: "AS64514 Example SG",
          asname: "EXAMPLE-SG",
          lat: 1.3521,
          lon: 103.8198,
          timezone: "Asia/Singapore",
        },
        sys_info: {
          name: "mock-sg-03",
          version: "1.9.0-mock",
          os_name: "Arch Linux",
          os_arch: "x86_64",
          os_family: "unix",
          os_release: "rolling",
          kernel_version: "6.11.5-arch1-1",
          cpu_num: 4,
          cpu_brand: "AMD EPYC 9654",
          cpu_vender_id: "AuthenticAMD",
          host_name: "mock-sg-03",
        },
        disks: [
          {
            name: "/dev/vda2",
            mount_point: "/",
            file_system: "btrfs",
            total: 60 * GB,
            used: 28 * GB,
            free: 32 * GB,
          },
        ],
      },
      {
        name: "mock-gb-04",
        alias: "Lyra-UK",
        type: "arm",
        location: "GB",
        notify: true,
        vnstat: false,
        online4: false,
        online6: true,
        uptime: "305 天",
        load_1: 0.08,
        load_5: 0.11,
        load_15: 0.09,
        ping_10010: 0,
        ping_189: 4,
        ping_10086: 0,
        time_10010: 178,
        time_189: 192,
        time_10086: 184,
        tcp_count: 54,
        udp_count: 6,
        process_count: 96,
        thread_count: 210,
        network_rx: 64_200,
        network_tx: 48_900,
        network_in: 145_000_000_000,
        network_out: 132_000_000_000,
        last_network_in: 98_000_000_000,
        last_network_out: 91_000_000_000,
        cpu: 8,
        memory_total: 2048 * 1024,
        memory_used: 410 * 1024,
        swap_total: 512 * 1024,
        swap_used: 0,
        hdd_total: 30 * 1024,
        hdd_used: 9 * 1024,
        gid: "edge",
        weight: 70,
        latest_ts: now,
        custom: "ipv6-only-edge",
        labels: "os=freebsd;spec=2C/2G/30G;ndd=2027/12/31",
        si: false,
        ip_info: {
          query: "2001:db8::40",
          source: "mock",
          continent: "Europe",
          country: "United Kingdom",
          region_name: "England",
          city: "London",
          isp: "Example EU IX",
          org: "Example UK",
          as: "AS64515 Example UK",
          asname: "EXAMPLE-UK",
          lat: 51.5072,
          lon: -0.1276,
          timezone: "Europe/London",
        },
        sys_info: {
          name: "mock-gb-04",
          version: "1.9.0-mock",
          os_name: "FreeBSD 14.1",
          os_arch: "aarch64",
          os_family: "unix",
          os_release: "14.1-RELEASE",
          kernel_version: "14.1-RELEASE-p5",
          cpu_num: 2,
          cpu_brand: "ARM Neoverse N1",
          cpu_vender_id: "ARM",
          host_name: "mock-gb-04",
        },
        disks: [
          {
            name: "zroot/ROOT/default",
            mount_point: "/",
            file_system: "zfs",
            total: 30 * GiB,
            used: 9 * GiB,
            free: 21 * GiB,
          },
        ],
      },
      {
        name: "mock-de-05",
        alias: "Helios-DE",
        type: "lxc",
        location: "DE",
        notify: false,
        vnstat: false,
        online4: false,
        online6: false,
        uptime: "-",
        load_1: 0,
        load_5: 0,
        load_15: 0,
        ping_10010: 0,
        ping_189: 0,
        ping_10086: 0,
        time_10010: 0,
        time_189: 0,
        time_10086: 0,
        tcp_count: 0,
        udp_count: 0,
        process_count: 0,
        thread_count: 0,
        network_rx: 0,
        network_tx: 0,
        network_in: 0,
        network_out: 0,
        last_network_in: 0,
        last_network_out: 0,
        cpu: 0,
        memory_total: 1024 * 1024,
        memory_used: 0,
        swap_total: 0,
        swap_used: 0,
        hdd_total: 20 * 1024,
        hdd_used: 0,
        gid: "edge",
        weight: 50,
        latest_ts: now - 3600,
        custom: "",
        labels: "os=alpine;spec=1C/1G/20G",
        si: false,
        ip_info: {
          query: "203.0.113.50",
          source: "mock",
          continent: "Europe",
          country: "Germany",
          region_name: "Hesse",
          city: "Frankfurt",
          isp: "Example DE Carrier",
          org: "Example DE",
          as: "AS64516 Example DE",
          asname: "EXAMPLE-DE",
          lat: 50.1109,
          lon: 8.6821,
          timezone: "Europe/Berlin",
        },
        sys_info: {
          name: "mock-de-05",
          version: "1.9.0-mock",
          os_name: "Alpine Linux 3.20",
          os_arch: "x86_64",
          os_family: "unix",
          os_release: "3.20.3",
          kernel_version: "6.6.52-0-virt",
          cpu_num: 1,
          cpu_brand: "Intel Xeon E5-2680 v4",
          cpu_vender_id: "GenuineIntel",
          host_name: "mock-de-05",
        },
        disks: [
          {
            name: "/dev/sda1",
            mount_point: "/",
            file_system: "ext4",
            total: 20 * GiB,
            used: 4 * GiB,
            free: 16 * GiB,
          },
        ],
      },
    ],
  };
}

function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw ? (JSON.parse(raw) as Record<string, unknown>) : {});
      } catch {
        resolve({});
      }
    });
  });
}

function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(body));
}

export function isAuthorizedForMock(
  authHeader: string | undefined,
  hybrid: boolean
): boolean {
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return false;
  }
  const token = authHeader.slice("Bearer ".length).trim();
  if (!token) {
    return false;
  }
  return hybrid ? true : token === MOCK_TOKEN;
}

export function devMockPlugin(options: DevMockOptions = {}): Plugin {
  const hybrid = Boolean(options.hybrid);
  const passkeyEnabled = process.env.SSR_MOCK_PASSKEY !== "0";
  const passkeys: MockPasskey[] = [
    {
      id: "pk-macbook-touchid",
      name: "MacBook Pro Touch ID",
      created_at: Math.floor(Date.now() / 1000) - 86400 * 14,
      last_used_at: Math.floor(Date.now() / 1000) - 3600 * 2,
    },
    {
      id: "pk-yubikey-5c",
      name: "YubiKey 5C Backup",
      created_at: Math.floor(Date.now() / 1000) - 86400 * 3,
      last_used_at: null,
    },
  ];
  const pendingRegisterNames = new Map<string, string>();
  const pendingLoginChallenges = new Set<string>();

  return {
    name: "ssr-dev-mock",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = (req.url ?? "").split("?")[0];
        const method = req.method ?? "GET";

        // 1. Stats endpoints are ALWAYS mocked whenever SSR_MOCK=1
        if (url === "/json/stats.json" && method === "GET") {
          const full = buildMockServers();
          const publicServers = full.servers.map(
            ({ ip_info: _i, sys_info: _s, disks: _d, ...rest }) => rest
          );
          return sendJson(res, 200, {
            updated: full.updated,
            servers: publicServers,
          });
        }

        if (url === "/api/admin/stats.json" && method === "GET") {
          if (!isAuthorizedForMock(req.headers.authorization, hybrid)) {
            return sendJson(res, 401, { error: "未授权或登录已过期" });
          }
          return sendJson(res, 200, buildMockServers());
        }

        // 2. Hybrid mode: proxy authorize & all passkey endpoints to real SSR_API
        if (hybrid) {
          return next();
        }

        // 3. Pure mock mode: mock authorize & all passkey endpoints
        if (url === "/api/admin/authorize" && method === "POST") {
          const body = await readJsonBody(req);
          if (body.username === "admin" && body.password === "admin") {
            return sendJson(res, 200, {
              access_token: MOCK_TOKEN,
              token_type: "Bearer",
            });
          }
          return sendJson(res, 401, {
            error: "用户名或密码错误（dev mock 默认账号 admin / admin）",
          });
        }

        if (url === "/api/admin/passkey/status" && method === "GET") {
          return sendJson(res, 200, { enabled: passkeyEnabled });
        }

        if (url === "/api/admin/passkey/login/start" && method === "POST") {
          if (!passkeyEnabled) {
            return sendJson(res, 400, { error: "Passkey 登录未启用" });
          }
          const challengeId = `mock-login-${Date.now()}`;
          pendingLoginChallenges.add(challengeId);
          return sendJson(res, 200, {
            challenge_id: challengeId,
            options: {
              publicKey: {
                challenge: "bW9jay1sb2dpbi1jaGFsbGVuZ2U",
                rpId: "localhost",
                timeout: 60000,
                userVerification: "preferred",
              },
            },
          });
        }

        if (url === "/api/admin/passkey/login/finish" && method === "POST") {
          const body = await readJsonBody(req);
          const challengeId = String(body.challenge_id ?? "");
          if (!pendingLoginChallenges.has(challengeId) || !body.credential) {
            return sendJson(res, 400, {
              error: "无效或已过期的 Passkey 登录挑战",
            });
          }
          pendingLoginChallenges.delete(challengeId);
          return sendJson(res, 200, {
            access_token: MOCK_TOKEN,
            token_type: "Bearer",
          });
        }

        if (url.startsWith("/api/admin/")) {
          if (!isAuthorizedForMock(req.headers.authorization, false)) {
            return sendJson(res, 401, { error: "未授权或登录已过期" });
          }

          if (url === "/api/admin/passkeys" && method === "GET") {
            return sendJson(res, 200, passkeys);
          }

          if (
            url === "/api/admin/passkeys/register/start" &&
            method === "POST"
          ) {
            const body = await readJsonBody(req);
            const name = String(body.name ?? "").trim();
            if (!name) {
              return sendJson(res, 400, { error: "Passkey 名称不能为空" });
            }
            const challengeId = `mock-reg-${Date.now()}`;
            pendingRegisterNames.set(challengeId, name);
            return sendJson(res, 200, {
              challenge_id: challengeId,
              options: {
                publicKey: {
                  challenge: "bW9jay1yZWdpc3Rlci1jaGFsbGVuZ2U",
                  rp: { name: "ServerStatus-Rust", id: "localhost" },
                  user: {
                    id: "YWRtaW4",
                    name: "admin",
                    displayName: "Admin",
                  },
                  pubKeyCredParams: [{ alg: -7, type: "public-key" }],
                  timeout: 60000,
                  attestation: "none",
                },
              },
            });
          }

          if (
            url === "/api/admin/passkeys/register/finish" &&
            method === "POST"
          ) {
            const body = await readJsonBody(req);
            const challengeId = String(body.challenge_id ?? "");
            if (!pendingRegisterNames.has(challengeId) || !body.credential) {
              return sendJson(res, 400, {
                error: "无效或已过期的 Passkey 注册挑战",
              });
            }
            const name = pendingRegisterNames.get(challengeId) ?? "New Passkey";
            pendingRegisterNames.delete(challengeId);
            const item: MockPasskey = {
              id: `pk-${Date.now()}`,
              name,
              created_at: Math.floor(Date.now() / 1000),
              last_used_at: null,
            };
            passkeys.unshift(item);
            return sendJson(res, 200, item);
          }

          const deleteMatch = url.match(/^\/api\/admin\/passkeys\/([^/]+)$/);
          if (deleteMatch && method === "DELETE") {
            const id = decodeURIComponent(deleteMatch[1]);
            const idx = passkeys.findIndex((p) => p.id === id);
            if (idx === -1) {
              return sendJson(res, 404, { error: "Passkey 不存在" });
            }
            passkeys.splice(idx, 1);
            return sendJson(res, 200, { ok: true });
          }

          return sendJson(res, 404, { error: "未找到对应接口" });
        }

        next();
      });
    },
  };
}
