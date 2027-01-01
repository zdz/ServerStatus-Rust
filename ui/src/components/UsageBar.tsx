import { Show } from "solid-js";
import {
  Meter,
  MeterIndicator,
  MeterTrack,
  MeterValue,
} from "@ui-sdk/solid/meter";
import { TooltipTrigger, type TooltipController } from "@ui-sdk/solid/tooltip";
import { WarningIcon } from "./Icons";
import type { HostData } from "./payload";

export function OfflineIcon() {
  return (
    <div
      class="inline-flex items-center justify-center gap-1 text-[#cf222e] dark:text-[#f87171]"
      aria-label="离线"
    >
      <WarningIcon class="h-4 w-4 shrink-0" />
    </div>
  );
}

function OfflineText() {
  return (
    <div class="flex h-6 w-full items-center justify-center rounded bg-rose-500/12 text-xs font-medium text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
      -
    </div>
  );
}

function getIndicatorColor(value: number): string {
  if (value > 90) {
    return "bg-[#da3633]";
  }
  if (value > 80) {
    return "bg-[#d29922]";
  }
  return "bg-[#0e857a]";
}

type MetricType = "cpu" | "mem" | "hdd";

const METRIC_LABELS: Record<MetricType, string> = {
  cpu: "处理器使用率",
  mem: "内存使用率",
  hdd: "硬盘使用率",
};

function computeUsage(host: HostData, metric: MetricType): number {
  switch (metric) {
    case "cpu":
      return Math.round(host.cpu);
    case "mem":
      return host.memory_total > 0
        ? Math.round((host.memory_used * 100) / host.memory_total)
        : 0;
    case "hdd":
      return host.hdd_total > 0
        ? Math.round((host.hdd_used * 100) / host.hdd_total)
        : 0;
  }
}

export function UsageBar(props: { host: HostData; metric: MetricType }) {
  const isOnline = () => props.host.online4 || props.host.online6;
  const percent = () => computeUsage(props.host, props.metric);
  const clamped = () => Math.max(0, Math.min(100, percent()));

  return (
    <Show when={isOnline()} fallback={<OfflineText />}>
      <Meter
        value={clamped()}
        min={0}
        max={100}
        aria-label={`${props.host.alias} ${METRIC_LABELS[props.metric]}`}
        format={(v) => `${Math.round(v)}%`}
        class="relative block h-6 w-full"
      >
        <MeterTrack class="relative flex h-6 w-full overflow-hidden rounded bg-[#e2e8f0] dark:bg-[#21262d]">
          <MeterIndicator
            class={[
              "h-full transition-[width] duration-300 ease-out",
              getIndicatorColor(clamped()),
            ]}
          />
          <MeterValue class="pointer-events-none absolute inset-0 flex items-center justify-center text-xs font-semibold text-[#0f172a] [text-shadow:0_0_3px_rgba(255,255,255,0.85)] tabular-nums dark:text-white dark:[text-shadow:0_1px_2px_rgba(0,0,0,0.55)]" />
        </MeterTrack>
      </Meter>
    </Show>
  );
}

export function PingBar(props: {
  host: HostData;
  tooltip: TooltipController<string>;
}) {
  const isOnline = () => props.host.online4 || props.host.online6;
  const toneClass = () => {
    const h = props.host;
    if (h.ping_10010 > 70 || h.ping_189 > 70 || h.ping_10086 > 70) {
      return "bg-rose-500/12 text-rose-800 dark:bg-rose-500/15 dark:text-rose-300";
    }
    if (h.ping_10010 > 20 || h.ping_189 > 20 || h.ping_10086 > 20) {
      return "bg-amber-500/15 text-amber-900 dark:bg-amber-400/15 dark:text-amber-300";
    }
    return "bg-emerald-500/12 text-emerald-800 dark:bg-[#3bd672]/15 dark:text-[#4ade80]";
  };

  const latencyTip = () =>
    `时延: 联通 ${props.host.time_10010}ms / 电信 ${props.host.time_189}ms / 移动 ${props.host.time_10086}ms`;

  return (
    <Show
      when={isOnline()}
      fallback={
        <div class="flex h-6 w-full items-center justify-center gap-2 rounded bg-rose-500/12 text-xs font-medium text-rose-700 dark:bg-rose-500/12 dark:text-rose-300/80">
          <span>-</span>
          <span class="opacity-40" aria-hidden="true">/</span>
          <span>-</span>
          <span class="opacity-40" aria-hidden="true">/</span>
          <span>-</span>
        </div>
      }
    >
      <TooltipTrigger
        controller={props.tooltip}
        payload={latencyTip()}
        aria-label={latencyTip()}
        render={(triggerProps) => (
          <div
            {...triggerProps}
            class={[
              "grid h-6 w-full grid-cols-[1fr_auto_1fr_auto_1fr] items-center rounded px-1.5 text-center text-xs font-medium tabular-nums",
              toneClass(),
            ]}
          >
            <span>{props.host.ping_10010.toFixed(0)}%</span>
            <span class="px-0.5 opacity-40" aria-hidden="true">/</span>
            <span>{props.host.ping_189.toFixed(0)}%</span>
            <span class="px-0.5 opacity-40" aria-hidden="true">/</span>
            <span>{props.host.ping_10086.toFixed(0)}%</span>
          </div>
        )}
      />
    </Show>
  );
}
