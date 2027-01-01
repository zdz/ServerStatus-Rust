#![deny(warnings)]
use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::env;
use std::fs;
use uuid::Uuid;

use crate::notifier;

fn default_as_true() -> bool {
    true
}
fn default_grpc_addr() -> String {
    "0.0.0.0:9394".to_string()
}
fn default_http_addr() -> String {
    "0.0.0.0:8080".to_string()
}
fn default_workspace() -> String {
    "/opt/ServerStatus".to_string()
}
fn default_tls_dir() -> String {
    "tls".to_string()
}

#[derive(Debug, Clone, Default, Deserialize, Serialize)]
pub struct Host {
    pub name: String,
    pub password: String,
    #[serde(default = "Default::default")]
    pub alias: String,
    #[serde(default = "Default::default")]
    pub location: String,
    #[serde(default = "Default::default")]
    pub r#type: String,
    #[serde(default = "u32::default")]
    pub monthstart: u32,
    #[serde(default = "default_as_true")]
    pub notify: bool,
    #[serde(default = "bool::default")]
    pub disabled: bool,
    #[serde(default = "Default::default")]
    pub labels: String,

    #[serde(skip_deserializing)]
    pub last_network_in: u64,
    #[serde(skip_deserializing)]
    pub last_network_out: u64,
    /// Billing period the two baselines above belong to (`stats::billing_period`).
    #[serde(skip)]
    pub network_period: Option<i32>,

    // user data
    #[serde(skip_serializing, skip_deserializing)]
    pub pos: usize,
    #[serde(default = "Default::default", skip_serializing)]
    pub weight: u64,
    #[serde(default = "Default::default")]
    pub gid: String,
    #[serde(default = "Default::default")]
    pub latest_ts: u64,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct HostGroup {
    pub gid: String,
    pub password: String,
    #[serde(default = "Default::default")]
    pub location: String,
    #[serde(default = "Default::default")]
    pub r#type: String,
    #[serde(default = "default_as_true")]
    pub notify: bool,
    // user data
    #[serde(skip_serializing, skip_deserializing)]
    pub pos: usize,
    #[serde(default = "Default::default", skip_serializing)]
    pub weight: u64,
    #[serde(default = "Default::default")]
    pub labels: String,
}

impl HostGroup {
    pub fn inst_host(&self, name: &str) -> Host {
        Host {
            name: name.to_owned(),
            gid: self.gid.clone(),
            password: self.password.clone(),
            location: self.location.clone(),
            r#type: self.r#type.clone(),
            monthstart: 1,
            notify: self.notify,
            pos: self.pos,
            weight: self.weight,
            labels: self.labels.clone(),
            ..Default::default()
        }
    }
}

#[derive(Debug, Deserialize, Serialize)]
pub struct Config {
    #[serde(default = "default_http_addr")]
    pub http_addr: String,
    #[serde(default = "default_grpc_addr")]
    pub grpc_addr: String,
    #[serde(default = "Default::default")]
    pub notify_interval: u64,
    #[serde(default = "Default::default")]
    pub offline_threshold: u64,
    #[serde(default = "Default::default")]
    pub grpc_tls: u32,
    #[serde(default = "default_tls_dir")]
    pub tls_dir: String,
    // admin user & pass
    pub admin_user: Option<String>,
    pub admin_pass: Option<String>,
    pub jwt_secret: Option<String>,
    /// Admin UI address for passkey login, e.g. "https://stat.example.com".
    pub passkey_origin: Option<String>,

    #[serde(default = "Default::default")]
    pub tgbot: notifier::tgbot::Config,
    #[serde(default = "Default::default")]
    pub wechat: notifier::wechat::Config,
    #[serde(default = "Default::default")]
    pub email: notifier::email::Config,
    #[serde(default = "Default::default")]
    pub log: notifier::log::Config,
    #[serde(default = "Default::default")]
    pub webhook: notifier::webhook::Config,

    #[serde(default = "Default::default")]
    pub hosts: Vec<Host>,
    #[serde(default = "Default::default")]
    pub hosts_group: Vec<HostGroup>,
    #[serde(default = "Default::default")]
    pub group_gc: u64,

    // deploy
    #[serde(default = "Default::default")]
    pub server_url: String,
    #[serde(default = "default_workspace")]
    pub workspace: String,

    #[serde(skip_deserializing)]
    pub hosts_map: HashMap<String, Host>,

    #[serde(skip_deserializing)]
    pub hosts_group_map: HashMap<String, HostGroup>,

    /// `admin_pass` was empty and got a random value.
    #[serde(skip)]
    pub admin_pass_generated: bool,
}

/// Whose credentials a report was sent with.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Reporter {
    /// A `[[hosts]]` entry, by name.
    Host(String),
    /// A `[[hosts_group]]` entry, by gid (`ssr-auth: group`).
    Group(String),
}

impl Config {
    /// Checks agent credentials; `group` selects `[[hosts_group]]` over `[[hosts]]`.
    pub fn reporter_auth(&self, user: &str, pass: &str, group: bool) -> Option<Reporter> {
        let ok = if group {
            self.hosts_group_map.get(user).is_some_and(|o| o.password == pass)
        } else {
            self.hosts_map.get(user).is_some_and(|o| o.password == pass)
        };
        ok.then(|| {
            if group {
                Reporter::Group(user.to_owned())
            } else {
                Reporter::Host(user.to_owned())
            }
        })
    }

    /// Whether `who` may report stats for host `name` in group `gid`:
    /// a host only for itself; a group only for its own members, and
    /// never under the name of a configured `[[hosts]]` entry.
    pub fn may_report(&self, who: &Reporter, name: &str, gid: &str) -> bool {
        match who {
            Reporter::Host(user) => name == user && gid.is_empty(),
            Reporter::Group(g) => gid == g && !name.is_empty() && !self.hosts_map.contains_key(name),
        }
    }

    pub fn admin_auth(&self, user: &str, pass: &str) -> bool {
        if let (Some(u), Some(p)) = (self.admin_user.as_ref(), self.admin_pass.as_ref()) {
            return user.eq(u.as_str()) && pass.eq(p.as_str());
        }
        false
    }
}

pub fn from_str(content: &str) -> Result<Config> {
    let mut o = toml::from_str::<Config>(content)?;
    o.hosts_map = HashMap::new();

    // A repeated name used to let the later entry silently replace the earlier one.
    for (idx, host) in o.hosts.iter().enumerate() {
        if o.hosts[..idx].iter().any(|h| h.name == host.name) {
            anyhow::bail!("duplicate host name `{}` in [[hosts]]", host.name);
        }
    }
    for (idx, group) in o.hosts_group.iter().enumerate() {
        if o.hosts_group[..idx].iter().any(|g| g.gid == group.gid) {
            anyhow::bail!("duplicate gid `{}` in [[hosts_group]]", group.gid);
        }
    }

    for (idx, host) in o.hosts.iter_mut().enumerate() {
        host.pos = idx;
        if host.alias.is_empty() {
            host.alias = host.name.clone();
        }
        if host.monthstart < 1 || host.monthstart > 31 {
            host.monthstart = 1;
        }
        // Earlier entries sort first; saturating so a long list can't wrap.
        host.weight = 10000_u64.saturating_sub(idx as u64);
        o.hosts_map.insert(host.name.clone(), host.clone());
    }

    for (idx, group) in o.hosts_group.iter_mut().enumerate() {
        group.pos = idx;
        group.weight = 10000_u64.saturating_sub((1 + idx as u64).saturating_mul(100));
        o.hosts_group_map.insert(group.gid.clone(), group.clone());
    }

    if o.offline_threshold < 30 {
        o.offline_threshold = 30;
    }
    if o.notify_interval < 30 {
        o.notify_interval = 30;
    }
    if o.group_gc < 30 {
        o.group_gc = 30;
    }

    if o.admin_user.as_deref().unwrap_or_default().is_empty() {
        o.admin_user = Some("admin".to_string());
    }
    if o.admin_pass.as_deref().unwrap_or_default().is_empty() {
        o.admin_pass = Some(Uuid::new_v4().to_string());
        o.admin_pass_generated = true;
    }
    if o.jwt_secret.as_deref().unwrap_or_default().is_empty() {
        o.jwt_secret = Some(Uuid::new_v4().to_string());
    }

    Ok(o)
}

pub fn from_env() -> Result<Config> {
    let content = env::var("SRV_CONF").context("can't read config from env `SRV_CONF`")?;
    from_str(&content).context("can't parse config from env `SRV_CONF`")
}

// A missing file and a syntax error used to both end in "can't parse
// config" (or a panic for `-t`); say which one it is (#343).
fn read_file(cfg: &str) -> Result<String> {
    fs::read_to_string(cfg).with_context(|| format!("can't read config file `{cfg}`"))
}

pub fn from_file(cfg: &str) -> Result<Config> {
    from_str(&read_file(cfg)?).with_context(|| format!("can't parse config file `{cfg}`"))
}

/// For `-t`: parses the file like a real start and checks what would make
/// the start fail later (addresses, TLS files). Writes nothing.
pub fn test_from_file(cfg: &str) -> Result<Config> {
    let o = from_file(cfg)?;
    o.grpc_addr
        .parse::<std::net::SocketAddr>()
        .with_context(|| format!("invalid grpc_addr `{}`", o.grpc_addr))?;
    if o.grpc_tls > 0 {
        let mut files = vec!["server.pem", "server.key"];
        if o.grpc_tls > 1 {
            files.push("ca.pem");
        }
        for f in files {
            let path = std::path::Path::new(&o.tls_dir).join(f);
            fs::File::open(&path).with_context(|| format!("can't read {}", path.display()))?;
        }
    }
    Ok(o)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn cfg() -> Config {
        from_str(
            r#"
            admin_user = "admin"
            admin_pass = "x"
            jwt_secret = "x"
            [[hosts]]
            name = "h1"
            password = "p1"
            [[hosts]]
            name = "h2"
            password = "p2"
            [[hosts_group]]
            gid = "g1"
            password = "pg1"
            [[hosts_group]]
            gid = "g2"
            password = "pg2"
            "#,
        )
        .unwrap()
    }

    #[test]
    fn reporter_auth_checks_the_right_table() {
        let c = cfg();
        assert_eq!(c.reporter_auth("h1", "p1", false), Some(Reporter::Host("h1".into())));
        assert_eq!(c.reporter_auth("h1", "p2", false), None);
        assert_eq!(c.reporter_auth("g1", "pg1", true), Some(Reporter::Group("g1".into())));
        // A group password is not a host password, and vice versa.
        assert_eq!(c.reporter_auth("g1", "pg1", false), None);
        assert_eq!(c.reporter_auth("h1", "p1", true), None);
        assert_eq!(c.reporter_auth("nobody", "", false), None);
    }

    // GHSA-p9fq-8m7j-m589: credentials were not bound to the reported host.
    #[test]
    fn host_may_only_report_itself() {
        let c = cfg();
        let h1 = Reporter::Host("h1".into());
        assert!(c.may_report(&h1, "h1", ""));
        assert!(!c.may_report(&h1, "h2", ""), "spoof another host");
        assert!(!c.may_report(&h1, "h1", "g1"), "join a group without its password");
        assert!(!c.may_report(&h1, "evil", "g1"), "create a group member");
    }

    #[test]
    fn group_may_only_report_its_members() {
        let c = cfg();
        let g1 = Reporter::Group("g1".into());
        assert!(c.may_report(&g1, "any-node", "g1"));
        assert!(!c.may_report(&g1, "h2", "g1"), "take over a configured host");
        assert!(!c.may_report(&g1, "any-node", "g2"), "report into another group");
        assert!(!c.may_report(&g1, "any-node", ""), "report as a plain host");
        assert!(!c.may_report(&g1, "", "g1"), "empty name");
    }
}
