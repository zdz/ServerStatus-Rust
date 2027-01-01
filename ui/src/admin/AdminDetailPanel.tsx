import { createMemo, createSignal, For, onSettled, Show } from "solid-js";
import { AlertCircleIcon, RefreshIcon } from "../components/Icons";
import Loader from "../components/loader";
import OsIcon from "../components/osIcon";
import { bytes2human, formatDateTime, parseLabels } from "../components/utils";
import { AdminApiError, getAdminStats } from "./api";
import type { AdminHostData, DiskInfo, IpInfo, SysInfo } from "./types";

function formatUnixSeconds(ts?: number): string {
  if (!ts || ts <= 0) {
    return "-";
  }
  return formatDateTime(new Date(ts * 1000));
}

function formatFullGeoPath(info?: IpInfo | null): string {
  if (!info) return "";
  return [info.continent, info.country, info.region_name, info.city]
    .map((s) => (typeof s === "string" ? s.trim() : ""))
    .filter((s) => s.length > 0)
    .join(" / ");
}

function getIpDetailLines(info?: IpInfo | null): string[] {
  if (!info) return [];
  return [info.isp, info.org, info.as, info.asname]
    .map((s) => (typeof s === "string" ? s.trim() : ""))
    .filter((s) => s.length > 0);
}

function formatOsMeta(info?: SysInfo | null): string {
  if (!info) return "";
  return [info.os_family, info.os_release, info.os_arch]
    .map((s) => (typeof s === "string" ? s.trim() : ""))
    .filter((s) => s.length > 0)
    .join(" · ");
}

function formatCpuLine(info?: SysInfo | null): string {
  if (!info) return "";
  const cores =
    typeof info.cpu_num === "number" && info.cpu_num > 0
      ? `${info.cpu_num}C`
      : "";
  const brand = typeof info.cpu_brand === "string" ? info.cpu_brand.trim() : "";
  const vendor =
    typeof info.cpu_vender_id === "string" ? info.cpu_vender_id.trim() : "";
  return [cores, brand, vendor].filter(Boolean).join(" · ");
}

function inferOsKey(host: AdminHostData): string | undefined {
  const fromLabels = parseLabels(host.labels).get("os");
  if (fromLabels) return fromLabels;
  const osName = host.sys_info?.os_name?.toLowerCase() ?? "";
  if (osName.includes("debian")) return "debian";
  if (osName.includes("ubuntu")) return "ubuntu";
  if (osName.includes("centos")) return "centos";
  if (osName.includes("arch")) return "arch";
  if (osName.includes("alpine")) return "alpine";
  if (osName.includes("freebsd")) return "freebsd";
  if (osName.includes("windows")) return "windows";
  if (osName.includes("mac")) return "macos";
  return osName ? "linux" : undefined;
}

function DiskList(props: { disks?: DiskInfo[] | null; si: boolean }) {
  const list = () => props.disks ?? [];
  const siFlag = () => (props.si ? 1 : 0);

  return (
    <Show
      when={list().length > 0}
      fallback={<span class="text-[#57606a] dark:text-[#8b949e]">-</span>}
    >
      <div class="space-y-1.5 font-mono text-xs tabular-nums">
        <For each={list()}>
          {(disk) => (
            <div class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
              <div class="min-w-0 truncate">
                <span class="font-medium text-[#1f2328] dark:text-[#e6edf3]">
                  {disk.mount_point}
                </span>
                <span class="mx-1.5 opacity-35" aria-hidden="true">
                  ·
                </span>
                <span class="text-[11px] text-[#57606a] dark:text-[#8b949e]">
                  {disk.file_system}
                </span>
                <span class="ml-1.5 text-[11px] text-[#57606a]/85 dark:text-[#8b949e]/85">
                  {disk.name}
                </span>
              </div>
              <div class="shrink-0 whitespace-nowrap text-[11px]">
                <span class="text-[#1f2328] dark:text-[#e6edf3]">
                  {bytes2human(disk.used, 2, siFlag())}
                </span>
                <span class="mx-1 opacity-40" aria-hidden="true">
                  /
                </span>
                <span class="text-[#57606a] dark:text-[#8b949e]">
                  {bytes2human(disk.total, 2, siFlag())}
                </span>
                <span class="ml-1.5 text-[#57606a]/85 dark:text-[#8b949e]/85">
                  余 {bytes2human(disk.free, 2, siFlag())}
                </span>
              </div>
            </div>
          )}
        </For>
      </div>
    </Show>
  );
}

function NodeCell(props: { host: AdminHostData; index: number }) {
  const isOnline = () => props.host.online4 || props.host.online6;
  const version = () => props.host.sys_info?.version?.trim() ?? "";
  const hostName = () => props.host.sys_info?.host_name?.trim() ?? "";

  return (
    <div class="space-y-1">
      <div class="flex items-center gap-1.5">
        <span class="font-mono text-[11px] text-[#57606a] tabular-nums dark:text-[#8b949e]">
          #{props.index}
        </span>
        <span
          class={[
            "inline-block h-2 w-2 shrink-0 rounded-full",
            isOnline()
              ? "bg-emerald-500 dark:bg-[#3bd672]"
              : "border border-rose-500 dark:border-[#f87171]",
          ]}
          aria-label={isOnline() ? "在线" : "离线"}
        />
        <span class="font-medium text-[#1f2328] dark:text-[#e6edf3]">
          {props.host.alias || props.host.name}
        </span>
        <Show when={props.host.location}>
          <span class="font-mono text-[11px] text-[#57606a] dark:text-[#8b949e]">
            {props.host.location}
          </span>
        </Show>
      </div>
      <div class="flex flex-wrap items-center gap-x-1.5 font-mono text-[11px] text-[#57606a] tabular-nums dark:text-[#8b949e]">
        <span>{props.host.name}</span>
        <span class="opacity-35" aria-hidden="true">
          ·
        </span>
        <span>{props.host.uptime || "-"}</span>
      </div>
      <Show when={version() || hostName()}>
        <div class="flex flex-wrap items-center gap-x-1.5 font-mono text-[11px] text-[#57606a]/85 dark:text-[#8b949e]/85">
          <Show when={version()}>
            <span>v{version().replace(/^v/i, "")}</span>
          </Show>
          <Show when={version() && hostName()}>
            <span class="opacity-35" aria-hidden="true">
              ·
            </span>
          </Show>
          <Show when={hostName()}>
            <span>host: {hostName()}</span>
          </Show>
        </div>
      </Show>
    </div>
  );
}

function NetworkCell(props: { info?: IpInfo | null }) {
  const geo = createMemo(() => formatFullGeoPath(props.info));
  const detailLines = createMemo(() => getIpDetailLines(props.info));

  return (
    <Show
      when={props.info?.query || geo() || detailLines().length > 0}
      fallback={<span class="text-[#57606a] dark:text-[#8b949e]">-</span>}
    >
      <div class="space-y-0.5 font-mono text-xs">
        <div class="text-[#1f2328] dark:text-[#e6edf3]">
          {props.info?.query || "-"}
        </div>
        <Show when={geo()}>
          <div class="text-[11px] text-[#57606a] dark:text-[#8b949e]">
            {geo()}
          </div>
        </Show>
        <Show when={detailLines().length > 0}>
          <div class="text-[11px] text-[#57606a]/85 dark:text-[#8b949e]/85">
            {detailLines().join(" · ")}
          </div>
        </Show>
      </div>
    </Show>
  );
}

function SystemCell(props: { host: AdminHostData }) {
  const info = () => props.host.sys_info;
  const osMeta = createMemo(() => formatOsMeta(info()));
  const cpuLine = createMemo(() => formatCpuLine(info()));
  const osKey = createMemo(() => inferOsKey(props.host));

  return (
    <Show
      when={info()}
      fallback={<span class="text-[#57606a] dark:text-[#8b949e]">-</span>}
    >
      {(sys) => (
        <div class="space-y-0.5 text-xs">
          <div class="flex flex-wrap items-center gap-1.5">
            <Show when={osKey()}>
              <OsIcon
                os={osKey()}
                class="h-3.5 w-3.5 shrink-0 text-[#57606a] dark:text-[#8b949e]"
              />
            </Show>
            <span class="font-medium text-[#1f2328] dark:text-[#e6edf3]">
              {sys().os_name || "-"}
            </span>
            <Show when={osMeta()}>
              <span class="font-mono text-[11px] text-[#57606a] dark:text-[#8b949e]">
                {osMeta()}
              </span>
            </Show>
          </div>
          <Show when={sys().kernel_version}>
            <div class="font-mono text-[11px] text-[#57606a] dark:text-[#8b949e]">
              {sys().kernel_version}
            </div>
          </Show>
          <Show when={cpuLine()}>
            <div class="font-mono text-[11px] text-[#57606a]/85 dark:text-[#8b949e]/85">
              {cpuLine()}
            </div>
          </Show>
        </div>
      )}
    </Show>
  );
}

export function AdminDetailPanel(props: { onUnauthorized: () => void }) {
  const [servers, setServers] = createSignal<AdminHostData[]>([]);
  const [updated, setUpdated] = createSignal(0);
  const [loading, setLoading] = createSignal(true);
  const [error, setError] = createSignal<string | null>(null);

  const load = async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const data = await getAdminStats(props.onUnauthorized, signal);
      setServers(Array.isArray(data?.servers) ? data.servers : []);
      setUpdated(typeof data?.updated === "number" ? data.updated : 0);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      setError(
        err instanceof AdminApiError ? err.message : "加载技术参数失败"
      );
    } finally {
      setLoading(false);
    }
  };

  onSettled(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  });

  const onlineCount = createMemo(
    () => servers().filter((s) => s.online4 || s.online6).length
  );

  return (
    <div class="space-y-2">
      <div class="flex flex-wrap items-center justify-between gap-2 px-1">
        <div class="text-xs text-[#57606a] tabular-nums dark:text-[#8b949e]">
          共{" "}
          <span class="font-semibold text-[#1f2328] dark:text-[#e6edf3]">
            {servers().length}
          </span>{" "}
          台 · 在线{" "}
          <span class="font-semibold text-emerald-600 dark:text-[#4ade80]">
            {onlineCount()}
          </span>{" "}
          台
          <Show when={updated() > 0}>
            <span> · 更新于 {formatUnixSeconds(updated())}</span>
          </Show>
        </div>

        <button
          type="button"
          disabled={loading()}
          onClick={() => void load()}
          class="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-2 text-xs font-medium text-[#57606a] transition-colors hover:bg-[#e8ecf0] hover:text-[#1f2328] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 disabled:opacity-60 dark:text-[#8b949e] dark:hover:bg-[#161b22] dark:hover:text-[#e6edf3] dark:focus-visible:outline-[#4ade80]"
        >
          <RefreshIcon
            class={`h-3.5 w-3.5${loading() ? " animate-spin" : ""}`}
          />
          <span>刷新</span>
        </button>
      </div>

      <Show when={error()}>
        {(msg) => (
          <div
            role="alert"
            class="flex items-start gap-2 rounded-md bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300"
          >
            <AlertCircleIcon class="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{msg()}</span>
          </div>
        )}
      </Show>

      <Show
        when={!loading() || servers().length > 0}
        fallback={
          <div class="flex justify-center py-12">
            <Loader />
          </div>
        }
      >
        <Show
          when={servers().length > 0}
          fallback={
            <div class="py-12 text-center text-sm text-[#57606a] dark:text-[#8b949e]">
              暂无主机数据
            </div>
          }
        >
          {/* Desktop: borderless minimalist 4-column table with full fields */}
          <div class="hidden w-full overflow-x-auto lg:block">
            <table class="w-full border-collapse text-left text-xs">
              <thead>
                <tr class="h-10 border-b border-[#d0d7de] text-[13px] font-medium text-[#57606a] dark:border-[#30363d] dark:text-[#8b949e]">
                  <th scope="col" class="whitespace-nowrap py-2 pl-2 pr-4">
                    节点
                  </th>
                  <th scope="col" class="whitespace-nowrap px-4 py-2">
                    IP / 网络
                  </th>
                  <th scope="col" class="whitespace-nowrap px-4 py-2">
                    系统 / 硬件
                  </th>
                  <th scope="col" class="whitespace-nowrap py-2 pl-4 pr-2">
                    磁盘
                  </th>
                </tr>
              </thead>
              <tbody>
                <For each={servers()}>
                  {(host, idx) => {
                    const isOnline = () => host.online4 || host.online6;
                    return (
                      <tr
                        class={[
                          "bg-transparent hover:bg-slate-200/45 dark:hover:bg-[#161b22]",
                          {
                            "border-t border-[#d0d7de]/75 dark:border-[#30363d]/75":
                              idx() > 0,
                            "opacity-65": !isOnline(),
                          },
                        ]}
                      >
                        <td class="whitespace-nowrap py-3.5 pl-2 pr-4 align-top">
                          <NodeCell host={host} index={idx()} />
                        </td>
                        <td class="max-w-[300px] px-4 py-3.5 align-top">
                          <NetworkCell info={host.ip_info} />
                        </td>
                        <td class="max-w-[320px] px-4 py-3.5 align-top">
                          <SystemCell host={host} />
                        </td>
                        <td class="min-w-[290px] py-3.5 pl-4 pr-2 align-top">
                          <DiskList disks={host.disks} si={host.si} />
                        </td>
                      </tr>
                    );
                  }}
                </For>
              </tbody>
            </table>
          </div>

          {/* Mobile / Tablet: borderless hairline-divided rows */}
          <div class="divide-y divide-[#d0d7de]/75 border-t border-[#d0d7de] dark:divide-[#30363d]/75 dark:border-[#30363d] lg:hidden">
            <For each={servers()}>
              {(host, idx) => {
                const isOnline = () => host.online4 || host.online6;
                return (
                  <article
                    class={[
                      "space-y-2.5 py-3.5",
                      { "opacity-65": !isOnline() },
                    ]}
                  >
                    <NodeCell host={host} index={idx()} />
                    <div class="grid gap-2.5 pl-1 sm:grid-cols-2">
                      <div>
                        <div class="mb-0.5 text-[11px] font-medium text-[#57606a]/80 dark:text-[#8b949e]/80">
                          IP / 网络
                        </div>
                        <NetworkCell info={host.ip_info} />
                      </div>
                      <div>
                        <div class="mb-0.5 text-[11px] font-medium text-[#57606a]/80 dark:text-[#8b949e]/80">
                          系统 / 硬件
                        </div>
                        <SystemCell host={host} />
                      </div>
                    </div>
                    <div class="pl-1">
                      <div class="mb-0.5 text-[11px] font-medium text-[#57606a]/80 dark:text-[#8b949e]/80">
                        磁盘
                      </div>
                      <DiskList disks={host.disks} si={host.si} />
                    </div>
                  </article>
                );
              }}
            </For>
          </div>
        </Show>
      </Show>
    </div>
  );
}
