import type {
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
} from "@simplewebauthn/browser";
import type { HostData } from "../components/payload";

export interface IpInfo {
  query?: string;
  source?: string;
  continent?: string;
  country?: string;
  region_name?: string;
  city?: string;
  isp?: string;
  org?: string;
  as?: string;
  asname?: string;
  lat?: number;
  lon?: number;
  timezone?: string;
  [key: string]: unknown;
}

export interface SysInfo {
  name?: string;
  version?: string;
  os_name?: string;
  os_arch?: string;
  os_family?: string;
  os_release?: string;
  kernel_version?: string;
  cpu_num?: number;
  cpu_brand?: string;
  cpu_vender_id?: string;
  host_name?: string;
  [key: string]: unknown;
}

export interface DiskInfo {
  name: string;
  mount_point: string;
  file_system: string;
  total: number;
  used: number;
  free: number;
}

export interface AdminHostData extends HostData {
  notify?: boolean;
  vnstat?: boolean;
  weight?: number;
  latest_ts?: number;
  ip_info?: IpInfo | null;
  sys_info?: SysInfo | null;
  disks?: DiskInfo[] | null;
}

export interface AdminStatsResponse {
  updated: number;
  servers: AdminHostData[];
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
}

export interface PasskeyStatusResponse {
  enabled: boolean;
}

export interface PasskeyItem {
  id: string;
  name: string;
  created_at: number;
  last_used_at: number | null;
}

export interface PasskeyRegisterStartResponse {
  challenge_id: string;
  options: {
    publicKey: PublicKeyCredentialCreationOptionsJSON;
  };
}

export interface PasskeyLoginStartResponse {
  challenge_id: string;
  options: {
    publicKey: PublicKeyCredentialRequestOptionsJSON;
  };
}
