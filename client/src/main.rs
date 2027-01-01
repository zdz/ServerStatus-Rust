#![deny(warnings)]
// Exactly one sampler must be built in, or the client reports no data.
#[cfg(all(feature = "native", feature = "sysinfo"))]
compile_error!("features `native` and `sysinfo` exclude each other: use --no-default-features --features native");
#[cfg(not(any(feature = "native", feature = "sysinfo")))]
compile_error!("enable the `sysinfo` (default) or the `native` feature");
#[cfg(all(feature = "native", not(target_os = "linux")))]
compile_error!("the `native` feature only works on Linux");
#[macro_use]
extern crate log;
extern crate pretty_env_logger;
use clap::Parser;
use hyper::header;
use once_cell::sync::Lazy;
use prost::Message;
use std::process;
use std::sync::Mutex;
use std::thread;
use std::thread::sleep;
use std::time::Duration;
use std::time::{SystemTime, UNIX_EPOCH};
use tokio::time;

use stat_common::server_status::{IpInfo, StatRequest, SysInfo};
type GenericError = Box<dyn std::error::Error + Send + Sync>;
type Result<T> = std::result::Result<T, GenericError>;
mod geoip;
mod grpc;
mod status;
mod sys_info;
mod tls;
mod vnstat;

static CU: &str = "gd-cu-v4.ip.zstaticcdn.com:80";
static CT: &str = "gd-ct-v4.ip.zstaticcdn.com:80";
static CM: &str = "gd-cm-v4.ip.zstaticcdn.com:80";

/// Startup retries when the server can't be resolved or reached yet.
/// Backoff doubles from 2s up to 1024s, about 34 minutes in total.
pub const MAX_CONNECT_RETRIES: u32 = 10;

/// Delay before retry number `retry` (1-based).
pub fn connect_retry_delay(retry: u32) -> Duration {
    Duration::from_secs(2_u64.pow(retry))
}

#[derive(Default)]
pub struct ClientConfig {
    ip_info: Option<IpInfo>,
    sys_info: Option<SysInfo>,
}

pub static G_CONFIG: Lazy<Mutex<ClientConfig>> = Lazy::new(|| Mutex::new(ClientConfig::default()));

// https://docs.rs/clap/latest/clap/_derive/index.html#command-attributes
#[derive(Parser, Debug, Clone)]
#[command(author, version = env!("APP_VERSION"), about, long_about = None)]
#[allow(clippy::struct_excessive_bools)]
pub struct Args {
    #[arg(short, long, env = "SSR_ADDR", default_value = "http://127.0.0.1:8080/report")]
    addr: String,
    #[arg(short, long, env = "SSR_USER", default_value = "h1", help = "username")]
    user: String,
    #[arg(
        short,
        long,
        env = "SSR_PASS",
        hide_env_values = true,
        default_value = "p1",
        help = "password"
    )]
    pass: String,
    #[arg(short = 'n', long, env = "SSR_VNSTAT", help = "enable vnstat, default:false")]
    vnstat: bool,
    #[arg(
        long = "vnstat-mr",
        env = "SSR_VNSTAT_MR",
        default_value_t = 1,
        help = "vnstat month rotate 1-28"
    )]
    vnstat_mr: u32,
    #[arg(
        long = "interval",
        env = "SSR_INTERVAL",
        default_value_t = 1,
        help = "data report interval (s)"
    )]
    report_interval: u64,
    #[arg(
        long = "disable-tupd",
        env = "SSR_DISABLE_TUPD",
        help = "disable t/u/p/d, default:false"
    )]
    disable_tupd: bool,
    #[arg(
        long = "disable-ping",
        env = "SSR_DISABLE_PING",
        help = "disable ping, default:false"
    )]
    disable_ping: bool,
    #[arg(
        long = "disable-extra",
        env = "SSR_DISABLE_EXTRA",
        help = "disable extra info report, default:false"
    )]
    disable_extra: bool,
    #[arg(long = "ct",  env = "SSR_CT_ADDR", default_value = CT, help = "China Telecom probe addr")]
    ct_addr: String,
    #[arg(long = "cm",  env = "SSR_CM_ADDR", default_value = CM, help = "China Mobile probe addr")]
    cm_addr: String,
    #[arg(long = "cu",  env = "SSR_CU_ADDR", default_value = CU, help = "China Unicom probe addr")]
    cu_addr: String,
    #[arg(long = "sys-info", help = "show sys info, default:false")]
    sys_info: bool,
    #[arg(long = "ip-info", help = "show ip info, default:false")]
    ip_info: bool,
    #[arg(
        long = "ip-source",
        env = "SSR_IP_SOURCE",
        default_value = "ip-api.com",
        help = "ip info source"
    )]
    ip_source: String,
    #[arg(
        long = "ipv4-addr",
        env = "SSR_IPV4_ADDR",
        default_value = "ipv4.google.com:80",
        help = "ipv4 check address"
    )]
    ipv4_address: String,
    #[arg(
        long = "ipv6-addr",
        env = "SSR_IPV6_ADDR",
        default_value = "ipv6.google.com:80",
        help = "ipv6 check address"
    )]
    ipv6_address: String,
    #[arg(
        short = 'o',
        long,
        env = "SSR_ONLINE",
        default_value = "0",
        help = "online 1:ipv4, 2:ipv6, 3:both"
    )]
    online: u8,
    #[arg(long = "json", help = "use json protocol, default:false")]
    json: bool,
    #[arg(short = '6', long = "ipv6", help = "ipv6 only, default:false")]
    ipv6: bool,
    // for group
    #[arg(short, long, env = "SSR_GID", default_value = "", help = "group id")]
    gid: String,
    #[arg(
        long = "alias",
        env = "SSR_ALIAS",
        default_value = "unknown",
        help = "alias for host"
    )]
    alias: String,
    #[arg(short, long, env = "SSR_WEIGHT", default_value = "0", help = "weight for rank")]
    weight: u64,
    #[arg(
        long = "disable-notify",
        env = "SSR_DISABLE_NOTIFY",
        help = "disable notify, default:false"
    )]
    disable_notify: bool,
    #[arg(short = 't', long = "type", env = "SSR_TYPE", default_value = "", help = "host type")]
    host_type: String,
    #[arg(long = "mtls", env = "SSR_MTLS", help = "enable mTLS, default:false")]
    mtls: bool,
    #[arg(long, env = "SSR_TLS_DIR", default_value = "tls", help = "tls certs dir")]
    tls_dir: String,
    #[arg(long, env = "SSR_LOC", default_value = "", help = "location")]
    location: String,
    #[arg(short = 'd', long = "debug", env = "SSR_DEBUG", help = "debug mode, default:false")]
    debug: bool,
    #[arg(
        short = 'i',
        long = "iface",
        env = "SSR_IFACE",
        default_values_t = Vec::<String>::new(),
        value_delimiter = ',',
        help = "iface list, eg: eth0,eth1"
    )]
    iface: Vec<String>,
    #[arg(
        short = 'e',
        long = "exclude-iface",
        env = "SSR_EXCLUDE_IFACE",
        default_value = "lo,docker,vnet,veth,vmbr,kube,br-",
        value_delimiter = ',',
        help = "exclude iface"
    )]
    exclude_iface: Vec<String>,
    #[arg(long, env = "SSR_PROXY", default_value = "", help = "proxy")]
    proxy: String,
    #[arg(long, env = "SSR_NO_PROXY", default_value = "", help = "no proxy, eg: ip-api.com")]
    no_proxy: String,
}

impl Args {
    #[must_use]
    pub fn skip_iface(&self, name: &str) -> bool {
        let name = name.trim();
        if !self.iface.is_empty() {
            if self.iface.iter().any(|fa| name.eq(fa)) {
                return false;
            }
            return true;
        }
        self.exclude_iface.iter().any(|sk| name.contains(sk))
    }
}

fn sample_all(args: &Args, stat_base: &StatRequest) -> StatRequest {
    // dbg!(&stat_base);
    let mut stat_rt = stat_base.clone();

    #[cfg(all(feature = "native", not(feature = "sysinfo"), target_os = "linux"))]
    status::sample(args, &mut stat_rt);
    #[cfg(all(feature = "sysinfo", not(feature = "native")))]
    sys_info::sample(args, &mut stat_rt);

    stat_rt.latest_ts = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_secs();

    if !args.disable_extra {
        if let Ok(o) = G_CONFIG.lock() {
            if let Some(ip_info) = o.ip_info.as_ref() {
                stat_rt.ip_info = Some(ip_info.clone());
            }
            if let Some(sys_info) = o.sys_info.as_ref() {
                stat_rt.sys_info = Some(sys_info.clone());
            }
        }
    }

    stat_rt
}

fn http_report(args: &Args, stat_base: &mut StatRequest) -> Result<()> {
    // Parsed as a URL so IPv6 literals ([::1]) and default ports work.
    let url = reqwest::Url::parse(&args.addr).map_err(|e| format!("invalid server address `{}`: {e}", args.addr))?;
    let mut retries = 0;
    let tcp_addr = loop {
        let err: GenericError = match url.socket_addrs(|| None) {
            Ok(addrs) => match addrs.into_iter().next() {
                Some(addr) => break addr,
                None => format!("no address found for {url}").into(),
            },
            Err(e) => Box::new(e),
        };
        if retries >= MAX_CONNECT_RETRIES {
            return Err(err);
        }
        retries += 1;
        let delay = connect_retry_delay(retries);
        eprintln!("Name resolution failed ({err}), retrying in {delay:?}...");
        sleep(delay);
    };
    let (ipv4, ipv6) = (tcp_addr.is_ipv4(), tcp_addr.is_ipv6());
    if ipv4 {
        stat_base.online4 = ipv4;
    }
    if ipv6 {
        stat_base.online6 = ipv6;
    }

    let mut http_client_builder = crate::tls::http_client_builder()
        .pool_max_idle_per_host(1)
        .connect_timeout(Duration::from_secs(5))
        .user_agent(format!("{}/{}", env!("CARGO_BIN_NAME"), env!("CARGO_PKG_VERSION")));

    if !args.proxy.is_empty() {
        let mut proxy = reqwest::Proxy::all(&args.proxy)?;
        if !args.no_proxy.is_empty() {
            proxy = proxy.no_proxy(reqwest::NoProxy::from_string(&args.no_proxy));
        }

        http_client_builder = http_client_builder.proxy(proxy);
    }

    let http_client = http_client_builder.build()?;
    loop {
        let stat_rt = sample_all(args, stat_base);

        let body_data: Option<Vec<u8>>;
        let mut content_type = "application/octet-stream";
        if args.json {
            let data = serde_json::to_string(&stat_rt)?;
            trace!("json_str => {:?}", serde_json::to_string(&data)?);
            body_data = Some(data.into());
            content_type = "application/json";
        } else {
            let buf = stat_rt.encode_to_vec();
            body_data = Some(buf);
            // content_type = "application/octet-stream";
        }
        // byte 581, json str 1281
        // dbg!(&body_data.as_ref().unwrap().len());

        let client = http_client.clone();
        let url = args.addr.clone();
        let auth_pass = args.pass.clone();
        let auth_user: String;
        let ssr_auth: &str;
        if args.gid.is_empty() {
            auth_user = args.user.clone();
            ssr_auth = "single";
        } else {
            auth_user = args.gid.clone();
            ssr_auth = "group";
        }

        // http
        tokio::spawn(async move {
            match client
                .post(&url)
                .basic_auth(auth_user, Some(auth_pass))
                .timeout(Duration::from_secs(3))
                .header(header::CONTENT_TYPE.as_str(), content_type)
                .header("ssr-auth", ssr_auth)
                .body(body_data.unwrap())
                .send()
                .await
            {
                Ok(resp) if resp.status().is_success() => {
                    info!("report resp => {}", resp.status());
                }
                Ok(resp) => {
                    let status = resp.status();
                    let hint = match status.as_u16() {
                        401 => " (wrong user/password, or -g missing for a group)",
                        403 => " (credentials don't match the reported host)",
                        400 => " (the server rejected the data; check client/server versions)",
                        _ => "",
                    };
                    error!("report rejected => HTTP {status}{hint}");
                }
                Err(err) => {
                    error!("report error => {}", err.without_url());
                }
            }
        });

        thread::sleep(Duration::from_secs(args.report_interval));
    }
}

async fn refresh_ip_info(args: &Args) {
    // refresh/1 hour
    let mut interval = time::interval(time::Duration::from_secs(3600));
    loop {
        info!("get ip info from ip-api.com");
        match geoip::get_ip_info(args).await {
            Ok(ip_info) => {
                info!("refresh_ip_info succ => {ip_info:?}");
                if let Ok(mut o) = G_CONFIG.lock() {
                    o.ip_info = Some(ip_info);
                }
            }
            Err(err) => {
                error!("refresh_ip_info error => {err:?}");
            }
        }

        interval.tick().await;
    }
}

#[tokio::main]
async fn main() -> Result<()> {
    pretty_env_logger::init();
    tls::install_crypto_provider();
    let mut args = Args::parse();
    args.iface.retain(|e| !e.trim().is_empty());
    args.exclude_iface.retain(|e| !e.trim().is_empty());
    if args.debug {
        let mut shown = args.clone();
        shown.pass = "***".into();
        dbg!(&shown);
    }

    if args.ip_info {
        let info = geoip::get_ip_info(&args).await?;
        dbg!(info);
        process::exit(0);
    }

    // support check (sysinfo 0.40 removed IS_SUPPORTED_SYSTEM)
    if let Err(sysinfo::Error::Unsupported) = sysinfo::System::new() {
        panic!("当前系统不支持，请切换到Python跨平台版本!");
    }

    let sys_info = sys_info::collect_sys_info(&args);
    let sys_info_json = serde_json::to_string(&sys_info)?;
    let sys_id = sys_info::gen_sys_id(&sys_info);
    eprintln!("sys id: {sys_id}");
    eprintln!("sys info: {sys_info_json}");

    if args.sys_info {
        sys_info::print_sysinfo();
        process::exit(0);
    }

    if let Ok(mut o) = G_CONFIG.lock() {
        o.sys_info = Some(sys_info);
    }

    // use native
    #[cfg(all(feature = "native", not(feature = "sysinfo"), target_os = "linux"))]
    {
        eprintln!("feature native enabled");
        status::start_cpu_percent_collect_t();
        status::start_net_speed_collect_t(&args);
    }

    // use sysinfo
    #[cfg(all(feature = "sysinfo", not(feature = "native")))]
    {
        eprintln!("feature sysinfo enabled");
        sys_info::start_cpu_percent_collect_t();
        sys_info::start_net_speed_collect_t(&args);
    }

    status::start_all_ping_collect_t(&args);
    let (ipv4, ipv6) = status::get_network(&args);
    eprintln!("get_network (ipv4, ipv6) => ({ipv4}, {ipv6})");

    if !args.disable_extra {
        // refresh ip info
        let args_1 = args.clone();
        tokio::spawn(async move { refresh_ip_info(&args_1).await });
    }

    let mut stat_base = StatRequest {
        name: args.user.clone(),
        frame: "data".to_string(),
        online4: ipv4,
        online6: ipv6,
        vnstat: args.vnstat,
        weight: args.weight,
        notify: true,
        version: env!("CARGO_PKG_VERSION").to_string(),
        ..Default::default()
    };
    if !args.gid.is_empty() {
        stat_base.gid = args.gid.clone();
        if stat_base.name.eq("h1") {
            stat_base.name = sys_id;
        }
        if args.alias.eq("unknown") {
            args.alias = stat_base.name.clone();
        } else {
            stat_base.alias = args.alias.clone();
        }
    }
    if args.disable_notify {
        stat_base.notify = false;
    }
    if !args.host_type.is_empty() {
        stat_base.r#type = args.host_type.clone();
    }
    if !args.location.is_empty() {
        stat_base.location = args.location.clone();
    }
    // dbg!(&stat_base);

    // Reporting only returns on a fatal error; exit non-zero so systemd's
    // Restart=on-failure brings the client back.
    if args.addr.starts_with("http") {
        if let Err(err) = http_report(&args, &mut stat_base) {
            eprintln!("❌ {err}");
            process::exit(1);
        }
    } else if args.addr.starts_with("grpc") {
        grpc::report(&args, &mut stat_base).await?;
    } else {
        eprintln!(
            "❌ invalid server address `{}`: must start with http(s):// or grpc(s)://",
            args.addr
        );
        process::exit(1);
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    // names from /proc/net/dev are padded with spaces
    #[test]
    fn skip_iface_ignores_padding() {
        let args = Args::parse_from(["stat_client", "-i", "eth0"]);
        assert!(!args.skip_iface("  eth0"));
        assert!(args.skip_iface("    lo"));
    }
}
