import { describe, expect, it } from "vitest";
import {
  buildMockServers,
  isAuthorizedForMock,
  MOCK_TOKEN,
} from "./devMockPlugin";

const RESERVED_IP_PREFIXES = [
  "192.0.2.",
  "198.51.100.",
  "203.0.113.",
  "2001:db8:",
];

describe("devMockPlugin fixtures & auth", () => {
  it("provides 5 fictional non-CN hosts with reserved IPs, lat/lon, sys_info, and disks", () => {
    const stats = buildMockServers(1735200000);
    expect(stats.servers).toHaveLength(5);

    for (const s of stats.servers) {
      expect(s.location.toLowerCase()).not.toBe("cn");

      // ip_info with reserved IP and valid lat/lon
      expect(s.ip_info).toBeTruthy();
      expect(
        RESERVED_IP_PREFIXES.some((prefix) =>
          s.ip_info.query.startsWith(prefix)
        )
      ).toBe(true);
      expect(typeof s.ip_info.lat).toBe("number");
      expect(typeof s.ip_info.lon).toBe("number");
      expect(Number.isFinite(s.ip_info.lat)).toBe(true);
      expect(Number.isFinite(s.ip_info.lon)).toBe(true);

      // sys_info
      expect(s.sys_info).toBeTruthy();
      expect(s.sys_info.os_name.length).toBeGreaterThan(0);
      expect(s.sys_info.kernel_version.length).toBeGreaterThan(0);

      // disks
      expect(Array.isArray(s.disks)).toBe(true);
      expect(s.disks.length).toBeGreaterThan(0);
      for (const d of s.disks) {
        expect(d.name.length).toBeGreaterThan(0);
        expect(d.mount_point.length).toBeGreaterThan(0);
        expect(d.file_system.length).toBeGreaterThan(0);
        expect(d.total).toBeGreaterThan(0);
      }
    }
  });

  it("checks Bearer authorization properly in pure mock and hybrid mode", () => {
    expect(isAuthorizedForMock(undefined, false)).toBe(false);
    expect(isAuthorizedForMock("Bearer ", false)).toBe(false);
    expect(isAuthorizedForMock("Bearer some-real-jwt", false)).toBe(false);
    expect(isAuthorizedForMock(`Bearer ${MOCK_TOKEN}`, false)).toBe(true);

    // Hybrid mode accepts real backend Bearer tokens while still requiring auth
    expect(isAuthorizedForMock(undefined, true)).toBe(false);
    expect(isAuthorizedForMock("Bearer ", true)).toBe(false);
    expect(isAuthorizedForMock("Bearer eyJhbGciOiJIUzI1NiJ9.real.sig", true)).toBe(
      true
    );
  });
});
