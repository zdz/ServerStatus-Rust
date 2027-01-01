import { usePreference } from "@ui-sdk/solid/preferences";
import { colorScheme } from "../preferences";

export default function Loader() {
  const scheme = usePreference(colorScheme);
  const strokeColor = () =>
    scheme().resolved === "light" ? "#3730A3" : "#4ADE80";

  return (
    <div
      role="status"
      aria-label="正在加载节点数据"
      class="flex items-center justify-center"
    >
      <svg
        width="60"
        height="45"
        viewBox="0 0 50 31.25"
        fill="none"
        aria-hidden="true"
      >
        <polyline
          points="0.625,21.5 12.6,21.5 17.5,8.5 23.5,27.5 29.5,3.5 34.5,21.5 49.375,21.5"
          stroke={strokeColor()}
          stroke-opacity="0.18"
          stroke-width="3.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
        <polyline
          class="cardio-car"
          points="0.625,21.5 12.6,21.5 17.5,8.5 23.5,27.5 29.5,3.5 34.5,21.5 49.375,21.5"
          stroke={strokeColor()}
          stroke-width="3.5"
          stroke-linecap="round"
          stroke-linejoin="round"
          pathLength="100"
        />
      </svg>
    </div>
  );
}
