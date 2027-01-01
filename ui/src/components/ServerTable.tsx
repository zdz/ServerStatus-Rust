import { createEffect, createMemo, createSignal, For, onSettled, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { Collapsible, CollapsiblePanel } from "@ui-sdk/solid/collapsible";
import {
  createTooltipController,
  Tooltip,
  TooltipContent,
  type TooltipController,
} from "@ui-sdk/solid/tooltip";
import CountryFlag from "./flags";
import { CalendarIcon, ElectronicsIcon, ServerStackIcon } from "./Icons";
import Loader from "./loader";
import OnlineTag from "./OnlineTag";
import OsIcon from "./osIcon";
import type { FeedState, HostData, ServerStatusProps } from "./payload";
import { OfflineIcon, PingBar, UsageBar } from "./UsageBar";
import {
  bytes2human,
  formatDateTime,
  parseLabels,
  withUniqueKeys,
} from "./utils";

function TdTraffic(props: { host: HostData; rx: number; tx: number }) {
  const isOnline = () => props.host.online4 || props.host.online6;
  const rx = () => Math.max(0, props.rx);
  const tx = () => Math.max(0, props.tx);
  const si = () => (props.host.si ? 1 : 0);

  return (
    <div class="mx-auto w-[112px] text-xs sm:w-[126px] sm:text-[13px] lg:w-[130px] xl:w-[144px] xl:text-sm">
      <Show
        when={isOnline()}
        fallback={<div class="text-[#57606a] dark:text-[#8b949e]">-</div>}
      >
        <div class="grid w-full grid-cols-[1fr_auto_1fr] items-center gap-0.5 tabular-nums sm:gap-1">
          <div class="truncate text-right">{bytes2human(rx(), 1, si())}</div>
          <div class="text-[#57606a]/50 dark:text-[#8b949e]/50" aria-hidden="true">
            |
          </div>
          <div class="truncate text-left">{bytes2human(tx(), 1, si())}</div>
        </div>
      </Show>
    </div>
  );
}

function DetailSep(props: { char?: string }) {
  return (
    <span class="mx-1 opacity-40" aria-hidden="true">
      {props.char ?? "/"}
    </span>
  );
}

function MetaDot() {
  return (
    <span class="opacity-35" aria-hidden="true">
      ·
    </span>
  );
}

function InlineTrafficValue(props: { host: HostData; rx: number; tx: number }) {
  const isOnline = () => props.host.online4 || props.host.online6;
  const si = () => (props.host.si ? 1 : 0);

  return (
    <Show when={isOnline()} fallback="-">
      <span>{bytes2human(Math.max(0, props.rx), 1, si())}</span>
      <DetailSep char="|" />
      <span>{bytes2human(Math.max(0, props.tx), 1, si())}</span>
    </Show>
  );
}

function HostLabels(props: { host: HostData }) {
  const rawLabels = createMemo(() => props.host.labels);
  const labels = createMemo(() => parseLabels(rawLabels()));

  return (
    <>
      <Show when={labels().has("os")}>
        <MetaDot />
        <OsIcon os={labels().get("os")} class="h-3.5 w-3.5 shrink-0" />
      </Show>

      <Show when={props.host.gid.length > 0}>
        <MetaDot />
        <span class="inline-flex items-center gap-1">
          <ServerStackIcon class="h-3.5 w-3.5 shrink-0" />
          <span>{props.host.gid}</span>
        </span>
      </Show>

      <Show when={labels().has("spec")}>
        <MetaDot />
        <span class="inline-flex items-center gap-1">
          <ElectronicsIcon class="h-3.5 w-3.5 shrink-0" />
          <span>{labels().get("spec")}</span>
        </span>
      </Show>

      <Show when={labels().has("ndd")}>
        <MetaDot />
        <span class="inline-flex items-center gap-1">
          <CalendarIcon class="h-3.5 w-3.5 shrink-0" />
          <span>{props.host.labels ? labels().get("ndd") : ""}</span>
        </span>
      </Show>
    </>
  );
}

function DetailRow(props: {
  label: string;
  children: JSX.Element;
  class?: string;
}) {
  return (
    <div
      class={[
        "grid grid-cols-[minmax(0,42%)_minmax(0,58%)] items-baseline gap-x-3 leading-6 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]",
        props.class,
      ]}
    >
      <span class="text-right text-[13px] text-[#57606a] dark:text-[#8b949e]">
        {props.label}
      </span>
      <span class="text-left font-mono text-[13px] text-[#1f2328] tabular-nums dark:text-[#e6edf3]">
        {props.children}
      </span>
    </div>
  );
}

function ServerRow(props: {
  host: HostData;
  index: number;
  tooltip: TooltipController<string>;
}) {
  const [open, setOpen] = createSignal(false);
  const isOnline = () => props.host.online4 || props.host.online6;

  // 节点掉线时收起详情，避免重新上线后自动展开
  createEffect(isOnline, (online) => {
    if (!online) {
      setOpen(false);
    }
  });

  const toggleDetails = () => {
    if (!isOnline()) {
      return;
    }
    setOpen((v) => !v);
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      toggleDetails();
    }
  };

  return (
    <>
      <tr
        id={`r-${props.index}`}
        tabindex={isOnline() ? 0 : undefined}
        aria-expanded={isOnline() ? (open() ? "true" : "false") : undefined}
        onClick={toggleDetails}
        onKeyDown={handleKeyDown}
        class={[
          "h-[44px] bg-transparent text-[13px] text-[#1f2328] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-emerald-600 dark:text-[#e6edf3] dark:focus-visible:outline-[#4ade80] md:text-sm",
          {
            "cursor-pointer hover:bg-slate-200/50 dark:hover:bg-[#161b22]":
              isOnline(),
            "opacity-65": !isOnline(),
            "border-t border-[#d0d7de]/75 dark:border-[#30363d]/75":
              props.index > 0,
            "bg-slate-200/45 dark:bg-[#161b22]/80": isOnline() && open(),
          },
        ]}
      >
        <td class="py-2 pl-1 pr-1 sm:pl-3 sm:pr-2">
          <div class="mx-auto max-w-[58px] truncate font-medium sm:max-w-[140px]">
            {props.host.alias}
          </div>
        </td>
        <td class="hidden px-1.5 py-2 lg:table-cell">
          <div class="mx-auto flex w-[36px] items-center justify-center gap-0.5">
            <OnlineTag
              online={props.host.online4}
              label="IPv4"
              tooltip={props.tooltip}
            />
            <OnlineTag
              online={props.host.online6}
              label="IPv6"
              tooltip={props.tooltip}
            />
          </div>
        </td>
        <td class="hidden whitespace-nowrap px-1.5 py-2 lg:table-cell">
          <div class="mx-auto w-[68px] truncate">
            <Show when={isOnline()} fallback={<OfflineIcon />}>
              {props.host.uptime}
            </Show>
          </div>
        </td>
        <td class="px-1 py-2">
          <div class="mx-auto w-[28px]">
            <CountryFlag cc={props.host.location} tooltip={props.tooltip} />
          </div>
        </td>
        <td class="hidden whitespace-nowrap px-1.5 py-2 text-[#57606a] dark:text-[#8b949e] lg:table-cell">
          <div class="mx-auto w-[44px] truncate">
            {isOnline() ? props.host.type : "-"}
          </div>
        </td>
        <td class="hidden whitespace-nowrap px-1.5 py-2 tabular-nums sm:table-cell">
          <div class="mx-auto w-[46px]">
            {isOnline() ? props.host.load_1.toFixed(2) : "-"}
          </div>
        </td>
        <td class="hidden whitespace-nowrap px-1 py-2 md:table-cell lg:px-1.5">
          <TdTraffic
            host={props.host}
            rx={props.host.network_in - props.host.last_network_in}
            tx={props.host.network_out - props.host.last_network_out}
          />
        </td>
        <td class="whitespace-nowrap px-1 py-2 lg:px-1.5">
          <TdTraffic
            host={props.host}
            rx={props.host.network_rx}
            tx={props.host.network_tx}
          />
        </td>
        <td class="hidden whitespace-nowrap px-1 py-2 md:table-cell lg:px-1.5">
          <TdTraffic
            host={props.host}
            rx={props.host.network_in}
            tx={props.host.network_out}
          />
        </td>
        <td class="px-0.5 py-2 sm:px-1 lg:px-1.5">
          <div class="mx-auto w-[38px] sm:w-[54px] lg:w-[66px] xl:w-[74px]">
            <UsageBar host={props.host} metric="cpu" />
          </div>
        </td>
        <td class="px-0.5 py-2 sm:px-1 lg:px-1.5">
          <div class="mx-auto w-[38px] sm:w-[54px] lg:w-[66px] xl:w-[74px]">
            <UsageBar host={props.host} metric="mem" />
          </div>
        </td>
        <td class="py-2 pl-0.5 pr-1 sm:px-1 lg:px-1.5">
          <div class="mx-auto w-[38px] sm:w-[54px] lg:w-[66px] xl:w-[74px]">
            <UsageBar host={props.host} metric="hdd" />
          </div>
        </td>
        <td class="hidden py-2 pl-1.5 pr-2 xl:table-cell">
          <div class="mx-auto w-[142px]">
            <PingBar host={props.host} tooltip={props.tooltip} />
          </div>
        </td>
      </tr>

      <tr id={`r-${props.index}-expand`}>
        <td colspan={13} class="p-0">
          <Collapsible
            open={isOnline() && open()}
            onOpenChange={(next) => setOpen(next)}
            disabled={!isOnline()}
          >
            <CollapsiblePanel>
              <div class="bg-slate-200/45 px-3 py-3 dark:bg-[#161b22]/60 sm:px-6">
                <div class="mx-auto max-w-2xl space-y-0.5">
                  <DetailRow label="负载">
                    <span>{props.host.load_1.toFixed(2)}</span>
                    <DetailSep />
                    <span class="text-[#57606a] dark:text-[#8b949e]">
                      {props.host.load_5.toFixed(2)}
                    </span>
                    <DetailSep />
                    <span class="text-[#57606a] dark:text-[#8b949e]">
                      {props.host.load_15.toFixed(2)}
                    </span>
                  </DetailRow>
                  <DetailRow label="内存">
                    <span>{bytes2human(props.host.memory_used * 1024)}</span>
                    <DetailSep />
                    <span class="text-[#57606a] dark:text-[#8b949e]">
                      {bytes2human(props.host.memory_total * 1024)}
                    </span>
                  </DetailRow>
                  <DetailRow label="交换分区">
                    <span>
                      {bytes2human(
                        props.host.swap_used * 1024,
                        2,
                        props.host.si ? 1 : 0
                      )}
                    </span>
                    <DetailSep />
                    <span class="text-[#57606a] dark:text-[#8b949e]">
                      {bytes2human(
                        props.host.swap_total * 1024,
                        2,
                        props.host.si ? 1 : 0
                      )}
                    </span>
                  </DetailRow>
                  <DetailRow label="硬盘">
                    <span>
                      {bytes2human(
                        props.host.hdd_used *
                          (props.host.si ? 1000 * 1000 : 1024 * 1024),
                        2,
                        props.host.si ? 1 : 0
                      )}
                    </span>
                    <DetailSep />
                    <span class="text-[#57606a] dark:text-[#8b949e]">
                      {bytes2human(
                        props.host.hdd_total *
                          (props.host.si ? 1000 * 1000 : 1024 * 1024),
                        2,
                        props.host.si ? 1 : 0
                      )}
                    </span>
                  </DetailRow>
                  <DetailRow label="TCP/UDP/进/线">
                    <span>{props.host.tcp_count}</span>
                    <DetailSep />
                    <span>{props.host.udp_count}</span>
                    <DetailSep />
                    <span>{props.host.process_count}</span>
                    <DetailSep />
                    <span>{props.host.thread_count}</span>
                  </DetailRow>
                  <DetailRow label="时延(联/电/移)">
                    <span>{props.host.time_10010}</span>
                    <span class="ml-0.5 text-xs text-[#57606a] dark:text-[#8b949e]">
                      ms
                    </span>
                    <DetailSep />
                    <span>{props.host.time_189}</span>
                    <span class="ml-0.5 text-xs text-[#57606a] dark:text-[#8b949e]">
                      ms
                    </span>
                    <DetailSep />
                    <span>{props.host.time_10086}</span>
                    <span class="ml-0.5 text-xs text-[#57606a] dark:text-[#8b949e]">
                      ms
                    </span>
                  </DetailRow>
                  <DetailRow class="xl:hidden" label="丢包(联/电/移)">
                    <span>{props.host.ping_10010.toFixed(0)}%</span>
                    <DetailSep />
                    <span>{props.host.ping_189.toFixed(0)}%</span>
                    <DetailSep />
                    <span>{props.host.ping_10086.toFixed(0)}%</span>
                  </DetailRow>
                  <DetailRow class="md:hidden" label="月流量">
                    <InlineTrafficValue
                      host={props.host}
                      rx={props.host.network_in - props.host.last_network_in}
                      tx={props.host.network_out - props.host.last_network_out}
                    />
                  </DetailRow>
                  <DetailRow class="md:hidden" label="总流量">
                    <InlineTrafficValue
                      host={props.host}
                      rx={props.host.network_in}
                      tx={props.host.network_out}
                    />
                  </DetailRow>
                </div>

                <div class="mt-2.5 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 border-t border-[#d0d7de]/70 pt-2 font-mono text-xs text-[#57606a] dark:border-[#30363d]/70 dark:text-[#8b949e]">
                  <span class="font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                    #{props.index}
                  </span>
                  <HostLabels host={props.host} />
                </div>
              </div>
            </CollapsiblePanel>
          </Collapsible>
        </td>
      </tr>
    </>
  );
}

type ServerTableProps = ServerStatusProps & {
  feed: FeedState;
  staleAfterMs: number;
};

export function ServerTable(props: ServerTableProps) {
  const rows = createMemo(() => withUniqueKeys(props.servers));
  const tooltip = createTooltipController<string>();
  const lastUpdated = () =>
    props.updated > 0 ? formatDateTime(new Date(props.updated * 1000)) : "-";

  // 每秒走一次的本机时钟，用来判断数据是否过期
  const [now, setNow] = createSignal(Date.now());
  onSettled(() => {
    const clock = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(clock);
  });
  const staleSeconds = () =>
    props.feed.loaded && now() - props.feed.lastOk > props.staleAfterMs
      ? Math.floor((now() - props.feed.lastOk) / 1000)
      : 0;

  return (
    <div class="w-full">
      <Show when={staleSeconds() > 0}>
        <p
          role="status"
          class="mb-2 mt-3 rounded-md border border-[#d4a72c] bg-[#fff8c5] px-3 py-2 text-[13px] text-[#6a4300] dark:border-[#bb8009] dark:bg-[#2d2305] dark:text-[#e3b341]"
        >
          数据已过期：{staleSeconds()} 秒没有从服务端拿到新数据，下表是最后更新时的状态，正在重试…
        </p>
      </Show>
      <div class="w-full">
        <Show
          when={props.servers.length > 0}
          fallback={
            <div class="flex justify-center py-12">
              <Show
                when={props.feed.loaded || props.feed.failing}
                fallback={<Loader />}
              >
                <p
                  role={props.feed.loaded ? "status" : "alert"}
                  class="text-sm text-[#57606a] dark:text-[#8b949e]"
                >
                  {props.feed.loaded
                    ? "暂无节点数据"
                    : "无法获取节点数据，正在重试…"}
                </p>
              </Show>
            </div>
          }
        >
          <table
            id="ssr-table"
            class="w-full border-collapse text-center tabular-nums"
          >
            <caption class="sr-only">
              服务器节点实时状态监控列表（包含协议、在线时长、位置、负载、网络流量、处理器、内存、硬盘与三网丢包率）
            </caption>
            <thead>
              <tr class="h-10 border-b border-[#d0d7de] text-[13px] font-medium text-[#57606a] dark:border-[#30363d] dark:text-[#8b949e]">
                <th scope="col" class="whitespace-nowrap pl-2 pr-1 sm:pl-3 sm:pr-2">
                  节点
                </th>
                <th scope="col" class="hidden whitespace-nowrap px-1.5 lg:table-cell">
                  协议
                </th>
                <th scope="col" class="hidden whitespace-nowrap px-1.5 lg:table-cell">
                  在线
                </th>
                <th scope="col" class="whitespace-nowrap px-1">
                  位置
                </th>
                <th scope="col" class="hidden whitespace-nowrap px-1.5 lg:table-cell">
                  类型
                </th>
                <th scope="col" class="hidden whitespace-nowrap px-1.5 sm:table-cell">
                  负载
                </th>
                <th scope="col" class="hidden whitespace-nowrap px-1.5 md:table-cell">
                  月流量 ↓|↑
                </th>
                <th scope="col" class="whitespace-nowrap px-1 sm:px-1.5">
                  网络 ↓|↑
                </th>
                <th scope="col" class="hidden whitespace-nowrap px-1.5 md:table-cell">
                  总流量 ↓|↑
                </th>
                <th scope="col" class="whitespace-nowrap px-1 sm:px-1.5">
                  处理器
                </th>
                <th scope="col" class="whitespace-nowrap px-1 sm:px-1.5">
                  内存
                </th>
                <th scope="col" class="whitespace-nowrap pl-1 pr-2 sm:px-1.5">
                  硬盘
                </th>
                <th scope="col" class="hidden whitespace-nowrap pl-1.5 pr-2 xl:table-cell">
                  联通 | 电信 | 移动
                </th>
              </tr>
            </thead>
            <tbody>
              <For each={rows()} keyed={(row) => row.key}>
                {(row, idx) => (
                  <ServerRow
                    host={row().host}
                    index={idx()}
                    tooltip={tooltip}
                  />
                )}
              </For>
            </tbody>
          </table>
        </Show>
      </div>

      <Tooltip controller={tooltip} delay={200}>
        <TooltipContent<string>
          side="top"
          sideOffset={6}
          class="rounded-md bg-[#1f2328] px-2.5 py-1 text-xs font-medium text-[#f6f8fa] shadow-md dark:bg-[#e6edf3] dark:text-[#0d1117]"
        >
          {(state) => state.payload ?? ""}
        </TooltipContent>
      </Tooltip>

      <div class="mt-2.5 px-1 text-xs text-[#57606a] tabular-nums dark:text-[#8b949e]">
        最后更新：{lastUpdated()}
      </div>
    </div>
  );
}

export default ServerTable;
