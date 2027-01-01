import {
  Tabs,
  TabsList,
  TabsPanel,
  TabsTab,
  TabsTabIcon,
} from "@ui-sdk/solid/tabs";
import {
  FileTextIcon,
  KeyRoundIcon,
  LogOutIcon,
  MapIcon,
} from "../components/Icons";
import { AdminDetailPanel } from "./AdminDetailPanel";
import { AdminMapPanel } from "./AdminMapPanel";
import { AdminPasskeysPanel } from "./AdminPasskeysPanel";

interface AdminDashboardProps {
  onLogout: () => void;
  onUnauthorized: () => void;
}

export function AdminDashboard(props: AdminDashboardProps) {
  return (
    <div class="space-y-4 py-2">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 class="text-lg font-semibold text-[#1f2328] dark:text-[#e6edf3]">
            管理后台
          </h2>
          <p class="text-xs text-[#57606a] dark:text-[#8b949e]">
            查看节点技术参数、地理分布地图与 Passkey 登录凭据
          </p>
        </div>

        <button
          type="button"
          onClick={props.onLogout}
          class="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-[#d0d7de] bg-transparent px-3 text-xs font-medium text-[#57606a] transition-colors hover:bg-[#e8ecf0] hover:text-[#1f2328] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 dark:border-[#30363d] dark:text-[#8b949e] dark:hover:bg-[#161b22] dark:hover:text-[#e6edf3] dark:focus-visible:outline-[#4ade80]"
        >
          <LogOutIcon class="h-3.5 w-3.5" />
          <span>退出登录</span>
        </button>
      </div>

      <Tabs defaultValue="detail" class="space-y-4">
        <TabsList
          aria-label="管理后台导航"
          class="flex items-center gap-1 border-b border-[#d0d7de] dark:border-[#30363d]"
        >
          <TabsTab
            value="detail"
            class="-mb-px inline-flex cursor-pointer items-center gap-1.5 border-b-2 border-transparent px-3 py-2 text-sm font-medium text-[#57606a] transition-colors hover:text-[#1f2328] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-emerald-600 data-selected:border-[#0e857a] data-selected:text-[#1f2328] dark:text-[#8b949e] dark:hover:text-[#e6edf3] dark:focus-visible:outline-[#4ade80] dark:data-selected:border-[#4ade80] dark:data-selected:text-[#e6edf3]"
          >
            <TabsTabIcon>
              <FileTextIcon class="h-4 w-4" />
            </TabsTabIcon>
            <span>技术参数</span>
          </TabsTab>
          <TabsTab
            value="map"
            class="-mb-px inline-flex cursor-pointer items-center gap-1.5 border-b-2 border-transparent px-3 py-2 text-sm font-medium text-[#57606a] transition-colors hover:text-[#1f2328] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-emerald-600 data-selected:border-[#0e857a] data-selected:text-[#1f2328] dark:text-[#8b949e] dark:hover:text-[#e6edf3] dark:focus-visible:outline-[#4ade80] dark:data-selected:border-[#4ade80] dark:data-selected:text-[#e6edf3]"
          >
            <TabsTabIcon>
              <MapIcon class="h-4 w-4" />
            </TabsTabIcon>
            <span>地图</span>
          </TabsTab>
          <TabsTab
            value="passkeys"
            class="-mb-px inline-flex cursor-pointer items-center gap-1.5 border-b-2 border-transparent px-3 py-2 text-sm font-medium text-[#57606a] transition-colors hover:text-[#1f2328] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-emerald-600 data-selected:border-[#0e857a] data-selected:text-[#1f2328] dark:text-[#8b949e] dark:hover:text-[#e6edf3] dark:focus-visible:outline-[#4ade80] dark:data-selected:border-[#4ade80] dark:data-selected:text-[#e6edf3]"
          >
            <TabsTabIcon>
              <KeyRoundIcon class="h-4 w-4" />
            </TabsTabIcon>
            <span>Passkey</span>
          </TabsTab>
        </TabsList>

        <TabsPanel value="detail" class="focus-visible:outline-none">
          <AdminDetailPanel onUnauthorized={props.onUnauthorized} />
        </TabsPanel>
        <TabsPanel value="map" class="focus-visible:outline-none">
          <AdminMapPanel onUnauthorized={props.onUnauthorized} />
        </TabsPanel>
        <TabsPanel value="passkeys" class="focus-visible:outline-none">
          <AdminPasskeysPanel onUnauthorized={props.onUnauthorized} />
        </TabsPanel>
      </Tabs>
    </div>
  );
}
