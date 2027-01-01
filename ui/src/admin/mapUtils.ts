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
      Math.abs(ip.lat) <= 90 &&
      Math.abs(ip.lon) <= 180 &&
      // clients send 0,0 when the GeoIP lookup had no coordinates
      !(ip.lat === 0 && ip.lon === 0)
    ) {
      located.push({ host, lat: ip.lat, lon: ip.lon });
    }
  }
  return located;
}
