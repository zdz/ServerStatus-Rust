import { describe, expect, it } from "vitest";
import type { HostData } from "./payload";
import {
  bytes2human,
  formatDateTime,
  parseLabels,
  withUniqueKeys,
} from "./utils";

describe("bytes2human", () => {
  it("uses binary units by default", () => {
    expect(bytes2human(0)).toBe("0.00B");
    expect(bytes2human(1023)).toBe("1023.00B");
    expect(bytes2human(2048)).toBe("2.00K");
    expect(bytes2human(536870912000)).toBe("500.00G");
  });

  it("uses decimal units when si=1", () => {
    expect(bytes2human(1500, 1, 1)).toBe("1.5K");
    expect(bytes2human(1024, 1, 1)).toBe("1.0K");
  });
});

describe("formatDateTime", () => {
  it("zero-pads every field", () => {
    expect(formatDateTime(new Date(2026, 0, 2, 3, 4, 5))).toBe(
      "2026-01-02 03:04:05"
    );
  });
});

describe("parseLabels", () => {
  it("parses k=v pairs and skips malformed entries", () => {
    const labels = parseLabels("os=debian;;spec=2C4G;bad;a=b=c;ndd=2027-01");
    expect([...labels]).toEqual([
      ["os", "debian"],
      ["spec", "2C4G"],
      ["ndd", "2027-01"],
    ]);
  });

  it("handles empty input", () => {
    expect(parseLabels(undefined).size).toBe(0);
    expect(parseLabels("").size).toBe(0);
  });
});

describe("withUniqueKeys", () => {
  const host = (name: string, alias = "") => ({ name, alias }) as HostData;

  it("falls back to alias and de-duplicates collisions", () => {
    const keys = withUniqueKeys([
      host("a"),
      host("", "b"),
      host("a"),
      host("a"),
    ]).map((r) => r.key);
    expect(keys).toEqual(["a", "b", "a#1", "a#2"]);
  });
});
