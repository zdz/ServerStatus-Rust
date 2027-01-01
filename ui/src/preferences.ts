import { createColorScheme, createLocalStorage } from "@ui-sdk/core";

export const colorScheme = createColorScheme({
  defaultValue: "dark",
  initial: "dark",
  global: true,
  storage: createLocalStorage("ssr-theme-color-scheme"),
});
