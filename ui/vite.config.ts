import solid from "@solidjs/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";
import { devMockPlugin } from "./devMockPlugin.ts";
import { THEME_COLOR } from "./src/theme.ts";

function injectThemeColor(): Plugin {
  return {
    name: "inject-theme-color",
    transformIndexHtml: (html) =>
      html
        .replaceAll("%THEME_COLOR_DARK%", THEME_COLOR.dark)
        .replaceAll("%THEME_COLOR_LIGHT%", THEME_COLOR.light),
  };
}

const envApi = process.env.SSR_API?.trim();
const useMock = process.env.SSR_MOCK === "1";
const hybridMock = useMock && Boolean(envApi);
const apiTarget = envApi || "http://127.0.0.1:8080";

const proxy = hybridMock
  ? {
      "/api": {
        target: apiTarget,
        changeOrigin: true,
      },
    }
  : useMock
    ? undefined
    : {
        "/json": {
          target: apiTarget,
          changeOrigin: true,
        },
        "/api": {
          target: apiTarget,
          changeOrigin: true,
        },
      };

export default defineConfig({
  plugins: [
    solid(),
    tailwindcss(),
    injectThemeColor(),
    ...(useMock ? [devMockPlugin({ hybrid: hybridMock })] : []),
  ],
  optimizeDeps: {
    exclude: ["@ui-sdk/core"],
  },
  server: {
    port: 3000,
    proxy,
  },
  test: {
    include: ["src/**/*.test.ts", "devMock.test.ts"],
  },
  // The server embeds web/ (rust-embed), so the build goes straight there
  // and is committed; CI checks that it is up to date.
  build: {
    outDir: "../web",
    emptyOutDir: true,
    sourcemap: false,
  },
});
