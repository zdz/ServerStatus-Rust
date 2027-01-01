#![allow(unused)]
#![allow(
    clippy::cast_precision_loss,
    clippy::cast_possible_truncation,
    clippy::cast_sign_loss,
    clippy::similar_names,
    clippy::many_single_char_names
)]
use once_cell::sync::OnceCell;
use regex::Regex;
use std::collections::HashMap;
use std::collections::LinkedList;
use std::fs;
use std::fs::File;
use std::io::BufRead;
use std::io::BufReader;
use std::io::ErrorKind::ConnectionRefused;
use std::net::TcpStream;
use std::net::{Shutdown, SocketAddr, ToSocketAddrs};
use std::process::Command;
use std::str;
use std::sync::Arc;
use std::sync::{LazyLock, Mutex};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use crate::vnstat;
use crate::Args;
use stat_common::server_status::{DiskInfo, StatRequest};

const SAMPLE_PERIOD: u64 = 1000; //ms
const TIMEOUT_MS: u64 = 1000;

pub fn get_uptime() -> u64 {
    fs::read_to_string("/proc/uptime")
        .map(|contents| {
            if let Some(s) = contents.split('.').next() {
                return s.parse::<u64>().unwrap_or(0);
            }
            0
        })
        .unwrap()
}

pub fn get_loadavg() -> (f64, f64, f64) {
    fs::read_to_string("/proc/loadavg")
        .map(|contents| {
            let vec = contents.split_whitespace().collect::<Vec<_>>();
            // dbg!(&vec);
            if vec.len() >= 3 {
                let a = vec[0..3]
                    .iter()
                    .map(|v| v.parse::<f64>().unwrap())
                    .collect::<Vec<f64>>();

                return (a[0], a[1], a[2]);
            }
            (0.0, 0.0, 0.0)
        })
        .unwrap()
}

static MEMORY_REGEX: &str = r"^(?P<key>\S*):\s*(?P<value>\d*)\s*kB";
static MEMORY_REGEX_RE: LazyLock<Regex> = LazyLock::new(|| Regex::new(MEMORY_REGEX).unwrap());
pub fn get_memory() -> (u64, u64, u64, u64) {
    let file = File::open("/proc/meminfo").unwrap();
    let buf_reader = BufReader::new(file);
    let mut res_dict = HashMap::new();
    for line in buf_reader.lines() {
        let l = line.unwrap();
        if let Some(caps) = MEMORY_REGEX_RE.captures(&l) {
            res_dict.insert(caps["key"].to_string(), caps["value"].parse::<u64>().unwrap());
        }
    }

    let mem_total = res_dict["MemTotal"];
    let swap_total = res_dict["SwapTotal"];
    let swap_free = res_dict["SwapFree"];

    let mem_used =
        mem_total - res_dict["MemFree"] - res_dict["Buffers"] - res_dict["Cached"] - res_dict["SReclaimable"];

    (mem_total, mem_used, swap_total, swap_free)
}

// The sockets `ss -t` / `ss -u` list without `-a`: every state except
// LISTEN (0A), TIME_WAIT (06), SYN_RECV (03) and CLOSE (07), as iproute2's
// SS_CONN filter. The state is the 4th column of /proc/net/{tcp,udp}[6].
fn is_conn(state: &str) -> bool {
    !matches!(state, "0A" | "06" | "03" | "07")
}

fn count_sockets(content: &str) -> u32 {
    content
        .lines()
        .skip(1)
        .filter(|l| l.split_whitespace().nth(3).is_some_and(is_conn))
        .count() as u32
}

fn proc_sockets(files: &[&str]) -> u32 {
    files
        .iter()
        .filter_map(|f| fs::read_to_string(f).ok())
        .map(|c| count_sockets(&c))
        .sum()
}

fn is_pid(name: &std::ffi::OsStr) -> bool {
    name.to_str()
        .is_some_and(|s| !s.is_empty() && s.bytes().all(|b| b.is_ascii_digit()))
}

// Processes are the numeric entries of /proc, threads the entries of each
// /proc/<pid>/task. No `ss` / `ps` needed, so this also works on busybox
// systems such as OpenWrt (#361).
fn proc_tasks() -> (u32, u32) {
    let (mut p, mut d) = (0, 0);
    if let Ok(entries) = fs::read_dir("/proc") {
        for e in entries.flatten().filter(|e| is_pid(&e.file_name())) {
            p += 1;
            d += fs::read_dir(e.path().join("task")).map_or(1, |t| t.count() as u32);
        }
    }
    (p, d)
}

pub fn tupd() -> (u32, u32, u32, u32) {
    let t = proc_sockets(&["/proc/net/tcp", "/proc/net/tcp6"]);
    let u = proc_sockets(&["/proc/net/udp", "/proc/net/udp6"]);
    let (p, d) = proc_tasks();

    (t, u, p, d)
}

static TRAFFIC_REGEX: &str =
    r"([^\s]+):[\s]{0,}(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)";
static TRAFFIC_REGEX_RE: LazyLock<Regex> = LazyLock::new(|| Regex::new(TRAFFIC_REGEX).unwrap());
pub fn get_sys_traffic(args: &Args) -> (u64, u64) {
    let (mut network_in, mut network_out) = (0, 0);
    let file = File::open("/proc/net/dev").unwrap();
    let buf_reader = BufReader::new(file);
    for line in buf_reader.lines() {
        let l = line.unwrap();

        TRAFFIC_REGEX_RE.captures(&l).and_then(|caps| {
            // println!("caps[0]=>{:?}", caps.get(0).unwrap().as_str());
            let name = caps.get(1).unwrap().as_str();

            // spec iface
            if args.skip_iface(name) {
                return None;
            }

            let net_in = caps.get(2).unwrap().as_str().parse::<u64>().unwrap();
            let net_out = caps.get(10).unwrap().as_str().parse::<u64>().unwrap();

            network_in += net_in;
            network_out += net_out;
            Some(())
        });
    }

    (network_in, network_out)
}

static DF_CMD:&str = "df -Tlm --total -t ext4 -t ext3 -t ext2 -t reiserfs -t jfs -t ntfs -t fat32 -t btrfs -t fuseblk -t zfs -t simfs -t xfs";
pub fn get_hdd(stat: &mut StatRequest) {
    let (mut hdd_total, mut hdd_used) = (0, 0);
    let a = &Command::new("/bin/sh")
        .args(["-c", DF_CMD])
        .output()
        .expect("failed to execute df")
        .stdout;

    let _ = str::from_utf8(a).map(|content| {
        let vs = content.lines().collect::<Vec<&str>>();

        for (idx, s) in vs.iter().enumerate() {
            // header
            if idx == 0 {
                continue;
            }

            let vec = (*s).split_whitespace().collect::<Vec<&str>>();
            if idx == vs.len() - 1 {
                // total
                stat.hdd_total = vec[2].parse::<u64>().unwrap();
                stat.hdd_used = vec[3].parse::<u64>().unwrap();
            } else {
                let di = DiskInfo {
                    name: vec[0].to_string(),
                    mount_point: vec[6].to_string(),
                    file_system: vec[1].to_string(),
                    // TODO: fix this
                    total: vec[2].parse::<u64>().unwrap() * 1024 * 1024,
                    used: vec[3].parse::<u64>().unwrap() * 1024 * 1024,
                    free: vec[4].parse::<u64>().unwrap() * 1024 * 1024,
                };
                stat.disks.push(di);
            }
        }
    });
}

#[derive(Debug, Default)]
pub struct NetSpeed {
    pub diff: f64,
    pub clock: f64,
    pub netrx: u64,
    pub nettx: u64,
    pub avgrx: u64,
    pub avgtx: u64,
}

pub static G_NET_SPEED: LazyLock<Arc<Mutex<NetSpeed>>> = LazyLock::new(|| Arc::new(Mutex::default()));

#[allow(unused)]
pub fn start_net_speed_collect_t(args: &Args) {
    let args_1 = args.clone();
    thread::spawn(move || loop {
        let _ = File::open("/proc/net/dev").map(|file| {
            let buf_reader = BufReader::new(file);
            let (mut avgrx, mut avgtx) = (0, 0);
            for line in buf_reader.lines() {
                let l = line.unwrap();
                let v: Vec<&str> = l.split(':').collect();
                if v.len() < 2 {
                    continue;
                }

                // spec iface
                if args_1.skip_iface(v[0]) {
                    continue;
                }

                let v1: Vec<&str> = v[1].split_whitespace().collect();
                avgrx += v1[0].parse::<u64>().unwrap();
                avgtx += v1[8].parse::<u64>().unwrap();
            }

            let now = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_secs() as f64;

            if let Ok(mut t) = G_NET_SPEED.lock() {
                t.diff = now - t.clock;
                t.clock = now;
                // A counter that went back (interface gone, counter reset)
                // reads as 0 for one sample instead of wrapping around.
                if t.diff > 0.0 {
                    t.netrx = (avgrx.saturating_sub(t.avgrx) as f64 / t.diff) as u64;
                    t.nettx = (avgtx.saturating_sub(t.avgtx) as f64 / t.diff) as u64;
                }
                t.avgrx = avgrx;
                t.avgtx = avgtx;

                // dbg!(&t);
            }
        });
        thread::sleep(Duration::from_millis(SAMPLE_PERIOD));
    });
}

pub static G_CPU_PERCENT: LazyLock<Arc<Mutex<f64>>> = LazyLock::new(|| Arc::new(Mutex::default()));
#[allow(unused)]
pub fn start_cpu_percent_collect_t() {
    let mut pre_cpu: Vec<u64> = vec![0, 0, 0, 0];
    thread::spawn(move || loop {
        let _ = File::open("/proc/stat").map(|file| {
            let mut buf_reader = BufReader::new(file);
            let mut buf = String::new();
            let _ = buf_reader.read_line(&mut buf).map(|_| {
                let cur_cpu = buf
                    .split_whitespace()
                    .enumerate()
                    .filter(|&(idx, _)| idx > 0 && idx < 5)
                    .map(|(_, e)| e.parse::<u64>().unwrap())
                    .collect::<Vec<_>>();

                let pre: u64 = pre_cpu.iter().sum();
                let cur: u64 = cur_cpu.iter().sum();
                let mut st = cur - pre;
                if st == 0 {
                    st = 1;
                }

                let res = 100.0 - (100.0 * (cur_cpu[3] - pre_cpu[3]) as f64 / st as f64);

                // dbg!(&pre_cpu);
                // dbg!(&cur_cpu);

                pre_cpu = cur_cpu;

                if let Ok(mut cpu_percent) = G_CPU_PERCENT.lock() {
                    *cpu_percent = res.round();
                    // dbg!(cpu_percent);
                }
            });
        });

        thread::sleep(Duration::from_millis(SAMPLE_PERIOD));
    });
}

static ONLINE_IPV4: u8 = 1;
static ONLINE_IPV6: u8 = 2;
pub fn get_network(args: &Args) -> (bool, bool) {
    let mut network: [bool; 2] = [(args.online & ONLINE_IPV4) != 0, (args.online & ONLINE_IPV6) != 0];
    if network.iter().any(|&x| x) {
        return network.into();
    }
    let addrs = vec![&args.ipv4_address, &args.ipv6_address];
    for (idx, probe_addr) in addrs.into_iter().enumerate() {
        let _ = probe_addr.to_socket_addrs().map(|mut iter| {
            if let Some(addr) = iter.next() {
                info!("{probe_addr} => {addr}");

                let r = TcpStream::connect_timeout(&addr, Duration::from_millis(TIMEOUT_MS)).map(|s| {
                    network[idx] = true;
                    s.shutdown(Shutdown::Both)
                });

                info!("{r:?}");
            }
        });
    }

    network.into()
}

#[derive(Debug, Default)]
pub struct PingData {
    pub probe_uri: String,
    pub lost_rate: u32,
    pub ping_time: u32,
}

fn start_ping_collect_t(data: &Arc<Mutex<PingData>>) {
    let probe_uri = data.lock().unwrap().probe_uri.clone();
    let ping_data = data.clone();
    thread::spawn(move || {
        // A probe address that doesn't resolve only stops this probe; the
        // client keeps reporting and the probe retries every minute.
        let addr = loop {
            match probe_uri.to_socket_addrs().map(|mut a| a.next()) {
                Ok(Some(addr)) => break addr,
                Ok(None) => error!("probe `{probe_uri}`: no address found, retry in 60s"),
                Err(e) => error!("probe `{probe_uri}`: {e}, retry in 60s"),
            }
            thread::sleep(Duration::from_secs(60));
        };
        info!("{probe_uri} => {addr:?}");
        ping_loop(&ping_data, addr);
    });
}

fn ping_loop(ping_data: &Arc<Mutex<PingData>>, addr: SocketAddr) {
    let mut package_list: LinkedList<i32> = LinkedList::new();
    let mut package_lost: u32 = 0;
    loop {
        if package_list.len() > 100 && package_list.pop_front().unwrap() == 0 {
            package_lost -= 1;
        }

        let instant = Instant::now();
        match TcpStream::connect_timeout(&addr, Duration::from_millis(TIMEOUT_MS)) {
            Ok(s) => {
                let _ = s.shutdown(Shutdown::Both);
                package_list.push_back(1);
            }
            Err(e) => {
                // error!("{:?}", e);
                if e.kind() == ConnectionRefused {
                    package_list.push_back(1);
                } else {
                    package_lost += 1;
                    package_list.push_back(0);
                }
            }
        }
        let time_cost_ms = instant.elapsed().as_millis();

        if let Ok(mut o) = ping_data.lock() {
            o.ping_time = u32::try_from(time_cost_ms).unwrap_or(u32::MAX);
            if package_list.len() > 30 {
                o.lost_rate = package_lost * 100 / u32::try_from(package_list.len()).unwrap_or(u32::MAX);
            }
        }

        thread::sleep(Duration::from_millis(SAMPLE_PERIOD));
    }
}

pub static G_PING_10010: OnceCell<Arc<Mutex<PingData>>> = OnceCell::new();
pub static G_PING_189: OnceCell<Arc<Mutex<PingData>>> = OnceCell::new();
pub static G_PING_10086: OnceCell<Arc<Mutex<PingData>>> = OnceCell::new();

pub fn start_all_ping_collect_t(args: &Args) {
    G_PING_10010
        .set(Arc::new(Mutex::new(PingData {
            probe_uri: args.cu_addr.clone(),
            lost_rate: 0,
            ping_time: 0,
        })))
        .unwrap();
    G_PING_189
        .set(Arc::new(Mutex::new(PingData {
            probe_uri: args.ct_addr.clone(),
            lost_rate: 0,
            ping_time: 0,
        })))
        .unwrap();
    G_PING_10086
        .set(Arc::new(Mutex::new(PingData {
            probe_uri: args.cm_addr.clone(),
            lost_rate: 0,
            ping_time: 0,
        })))
        .unwrap();

    if !args.disable_ping {
        start_ping_collect_t(G_PING_10010.get().unwrap());
        start_ping_collect_t(G_PING_189.get().unwrap());
        start_ping_collect_t(G_PING_10086.get().unwrap());
    }
}

pub fn sample(args: &Args, stat: &mut StatRequest) {
    stat.version = env!("CARGO_PKG_VERSION").to_string();
    stat.vnstat = args.vnstat;

    stat.uptime = get_uptime();

    let (load_1, load_5, load_15) = get_loadavg();
    stat.load_1 = load_1;
    stat.load_5 = load_5;
    stat.load_15 = load_15;

    let (mem_total, mem_used, swap_total, swap_free) = get_memory();
    stat.memory_total = mem_total;
    stat.memory_used = mem_used;
    stat.swap_total = swap_total;
    stat.swap_used = swap_total - swap_free;

    get_hdd(stat);

    let (t, u, p, d) = if args.disable_tupd { (0, 0, 0, 0) } else { tupd() };
    stat.tcp = t;
    stat.udp = u;
    stat.process = p;
    stat.thread = d;

    if args.vnstat {
        // A vnstat failure leaves the traffic at 0 and keeps the rest of the report.
        match vnstat::get_traffic(args) {
            Ok((network_in, network_out, m_network_in, m_network_out)) => {
                stat.network_in = network_in;
                stat.network_out = network_out;
                stat.last_network_in = network_in.saturating_sub(m_network_in);
                stat.last_network_out = network_out.saturating_sub(m_network_out);
            }
            Err(err) => error!("vnstat => {err:#}"),
        }
    } else {
        let (network_in, network_out) = get_sys_traffic(args);
        stat.network_in = network_in;
        stat.network_out = network_out;
    }

    if let Ok(o) = G_CPU_PERCENT.lock() {
        stat.cpu = *o;
    }

    if let Ok(o) = G_NET_SPEED.lock() {
        stat.network_rx = o.netrx;
        stat.network_tx = o.nettx;
    }
    {
        let o = &*G_PING_10010.get().unwrap().lock().unwrap();
        stat.ping_10010 = o.lost_rate.into();
        stat.time_10010 = o.ping_time.into();
    }
    {
        let o = &*G_PING_189.get().unwrap().lock().unwrap();
        stat.ping_189 = o.lost_rate.into();
        stat.time_189 = o.ping_time.into();
    }
    {
        let o = &*G_PING_10086.get().unwrap().lock().unwrap();
        stat.ping_10086 = o.lost_rate.into();
        stat.time_10086 = o.ping_time.into();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const TCP: &str = "  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode
   0: 00000000:0016 00000000:0000 0A 00000000:00000000 00:00000000 00000000     0        0 1 1 0 100 0 0 10 0
   1: 0100007F:1F90 0100007F:C350 01 00000000:00000000 00:00000000 00000000     0        0 2 1 0 20 4 30 10 -1
   2: 0100007F:C350 0100007F:1F90 06 00000000:00000000 03:00000F4E 00000000     0        0 0 3 0
";
    const UDP: &str = "   sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode ref pointer drops
  1: 00000000:0044 00000000:0000 07 00000000:00000000 00:00000000 00000000     0        0 3 2 0 0
  2: 0100007F:A1B2 0100007F:0035 01 00000000:00000000 00:00000000 00000000     0        0 4 2 0 0
";

    #[test]
    fn counts_sockets_like_ss() {
        // LISTEN and TIME_WAIT are not counted
        assert_eq!(count_sockets(TCP), 1);
        // the unconnected (CLOSE) socket is not counted
        assert_eq!(count_sockets(UDP), 1);
        assert_eq!(count_sockets(""), 0);
    }

    #[test]
    fn pid_dirs() {
        assert!(is_pid("123".as_ref()));
        assert!(!is_pid("self".as_ref()));
        assert!(!is_pid("".as_ref()));
    }
}
