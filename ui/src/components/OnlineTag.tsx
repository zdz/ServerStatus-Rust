import { Show } from "solid-js";
import { TooltipTrigger, type TooltipController } from "@ui-sdk/solid/tooltip";

export interface OnlineTagProps {
  online: boolean;
  label: string;
  tooltip: TooltipController<string>;
}

export function OnlineTag(props: OnlineTagProps) {
  const tooltipText = () =>
    `${props.label}: ${props.online ? "在线" : "离线"}`;

  return (
    <TooltipTrigger
      controller={props.tooltip}
      payload={tooltipText()}
      aria-label={tooltipText()}
      render={(triggerProps) => (
        <span
          {...triggerProps}
          class="inline-flex cursor-default items-center justify-center"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 12 12"
            class="h-3 w-3"
            aria-hidden="true"
          >
            <Show
              when={props.online}
              fallback={
                <circle
                  cx="6"
                  cy="6"
                  r="4"
                  fill="none"
                  stroke-width="1.6"
                  class="stroke-[#cf222e] dark:stroke-[#f87171]"
                />
              }
            >
              <circle
                cx="6"
                cy="6"
                r="4.5"
                class="fill-[#16a34a] dark:fill-[#3bd672]"
              />
            </Show>
          </svg>
        </span>
      )}
    />
  );
}

export default OnlineTag;
