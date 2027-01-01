import { createEffect, Show } from "solid-js";
import { usePreference } from "@ui-sdk/solid/preferences";
import { Toggle, ToggleIcon } from "@ui-sdk/solid/toggle";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@ui-sdk/solid/tooltip";
import Config from "../config";
import { colorScheme } from "../preferences";
import type { AppRoute } from "../router";
import { THEME_COLOR } from "../theme";
import { ArrowLeftIcon, MoonIcon, ShieldIcon, SunIcon } from "./Icons";

function ColorSwitch() {
  const scheme = usePreference(colorScheme);
  const isDark = () => scheme().resolved !== "light";

  createEffect(
    () => isDark(),
    (dark) => {
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) {
        meta.setAttribute("content", dark ? THEME_COLOR.dark : THEME_COLOR.light);
      }
    }
  );

  const handleToggle = (pressed: boolean) => {
    colorScheme.set(pressed ? "dark" : "light");
  };

  return (
    <Tooltip delay={300}>
      <TooltipTrigger
        render={(triggerProps) => (
          <Toggle
            {...triggerProps}
            pressed={isDark()}
            onPressedChange={handleToggle}
            aria-label="切换浅色或深色主题"
            class="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-[#57606a] transition-colors duration-150 hover:bg-[#e8ecf0] hover:text-[#1f2328] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 dark:text-[#8b949e] dark:hover:bg-[#161b22] dark:hover:text-[#e6edf3] dark:focus-visible:outline-[#4ade80]"
          >
            <ToggleIcon>
              <Show when={isDark()} fallback={<MoonIcon class="h-5 w-5" />}>
                <SunIcon class="h-5 w-5" />
              </Show>
            </ToggleIcon>
          </Toggle>
        )}
      />
      <TooltipContent
        side="bottom"
        align="end"
        sideOffset={6}
        class="rounded-md bg-[#1f2328] px-2.5 py-1 text-xs font-medium text-[#f6f8fa] shadow-md dark:bg-[#e6edf3] dark:text-[#0d1117]"
      >
        {isDark() ? "切换到浅色模式" : "切换到深色模式"}
      </TooltipContent>
    </Tooltip>
  );
}

export function Header(props: { route?: AppRoute }) {
  const isAdmin = () => props.route === "admin";

  return (
    <div class="mx-auto flex h-14 max-w-7xl items-center justify-between px-3 sm:h-16 sm:px-6">
      <a
        href="#/"
        class="flex items-center gap-2.5 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 dark:focus-visible:outline-[#4ade80]"
      >
        <img
          src="/favicon.svg"
          alt=""
          width="28"
          height="28"
          aria-hidden="true"
          class="h-7 w-7 shrink-0"
        />
        <h1 class="text-xl font-bold tracking-tight text-emerald-600 dark:text-[#4ade80] sm:text-2xl">
          {Config.SiteName}
        </h1>
      </a>

      <div class="flex items-center gap-1">
        <Show
          when={isAdmin()}
          fallback={
            <Tooltip delay={300}>
              <TooltipTrigger
                render={(triggerProps) => (
                  <a
                    {...triggerProps}
                    href="#/admin"
                    aria-label="管理后台"
                    class="inline-flex h-9 w-9 items-center justify-center rounded-md text-[#57606a] transition-colors duration-150 hover:bg-[#e8ecf0] hover:text-[#1f2328] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 dark:text-[#8b949e] dark:hover:bg-[#161b22] dark:hover:text-[#e6edf3] dark:focus-visible:outline-[#4ade80]"
                  >
                    <ShieldIcon class="h-[18px] w-[18px]" />
                  </a>
                )}
              />
              <TooltipContent
                side="bottom"
                align="end"
                sideOffset={6}
                class="rounded-md bg-[#1f2328] px-2.5 py-1 text-xs font-medium text-[#f6f8fa] shadow-md dark:bg-[#e6edf3] dark:text-[#0d1117]"
              >
                管理后台
              </TooltipContent>
            </Tooltip>
          }
        >
          <a
            href="#/"
            class="inline-flex h-9 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-[#57606a] transition-colors duration-150 hover:bg-[#e8ecf0] hover:text-[#1f2328] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 dark:text-[#8b949e] dark:hover:bg-[#161b22] dark:hover:text-[#e6edf3] dark:focus-visible:outline-[#4ade80]"
          >
            <ArrowLeftIcon class="h-4 w-4" />
            <span>返回面板</span>
          </a>
        </Show>

        <ColorSwitch />
      </div>
    </div>
  );
}

export default Header;
