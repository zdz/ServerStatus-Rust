import { createSignal, onSettled } from "solid-js";

export type AppRoute = "public" | "admin";

// History-mode routes: "/" is the public panel, "/admin" the admin UI.
// The server answers /admin and /admin/* with index.html.
export function parseRoute(pathname: string): AppRoute {
  const p = pathname.trim().replace(/\/+$/, "");
  return p === "/admin" || p.startsWith("/admin/") ? "admin" : "public";
}

// Old links and bookmarks used the hash router (/#/admin).
export function legacyHashPath(hash: string): string | null {
  const h = hash.replace(/^#/, "").trim();
  if (h === "admin" || h === "/admin" || h.startsWith("/admin/") || h.startsWith("/admin?")) {
    return h.startsWith("/") ? h : `/${h}`;
  }
  return null;
}

export function useRoute() {
  const [route, setRoute] = createSignal<AppRoute>(
    typeof window !== "undefined" ? parseRoute(window.location.pathname) : "public"
  );

  onSettled(() => {
    const legacy = legacyHashPath(window.location.hash);
    if (legacy) window.history.replaceState(null, "", legacy);
    const sync = () => setRoute(parseRoute(window.location.pathname));
    sync();
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  });

  return route;
}
