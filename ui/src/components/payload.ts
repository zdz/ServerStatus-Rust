interface HostData {
  name: string;
  alias: string;
  type: string;
  location: string;
  //
  online4: boolean;
  online6: boolean;

  uptime: string;

  //
  load_1: number;
  load_5: number;
  load_15: number;

  //
  cpu: number;
  memory_total: number;
  memory_used: number;
  swap_total: number;
  swap_used: number;
  hdd_total: number;
  hdd_used: number;

  //
  ping_10010: number;
  ping_189: number;
  ping_10086: number;
  time_10010: number;
  time_189: number;
  time_10086: number;

  //
  network_rx: number;
  network_tx: number;
  network_in: number;
  network_out: number;
  last_network_in: number;
  last_network_out: number;

  //
  tcp_count: number;
  udp_count: number;
  process_count: number;
  thread_count: number;

  gid: string;
  custom: string;
  labels: string;

  si: boolean;
}

interface ServerStatusProps {
  updated: number;
  servers: Array<HostData>;
}

export type { ServerStatusProps, HostData };
