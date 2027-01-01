#![allow(unused)]
use anyhow::Result;
use chrono::{DateTime, Datelike, Local, NaiveDate, TimeZone, Timelike};
use once_cell::sync::OnceCell;
use serde::{Deserialize, Serialize};
use std::borrow::Cow;
use std::collections::HashMap;
use std::fmt::Write as _;
use std::fs;
use std::fs::File;
use std::io::Write;
use std::sync::mpsc::sync_channel;
use std::sync::mpsc::{SyncSender, TrySendError};
use std::sync::{Arc, LazyLock, Mutex};
use std::thread;
use std::time::Duration;
use std::time::{SystemTime, UNIX_EPOCH};

use crate::config::Host;
use crate::notifier::{Event, Notifier};
use crate::payload::{HostStat, StatsResp};

const SAVE_INTERVAL: u64 = 60;
const STATS_FILE: &str = "stats.json";
const OS_LIST: [&str; 10] = [
    "centos", "debian", "ubuntu", "arch", "windows", "macos", "pi", "android", "linux", "freebsd",
];

static STAT_SENDER: OnceCell<SyncSender<Cow<HostStat>>> = OnceCell::new();

/// Why a report was not accepted.
#[derive(Debug)]
pub enum ReportError {
    /// The payload is not a valid stat record.
    Invalid(serde_json::Error),
    /// The server can't take more reports right now.
    Busy,
}

impl std::fmt::Display for ReportError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Invalid(err) => write!(f, "invalid stat data: {err}"),
            Self::Busy => f.write_str("server busy, try again later"),
        }
    }
}

/// A host's traffic counters at the start of its billing period, as saved
/// in stats.json.
#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize)]
struct Baseline {
    network_in: u64,
    network_out: u64,
    #[serde(default)]
    period: Option<i32>,
}

impl Baseline {
    fn apply(self, host: &mut Host, now: DateTime<Local>) {
        host.last_network_in = self.network_in;
        host.last_network_out = self.network_out;
        // Files from older versions have no period: take the current one.
        host.network_period = Some(self.period.unwrap_or_else(|| billing_period(now, host.monthstart)));
    }
}

/// Months since year 0 of the billing period `now` falls in. A period starts
/// on day `monthstart`, or on the last day of a shorter month.
pub fn billing_period<Tz: TimeZone>(now: DateTime<Tz>, monthstart: u32) -> i32 {
    let (year, month) = (now.year(), now.month());
    let days = NaiveDate::from_ymd_opt(year, month, 1)
        .and_then(|d| d.checked_add_months(chrono::Months::new(1)))
        .and_then(|d| d.pred_opt())
        .map_or(31, |d| d.day());
    let index = year * 12 + month.cast_signed() - 1;
    if now.day() >= monthstart.clamp(1, days) {
        index
    } else {
        index - 1
    }
}

/// Updates the host's monthly baseline from a report and returns the
/// baseline to show with it. The baseline restarts once when the billing
/// period changes, and when a counter went back (the host rebooted).
fn update_baseline(info: &mut Host, network_in: u64, network_out: u64, period: i32) -> (u64, u64) {
    let went_back = (network_in != 0 && network_in < info.last_network_in)
        || (network_out != 0 && network_out < info.last_network_out);
    if info.network_period != Some(period) || went_back {
        info.last_network_in = network_in;
        info.last_network_out = network_out;
        info.network_period = Some(period);
    }
    (info.last_network_in, info.last_network_out)
}

/// Writes the served stats plus every host's baseline, including hosts that
/// have not reported since the last restart.
fn save_stats(resp: &StatsResp, hosts_map: &HashMap<String, Host>) -> Result<()> {
    let mut v = serde_json::to_value(resp)?;
    let baselines: HashMap<&str, Baseline> = hosts_map
        .iter()
        .filter(|(_, h)| h.network_period.is_some())
        .map(|(name, h)| {
            (
                name.as_str(),
                Baseline {
                    network_in: h.last_network_in,
                    network_out: h.last_network_out,
                    period: h.network_period,
                },
            )
        })
        .collect();
    if resp.servers.is_empty() && baselines.is_empty() {
        return Ok(());
    }
    v["baselines"] = serde_json::to_value(baselines)?;
    crate::fsutil::write_atomic(STATS_FILE, serde_json::to_string(&v)?.as_bytes())?;
    Ok(())
}

/// Queues a notification without blocking: the stat and timer threads hold
/// locks here, and a stuck notifier must not stall them.
fn queue_notify(tx: &SyncSender<(Event, Arc<HostStat>)>, event: Event, stat: &Arc<HostStat>) {
    if let Err(err) = tx.try_send((event, Arc::clone(stat))) {
        let (event, stat) = match err {
            TrySendError::Full(v) | TrySendError::Disconnected(v) => v,
        };
        error!("notify queue full, dropped {event:?} for `{}`", stat.name);
    }
}

pub struct StatsMgr {
    resp_json: Arc<Mutex<String>>,
    stats_data: Arc<Mutex<StatsResp>>,
    hosts_map: Arc<Mutex<HashMap<String, Host>>>,
}

impl StatsMgr {
    pub fn new() -> Self {
        Self {
            resp_json: Arc::new(Mutex::new("{}".to_string())),
            stats_data: Arc::new(Mutex::new(StatsResp::new())),
            hosts_map: Arc::new(Mutex::new(HashMap::new())),
        }
    }

    /// Baselines from stats.json: the `baselines` map, or for files from
    /// older versions the `last_network_*` of each entry in `servers`.
    fn load_baselines() -> HashMap<String, Baseline> {
        let contents = match fs::read_to_string(STATS_FILE) {
            Ok(s) => s,
            Err(err) if err.kind() == std::io::ErrorKind::NotFound => return HashMap::new(),
            Err(err) => {
                error!("can't read {STATS_FILE}: {err}");
                return HashMap::new();
            }
        };
        let Ok(stats_json) = serde_json::from_str::<serde_json::Value>(&contents) else {
            warn!("ignore invalid {STATS_FILE}");
            return HashMap::new();
        };
        if let Ok(baselines) = serde_json::from_value::<HashMap<String, Baseline>>(stats_json["baselines"].clone()) {
            return baselines;
        }
        let mut baselines = HashMap::new();
        for v in stats_json["servers"].as_array().into_iter().flatten() {
            if let (Some(name), Some(network_in), Some(network_out)) = (
                v["name"].as_str(),
                v["last_network_in"].as_u64(),
                v["last_network_out"].as_u64(),
            ) {
                baselines.insert(
                    name.to_owned(),
                    Baseline {
                        network_in,
                        network_out,
                        period: None,
                    },
                );
            }
        }
        baselines
    }

    /// Saves stats.json now, e.g. on shutdown.
    pub fn save(&self) {
        let resp = self.stats_data.lock().unwrap();
        let hosts_map = self.hosts_map.lock().unwrap();
        if let Err(err) = save_stats(&resp, &hosts_map) {
            error!("save {STATS_FILE} fail: {err:#}");
        }
    }

    #[allow(clippy::too_many_lines)]
    #[allow(clippy::unnecessary_wraps)]
    pub fn init(
        &mut self,
        cfg: &'static crate::config::Config,
        notifies: Arc<Mutex<Vec<Box<dyn Notifier + Send>>>>,
    ) -> Result<()> {
        let hosts_map_base = self.hosts_map.clone();
        *hosts_map_base.lock().unwrap() = cfg.hosts_map.clone();

        // Restore the monthly baselines. Group members only come back when
        // they report, so theirs wait in `saved` until then.
        let mut saved = Self::load_baselines();
        if let Ok(mut hosts_map) = hosts_map_base.lock() {
            let now = Local::now();
            for (name, host) in hosts_map.iter_mut() {
                if let Some(b) = saved.remove(name) {
                    b.apply(host, now);
                }
            }
        }
        let saved = Arc::new(Mutex::new(saved));

        let (stat_tx, stat_rx) = sync_channel(512);
        STAT_SENDER.set(stat_tx).unwrap();
        let (notifier_tx, notifier_rx) = sync_channel(512);

        let stat_map: Arc<Mutex<HashMap<String, Arc<HostStat>>>> = Arc::new(Mutex::new(HashMap::new()));

        // stat_rx thread
        thread::spawn({
            let hosts_map = hosts_map_base.clone();
            let stat_map = stat_map.clone();
            let notifier_tx = notifier_tx.clone();
            let saved = saved.clone();

            move || loop {
                while let Ok(mut stat) = stat_rx.recv() {
                    trace!("recv stat `{stat:?}");

                    let mut stat_t = stat.to_mut();

                    // group mode
                    if !stat_t.gid.is_empty() {
                        if stat_t.alias.is_empty() {
                            stat_t.alias = stat_t.name.clone();
                        }

                        if let Ok(mut hosts_map) = hosts_map.lock() {
                            match hosts_map.get(&stat_t.name) {
                                Some(host) if host.gid == stat_t.gid => {}
                                // A configured host, or a live member of another
                                // group (dropped after group_gc): not this group's.
                                Some(host) => {
                                    warn!(
                                        "reject group `{}` report for `{}`, taken by `{}`",
                                        stat_t.gid,
                                        stat_t.name,
                                        if host.gid.is_empty() { "hosts" } else { &host.gid }
                                    );
                                    continue;
                                }
                                None => {
                                    let Some(group) = cfg.hosts_group_map.get(&stat_t.gid) else {
                                        continue;
                                    };
                                    let mut host = group.inst_host(&stat_t.name);
                                    if let Some(b) = saved.lock().unwrap().remove(&stat_t.name) {
                                        b.apply(&mut host, Local::now());
                                    }
                                    hosts_map.insert(stat_t.name.clone(), host);
                                }
                            }
                        }
                    }

                    //
                    if let Ok(mut hosts_map) = hosts_map.lock() {
                        let host_info = hosts_map.get_mut(&stat_t.name);
                        if host_info.is_none() {
                            error!("invalid stat `{stat_t:?}");
                            continue;
                        }
                        let info = host_info.unwrap();

                        if info.disabled {
                            continue;
                        }

                        // 补齐
                        if stat_t.location.is_empty() {
                            stat_t.location = info.location.clone();
                        }
                        if stat_t.host_type.is_empty() {
                            stat_t.host_type = info.r#type.clone();
                        }
                        stat_t.notify = info.notify && stat_t.notify;
                        stat_t.pos = info.pos;
                        stat_t.disabled = info.disabled;
                        stat_t.weight += info.weight;
                        stat_t.labels = info.labels.clone();

                        // !group
                        if !info.alias.is_empty() {
                            stat_t.alias = info.alias.clone();
                        }

                        info.latest_ts = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_secs();
                        stat_t.latest_ts = info.latest_ts;

                        // last_network_in/out (vnstat clients send their own)
                        if !stat_t.vnstat {
                            let period = billing_period(Local::now(), info.monthstart);
                            (stat_t.last_network_in, stat_t.last_network_out) =
                                update_baseline(info, stat_t.network_in, stat_t.network_out, period);
                        }

                        // uptime str
                        let day = stat_t.uptime / (3600 * 24);
                        if day > 0 {
                            stat_t.uptime_str = format!("{day} 天");
                        } else {
                            stat_t.uptime_str = format!(
                                "{:02}:{:02}:{:02}",
                                stat_t.uptime / 3600,
                                (stat_t.uptime / 60) % 60,
                                stat_t.uptime % 60
                            );
                        }

                        info!("update stat `{stat_t:?}");
                        if let Ok(mut host_stat_map) = stat_map.lock() {
                            let mut notify_up = false;
                            if let Some(pre_stat) = host_stat_map.get(&stat_t.name) {
                                if stat_t.ip_info.is_none() {
                                    stat_t.ip_info = pre_stat.ip_info.clone();
                                }

                                // `disabled` marks a host whose NodeDown went out.
                                if stat_t.notify && pre_stat.disabled {
                                    notify_up = true;
                                }
                            }
                            let arc_stat = Arc::new(stat.into_owned());
                            if notify_up {
                                queue_notify(&notifier_tx, Event::NodeUp, &arc_stat);
                            }
                            host_stat_map.insert(arc_stat.name.clone(), arc_stat);
                            //trace!("{:?}", host_stat_map);
                        }
                    }
                }
            }
        });

        // timer thread
        thread::spawn({
            let resp_json = self.resp_json.clone();
            let stats_data = self.stats_data.clone();
            let hosts_map = hosts_map_base.clone();
            let stat_map = stat_map.clone();
            let notifier_tx = notifier_tx.clone();
            let mut latest_notify_ts = 0_u64;
            let mut latest_save_ts = 0_u64;
            let mut latest_group_gc = 0_u64;
            let mut latest_alert_check_ts = 0_u64;
            move || loop {
                thread::sleep(Duration::from_millis(500));

                let mut resp = StatsResp::new();
                let now = resp.updated;
                let mut any_notified = false;

                // group gc: drop members gone for group_gc, but not before
                // their NodeDown went out (`disabled`), or it would be lost.
                if latest_group_gc + cfg.group_gc < now {
                    latest_group_gc = now;
                    let mut kept = std::collections::HashSet::new();
                    if let Ok(mut sm) = stat_map.lock() {
                        sm.retain(|_, o| {
                            o.gid.is_empty() || o.latest_ts + cfg.group_gc >= now || (o.notify && !o.disabled)
                        });
                        kept.extend(sm.keys().cloned());
                    }
                    if let Ok(mut hm) = hosts_map.lock() {
                        hm.retain(|name, o| {
                            o.gid.is_empty() || o.latest_ts + cfg.group_gc >= now || kept.contains(name)
                        });
                    }
                }

                if let Ok(mut host_stat_map) = stat_map.lock() {
                    for stat in host_stat_map.values_mut() {
                        if stat.disabled {
                            resp.servers.push(Arc::clone(stat));
                            continue;
                        }
                        let notify_event = {
                            let o = Arc::make_mut(stat);
                            // 30s 下线
                            if o.latest_ts + cfg.offline_threshold < now {
                                o.online4 = false;
                                o.online6 = false;
                            }

                            // labels
                            if !o.labels.contains("os=") {
                                if let Some(sys_info) = &o.sys_info {
                                    let os_r = format!("{} {}", sys_info.os_release, sys_info.os_name).to_lowercase();
                                    for s in &OS_LIST {
                                        if os_r.contains(s) {
                                            if o.labels.is_empty() {
                                                write!(o.labels, "os={s}");
                                            } else {
                                                write!(o.labels, ";os={s}");
                                            }
                                            break;
                                        }
                                    }
                                }
                            }

                            // determine notify event (o is dropped after this block)
                            if o.notify && latest_notify_ts + cfg.notify_interval < now {
                                if o.online4 || o.online6 {
                                    Some(Event::Custom)
                                } else {
                                    o.disabled = true;
                                    Some(Event::NodeDown)
                                }
                            } else {
                                None
                            }
                        };

                        // client notify — Arc::clone is O(1), no HostStat copy
                        if let Some(event) = notify_event {
                            queue_notify(&notifier_tx, event, stat);
                            any_notified = true;
                        }

                        resp.servers.push(Arc::clone(stat));
                    }
                    if any_notified {
                        latest_notify_ts = now;
                    }
                }

                resp.servers.sort_by(|a, b| {
                    if a.weight != b.weight {
                        return a.weight.cmp(&b.weight).reverse();
                    }
                    if a.pos != b.pos {
                        return a.pos.cmp(&b.pos);
                    }
                    // same group
                    a.alias.cmp(&b.alias)
                });

                // last_network_in/out save /60s
                if latest_save_ts + SAVE_INTERVAL < now {
                    latest_save_ts = now;
                    let saved = hosts_map.lock().map(|hm| save_stats(&resp, &hm));
                    match saved {
                        Ok(Ok(())) => trace!("save {STATS_FILE} succ!"),
                        Ok(Err(err)) => error!("save {STATS_FILE} fail: {err:#}"),
                        Err(_) => error!("save {STATS_FILE} fail: hosts lock poisoned"),
                    }
                }
                //
                if let Ok(mut o) = resp_json.lock() {
                    *o = serde_json::to_string(&resp).unwrap();
                }
                if let Ok(mut o) = stats_data.lock() {
                    *o = resp;
                }
            }
        });

        // notify thread
        thread::spawn(move || loop {
            while let Ok(msg) = notifier_rx.recv() {
                let (e, stat) = msg;
                let notify_list = &*notifies.lock().unwrap();
                trace!("recv notify => {e:?}, {stat:?}");
                for n in notify_list {
                    trace!("{} notify {:?} => {:?}", n.kind(), e, stat);
                    if let Err(err) = n.notify(&e, &stat) {
                        error!("{} notify {e:?} for `{}` failed: {err:#}", n.kind(), stat.name);
                    }
                }
            }
        });

        Ok(())
    }

    pub fn get_stats(&self) -> Arc<Mutex<StatsResp>> {
        self.stats_data.clone()
    }

    pub fn get_stats_json(&self) -> String {
        self.resp_json.lock().unwrap().to_string()
    }

    /// Queues a report. It fails if the data is not a valid stat record or
    /// the queue is full; checks that need the host list (a group member
    /// taking a configured name) happen later and are only logged.
    #[allow(clippy::unused_self)]
    pub fn report(&self, data: serde_json::Value) -> Result<(), ReportError> {
        static SENDER: LazyLock<SyncSender<Cow<'static, HostStat>>> =
            LazyLock::new(|| STAT_SENDER.get().unwrap().clone());

        let stat: HostStat = serde_json::from_value(data).map_err(|err| {
            warn!("reject report => {err}");
            ReportError::Invalid(err)
        })?;
        trace!("send stat => {stat:?} ");
        SENDER.try_send(Cow::Owned(stat)).map_err(|err| {
            warn!(
                "reject report => stat queue {}",
                if matches!(err, TrySendError::Full(_)) {
                    "full"
                } else {
                    "closed"
                }
            );
            ReportError::Busy
        })
    }

    pub fn get_all_info(&self) -> Result<serde_json::Value> {
        let data = self.stats_data.lock().unwrap();
        let mut resp_json = serde_json::to_value(&*data)?;
        // for skip_serializing
        if let Some(srv_list) = resp_json["servers"].as_array_mut() {
            for (idx, stat) in data.servers.iter().enumerate() {
                if let Some(srv) = srv_list[idx].as_object_mut() {
                    srv.insert("ip_info".into(), serde_json::to_value(stat.ip_info.as_ref())?);
                    srv.insert("sys_info".into(), serde_json::to_value(stat.sys_info.as_ref())?);
                    srv.insert("disks".into(), serde_json::to_value(&stat.disks)?);
                }
            }
        } else {
            // todo!()
        }

        Ok(resp_json)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::Utc;

    fn at(y: i32, m: u32, d: u32) -> DateTime<Utc> {
        Utc.with_ymd_and_hms(y, m, d, 12, 0, 0).unwrap()
    }

    #[test]
    fn billing_period_starts_on_monthstart() {
        assert_eq!(billing_period(at(2027, 3, 1), 1), 2027 * 12 + 2);
        assert_eq!(billing_period(at(2027, 3, 14), 15), 2027 * 12 + 1);
        assert_eq!(billing_period(at(2027, 3, 15), 15), 2027 * 12 + 2);
        // January before the start day belongs to the previous December.
        assert_eq!(billing_period(at(2027, 1, 5), 10), 2026 * 12 + 11);
        // monthstart 31 in a 28-day February starts on the 28th.
        assert_eq!(billing_period(at(2027, 2, 27), 31), 2027 * 12);
        assert_eq!(billing_period(at(2027, 2, 28), 31), 2027 * 12 + 1);
    }

    #[test]
    fn baseline_is_sent_from_the_first_report() {
        let mut host = Host::default();
        // First report: the baseline is this counter, so the month shows 0
        // (it used to show the whole counter, then drop on the next report).
        assert_eq!(update_baseline(&mut host, 500, 80, 1), (500, 80));
        assert_eq!(update_baseline(&mut host, 550, 90, 1), (500, 80));
    }

    #[test]
    fn baseline_resets_once_per_period_and_after_reboot() {
        let mut host = Host::default();
        update_baseline(&mut host, 500, 80, 1);
        // New period: reset once, then keep.
        assert_eq!(update_baseline(&mut host, 700, 100, 2), (700, 100));
        assert_eq!(update_baseline(&mut host, 800, 110, 2), (700, 100));
        // Either counter going back (reboot) restarts the baseline.
        assert_eq!(update_baseline(&mut host, 900, 5, 2), (900, 5));
        assert_eq!(update_baseline(&mut host, 10, 50, 2), (10, 50));
        // A zero counter (not reported) does not count as going back.
        assert_eq!(update_baseline(&mut host, 0, 60, 2), (10, 50));
    }

    #[test]
    fn restored_baseline_from_old_file_keeps_current_period() {
        let mut host = Host {
            monthstart: 1,
            ..Default::default()
        };
        let now = Local::now();
        Baseline {
            network_in: 25,
            network_out: 7,
            period: None,
        }
        .apply(&mut host, now);
        let period = billing_period(now, 1);
        assert_eq!(update_baseline(&mut host, 100, 20, period), (25, 7));
    }

    #[test]
    fn report_rejects_invalid_data() {
        let mgr = StatsMgr::new();
        let err = mgr.report(serde_json::json!({ "name": "h1" })).unwrap_err();
        assert!(matches!(err, ReportError::Invalid(_)));
    }
}
