import type { AdminHostData } from "./types";

export interface LocatedHost {
  host: AdminHostData;
  lat: number;
  lon: number;
}

export function extractLocatedHosts(servers: AdminHostData[]): LocatedHost[] {
  const located: LocatedHost[] = [];
  for (const host of servers) {
    const ip = host.ip_info;
    if (
      ip &&
      typeof ip.lat === "number" &&
      typeof ip.lon === "number" &&
      Number.isFinite(ip.lat) &&
      Number.isFinite(ip.lon)
    ) {
      located.push({ host, lat: ip.lat, lon: ip.lon });
    }
  }
  return located;
}
