import L from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  createEffect,
  createMemo,
  createSignal,
  For,
  onSettled,
  Show,
} from "solid-js";
import { AlertCircleIcon, MapPinIcon, RefreshIcon } from "../components/Icons";
import Loader from "../components/loader";
import { AdminApiError, getAdminStats } from "./api";
import { extractLocatedHosts, type LocatedHost } from "./mapUtils";
import type { AdminHostData } from "./types";

/**
 * 纯 DOM + textContent 构建弹窗内容，绝不拼接 HTML 字符串，避免受控节点上报数据触发 XSS。
 */
function buildPopupElement(host: AdminHostData): HTMLElement {
  const ip = host.ip_info;
  const wrap = document.createElement("div");
  wrap.className = "ssr-map-popup";

  const title = document.createElement("div");
  title.className = "ssr-map-popup-title";
  const displayName = host.alias
    ? `${host.alias} (${host.name})`
    : host.name;
  title.textContent = displayName;
  wrap.appendChild(title);

  const addrParts = [
    ip?.continent,
    ip?.country,
    ip?.region_name,
    ip?.city,
  ]
    .map((s) => (typeof s === "string" ? s.trim() : ""))
    .filter(Boolean);

  const locationText = [host.location, addrParts.join(" / ")]
    .filter(Boolean)
    .join(" · ");

  const rows: [string, string][] = [
    ["位置", locationText || "-"],
    ["IP", ip?.query ? String(ip.query) : "-"],
  ];

  if (ip?.isp) {
    rows.push(["ISP", String(ip.isp)]);
  }
  if (ip?.as) {
    rows.push(["AS", String(ip.as)]);
  }

  const list = document.createElement("dl");
  list.className = "ssr-map-popup-dl";
  for (const [label, value] of rows) {
    const row = document.createElement("div");
    row.className = "ssr-map-popup-row";
    const dt = document.createElement("dt");
    dt.textContent = label;
    const dd = document.createElement("dd");
    dd.textContent = value;
    row.appendChild(dt);
    row.appendChild(dd);
    list.appendChild(row);
  }
  wrap.appendChild(list);

  return wrap;
}

function createMarkerIcon(online: boolean): L.DivIcon {
  return L.divIcon({
    className: "ssr-map-pin-wrapper",
    html: `<span class="ssr-map-pin ${online ? "ssr-map-pin-online" : "ssr-map-pin-offline"}"></span>`,
    iconSize: [16, 16],
    iconAnchor: [8, 8],
    popupAnchor: [0, -10],
  });
}

export function AdminMapPanel(props: { onUnauthorized: () => void }) {
  const [servers, setServers] = createSignal<AdminHostData[]>([]);
  const [loading, setLoading] = createSignal(true);
  const [error, setError] = createSignal<string | null>(null);

  let mapContainer: HTMLDivElement | undefined;
  let mapInstance: L.Map | null = null;
  let markerLayer: L.LayerGroup | null = null;
  const markerMap = new Map<string, L.Marker>();

  const locatedHosts = createMemo(() => extractLocatedHosts(servers()));
  const skippedCount = createMemo(
    () => servers().length - locatedHosts().length
  );

  const load = async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const data = await getAdminStats(props.onUnauthorized, signal);
      setServers(Array.isArray(data?.servers) ? data.servers : []);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      setError(
        err instanceof AdminApiError ? err.message : "加载节点位置信息失败"
      );
    } finally {
      setLoading(false);
    }
  };

  const syncMarkers = (items: LocatedHost[]) => {
    if (!mapInstance || !markerLayer) {
      return;
    }
    markerLayer.clearLayers();
    markerMap.clear();

    const bounds: L.LatLngTuple[] = [];
    for (const item of items) {
      const online = item.host.online4 || item.host.online6;
      const marker = L.marker([item.lat, item.lon], {
        icon: createMarkerIcon(online),
      });
      marker.bindPopup(buildPopupElement(item.host), {
        maxWidth: 260,
        autoPanPaddingTopLeft: L.point(52, 16),
      });
      marker.addTo(markerLayer);
      markerMap.set(item.host.name, marker);
      bounds.push([item.lat, item.lon]);
    }

    if (bounds.length > 0) {
      mapInstance.fitBounds(bounds, { padding: [40, 40], maxZoom: 6 });
    } else {
      mapInstance.setView([20, 0], 2);
    }
  };

  onSettled(() => {
    const controller = new AbortController();
    void load(controller.signal);

    if (mapContainer) {
      const map = L.map(mapContainer, {
        center: [20, 0],
        zoom: 2,
        minZoom: 1,
        worldCopyJump: true,
      });

      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
      }).addTo(map);

      markerLayer = L.layerGroup().addTo(map);
      mapInstance = map;
      syncMarkers(locatedHosts());

      const resizeObserver = new ResizeObserver(() => {
        map.invalidateSize();
      });
      resizeObserver.observe(mapContainer);

      return () => {
        controller.abort();
        resizeObserver.disconnect();
        markerMap.clear();
        markerLayer = null;
        map.remove();
        mapInstance = null;
      };
    }

    return () => controller.abort();
  });

  createEffect(locatedHosts, (items) => {
    syncMarkers(items);
  });

  const focusHost = (item: LocatedHost) => {
    if (!mapInstance) return;
    mapInstance.setView([item.lat, item.lon], Math.max(mapInstance.getZoom(), 5), {
      animate: true,
    });
    markerMap.get(item.host.name)?.openPopup();
  };

  return (
    <div class="space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="text-xs text-[#57606a] tabular-nums dark:text-[#8b949e]">
          已定位{" "}
          <span class="font-semibold text-emerald-600 dark:text-[#4ade80]">
            {locatedHosts().length}
          </span>{" "}
          / {servers().length} 台主机
          <Show when={skippedCount() > 0}>
            <span>（已跳过 {skippedCount()} 台无经纬度主机）</span>
          </Show>
        </div>

        <button
          type="button"
          disabled={loading()}
          onClick={() => void load()}
          class="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-[#d0d7de] bg-transparent px-2.5 text-xs font-medium text-[#1f2328] transition-colors hover:bg-[#e8ecf0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 disabled:opacity-60 dark:border-[#30363d] dark:text-[#e6edf3] dark:hover:bg-[#161b22] dark:focus-visible:outline-[#4ade80]"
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
            class="flex items-start gap-2 rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300"
          >
            <AlertCircleIcon class="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{msg()}</span>
          </div>
        )}
      </Show>

      <div class="relative overflow-hidden rounded-lg border border-[#d0d7de] bg-white dark:border-[#30363d] dark:bg-[#161b22]">
        <div
          ref={mapContainer}
          class="h-[420px] w-full sm:h-[520px]"
          aria-label="服务器节点地理分布地图"
        />
        <Show when={loading() && servers().length === 0}>
          <div class="absolute inset-0 z-[500] flex items-center justify-center bg-[#f6f8fa]/70 dark:bg-[#0d1117]/70">
            <Loader />
          </div>
        </Show>
      </div>

      <Show when={locatedHosts().length > 0}>
        <div class="flex flex-wrap gap-1.5">
          <For each={locatedHosts()}>
            {(item) => {
              const online = () => item.host.online4 || item.host.online6;
              return (
                <button
                  type="button"
                  onClick={() => focusHost(item)}
                  class="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[#d0d7de] bg-white px-2.5 py-1 text-xs text-[#1f2328] transition-colors hover:bg-[#e8ecf0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 dark:border-[#30363d] dark:bg-[#161b22] dark:text-[#e6edf3] dark:hover:bg-[#21262d] dark:focus-visible:outline-[#4ade80]"
                >
                  <MapPinIcon
                    class={`h-3.5 w-3.5 shrink-0 ${online() ? "text-emerald-600 dark:text-[#4ade80]" : "text-rose-500 dark:text-[#f87171]"}`}
                  />
                  <span class="font-medium">
                    {item.host.alias || item.host.name}
                  </span>
                  <span class="font-mono text-[11px] text-[#57606a] dark:text-[#8b949e]">
                    {item.host.location}
                  </span>
                </button>
              );
            }}
          </For>
        </div>
      </Show>
    </div>
  );
}
