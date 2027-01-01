import { createEffect, createSignal, Errored, lazy, Loading, Show } from "solid-js";
import { Preferences } from "@ui-sdk/solid/preferences";
import Header from "./components/header";
import { GithubIcon } from "./components/Icons";
import Link from "./components/link";
import Loader from "./components/loader";
import type { FeedState, ServerStatusProps } from "./components/payload";
import { ServerTable } from "./components/ServerTable";
import { colorScheme } from "./preferences";
import { useRoute } from "./router";

// 后台（含地图）单独分包，只看公开面板的访客不用下载
const AdminPage = lazy(() => import("./admin/AdminPage"));

const POLL_INTERVAL_MS = 1000;
// 单次请求超时，避免挂起的请求卡住后续轮询
const REQUEST_TIMEOUT_MS = 5000;
// 超过这么久没有成功拿到数据，就提示数据已过期
const STALE_AFTER_MS = 10_000;

export function App() {
  const route = useRoute();
  const [jsonData, setJsonData] = createSignal<ServerStatusProps>({
    servers: [],
    updated: 0,
  });
  const [feed, setFeed] = createSignal<FeedState>({
    loaded: false,
    failing: false,
    lastOk: 0,
  });

  // 仅在公开面板路由下轮询 /json/stats.json，切到后台时自动中止
  createEffect(route, (currentRoute) => {
    if (currentRoute !== "public") {
      return;
    }
    let active = true;
    let timer: number | undefined;
    const controller = new AbortController();

    const poll = async () => {
      const request = new AbortController();
      const abort = () => request.abort();
      controller.signal.addEventListener("abort", abort);
      const timeout = window.setTimeout(abort, REQUEST_TIMEOUT_MS);
      try {
        const res = await fetch("json/stats.json", {
          cache: "no-store",
          signal: request.signal,
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const data: ServerStatusProps = await res.json();
        if (!data || !Array.isArray(data.servers)) {
          throw new Error("invalid stats.json");
        }
        // 请求是串行的，最新的响应就是最新的数据；不比较 updated，
        // 服务端时钟回拨后也能继续刷新
        if (active) {
          setJsonData(data);
          setFeed({ loaded: true, failing: false, lastOk: Date.now() });
        }
      } catch (e) {
        if (!controller.signal.aborted) {
          console.error("获取节点数据失败:", e);
          setFeed((prev) => ({ ...prev, failing: true }));
        }
      } finally {
        window.clearTimeout(timeout);
        controller.signal.removeEventListener("abort", abort);
      }
      if (active) {
        timer = window.setTimeout(poll, POLL_INTERVAL_MS);
      }
    };

    void poll();
    return () => {
      active = false;
      controller.abort();
      window.clearTimeout(timer);
    };
  });

  return (
    <Preferences preferences={[colorScheme]}>
      <div
        id="app"
        class="flex min-h-screen w-full flex-col bg-[#f6f8fa] text-[#1f2328] subpixel-antialiased dark:bg-[#0d1117] dark:text-[#e6edf3]"
      >
        <header id="header" class="w-full">
          <Header route={route()} />
        </header>

        <main id="body" class="mx-auto w-full max-w-7xl px-3 sm:px-6">
          <Show
            when={route() === "admin"}
            fallback={
              <ServerTable
                servers={jsonData().servers}
                updated={jsonData().updated}
                feed={feed()}
                staleAfterMs={STALE_AFTER_MS}
              />
            }
          >
            <Errored
              fallback={
                <p role="alert" class="py-12 text-center text-sm">
                  后台页面加载失败，请刷新重试。
                </p>
              }
            >
              <Loading
                fallback={
                  <div class="flex justify-center py-12">
                    <Loader />
                  </div>
                }
              >
                <AdminPage />
              </Loading>
            </Errored>
          </Show>
        </main>

        <footer
          id="footer"
          class="mt-6 flex w-full items-center justify-center pb-8 pt-2 text-[13px] font-semibold text-emerald-600 dark:text-[#4ade80]"
        >
          <Link
            to="https://github.com/zdz/ServerStatus-Rust"
            class="inline-flex items-center gap-1.5 rounded transition-opacity duration-150 hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 dark:focus-visible:outline-[#4ade80]"
          >
            <GithubIcon class="h-4 w-4" />
            <span>ServerStatus-Rust</span>
          </Link>
        </footer>
      </div>
    </Preferences>
  );
}

export default App;
