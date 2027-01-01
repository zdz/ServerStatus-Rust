import { createSignal, onSettled } from "solid-js";

export type AppRoute = "public" | "admin";

export function parseHashRoute(hash: string): AppRoute {
  const normalized = hash.replace(/^#/, "").trim();
  if (
    normalized === "/admin" ||
    normalized === "admin" ||
    normalized.startsWith("/admin/") ||
    normalized.startsWith("/admin?")
  ) {
    return "admin";
  }
  return "public";
}

export function navigateTo(route: AppRoute) {
  const target = route === "admin" ? "#/admin" : "#/";
  if (window.location.hash !== target) {
    window.location.hash = target;
  }
}

export function useHashRoute() {
  const [route, setRoute] = createSignal<AppRoute>(
    typeof window !== "undefined" ? parseHashRoute(window.location.hash) : "public"
  );

  onSettled(() => {
    const sync = () => setRoute(parseHashRoute(window.location.hash));
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  });

  return route;
}
