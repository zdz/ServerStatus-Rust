import type { HostData } from "./payload";

const symbols = ["B", "K", "M", "G", "T", "P"];
const units = [
  symbols.map((_, idx) => Math.pow(2, idx * 10)),
  symbols.map((_, idx) => Math.pow(10, idx * 3)),
];
// si 0: KiB, 1: KB
function bytes2human(value: number, precision: number = 2, si: number = 0) {
  for (let i = symbols.length - 1; i >= 1; --i) {
    if (value >= units[si][i]) {
      return ((value * 1.0) / units[si][i]).toFixed(precision) + symbols[i];
    }
  }
  return value.toFixed(precision) + "B";
}

function formatDateTime(time: Date) {
  const year = time.getFullYear();
  const month = `${time.getMonth() + 1}`.padStart(2, "0");
  const day = `${time.getDate()}`.padStart(2, "0");
  const hour = `${time.getHours()}`.padStart(2, "0");
  const minute = `${time.getMinutes()}`.padStart(2, "0");
  const second = `${time.getSeconds()}`.padStart(2, "0");
  return `${year}-${month}-${day} ${hour}:${minute}:${second}`;
}

/** 解析 "k1=v1;k2=v2" 形式的标签 */
function parseLabels(labels?: string): Map<string, string> {
  const labelDict = new Map<string, string>();
  if (!labels) {
    return labelDict;
  }
  labels.split(";").forEach((entry) => {
    if (entry.length < 1) {
      return;
    }
    const kv = entry.split("=");
    if (kv.length !== 2) {
      return;
    }
    labelDict.set(kv[0], kv[1]);
  });
  return labelDict;
}

/** 为每个节点生成稳定且唯一的 key；同名节点追加序号避免 key 冲突 */
function withUniqueKeys(
  servers: HostData[]
): { key: string; host: HostData }[] {
  const seen = new Map<string, number>();
  return servers.map((host) => {
    const base = host.name || host.alias;
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    return { key: n === 0 ? base : `${base}#${n}`, host };
  });
}

export { bytes2human, formatDateTime, parseLabels, withUniqueKeys };
