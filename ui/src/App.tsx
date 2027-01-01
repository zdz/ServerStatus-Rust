import { createEffect, createSignal, Show } from "solid-js";
import { Preferences } from "@ui-sdk/solid/preferences";
import { AdminPage } from "./admin/AdminPage";
import Header from "./components/header";
import { GithubIcon } from "./components/Icons";
import Link from "./components/link";
import type { ServerStatusProps } from "./components/payload";
import { ServerTable } from "./components/ServerTable";
import { colorScheme } from "./preferences";
import { useHashRoute } from "./router";

const POLL_INTERVAL_MS = 1000;

export function App() {
  const route = useHashRoute();
  const [jsonData, setJsonData] = createSignal<ServerStatusProps>({
    servers: [],
    updated: 0,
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
      try {
        const res = await fetch("json/stats.json", {
          cache: "no-store",
          signal: controller.signal,
        });
        const data: ServerStatusProps = await res.json();
        if (
          active &&
          data &&
          Array.isArray(data.servers) &&
          data.updated >= jsonData().updated
        ) {
          setJsonData(data);
        }
      } catch (e) {
        if (!controller.signal.aborted) {
          console.error("获取节点数据失败:", e);
        }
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
              />
            }
          >
            <AdminPage />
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
