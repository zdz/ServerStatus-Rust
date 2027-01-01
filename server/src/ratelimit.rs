//! Per-client budgets for the admin endpoints that need no session:
//! password login and passkey login/start.
use axum::{
    extract::{ConnectInfo, FromRequestParts},
    http::{request::Parts, HeaderMap},
};
use once_cell::sync::Lazy;
use std::collections::HashMap;
use std::convert::Infallible;
use std::net::{IpAddr, Ipv6Addr, SocketAddr};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

/// Failed password logins per client per window.
pub static PASSWORD_FAILURES: Lazy<Limiter> = Lazy::new(|| Limiter::new(10, 300));
/// Passkey login challenges per client per window.
pub static PASSKEY_STARTS: Lazy<Limiter> = Lazy::new(|| Limiter::new(30, 300));

/// Clients tracked at once; past this, all new clients share one budget.
const MAX_CLIENTS: usize = 4096;

pub struct Limiter {
    max: u32,
    window: u64,
    hits: Mutex<HashMap<IpAddr, (u64, u32)>>,
}

impl Limiter {
    pub fn new(max: u32, window: u64) -> Self {
        Self {
            max,
            window,
            hits: Mutex::new(HashMap::new()),
        }
    }

    /// True while the client still has budget left in its window.
    pub fn allowed(&self, ip: IpAddr) -> bool {
        self.allowed_at(ip, now())
    }

    /// Counts one hit against the client.
    pub fn hit(&self, ip: IpAddr) {
        self.hit_at(ip, now());
    }

    fn allowed_at(&self, ip: IpAddr, t: u64) -> bool {
        let hits = self.hits.lock().unwrap();
        let key = self.key(&hits, ip);
        hits.get(&key)
            .is_none_or(|(start, n)| t >= start + self.window || *n < self.max)
    }

    fn hit_at(&self, ip: IpAddr, t: u64) {
        let mut hits = self.hits.lock().unwrap();
        if hits.len() >= MAX_CLIENTS {
            hits.retain(|_, (start, _)| t < *start + self.window);
        }
        let key = self.key(&hits, ip);
        let entry = hits.entry(key).or_insert((t, 0));
        if t >= entry.0 + self.window {
            *entry = (t, 0);
        }
        entry.1 = entry.1.saturating_add(1);
    }

    fn key(&self, hits: &HashMap<IpAddr, (u64, u32)>, ip: IpAddr) -> IpAddr {
        let ip = bucket(ip);
        if hits.len() >= MAX_CLIENTS && !hits.contains_key(&ip) {
            IpAddr::from([0, 0, 0, 0])
        } else {
            ip
        }
    }
}

/// One IPv6 client usually holds a whole /64.
fn bucket(ip: IpAddr) -> IpAddr {
    match ip {
        IpAddr::V6(v6) if v6.to_ipv4_mapped().is_none() => {
            let s = v6.segments();
            IpAddr::V6(Ipv6Addr::new(s[0], s[1], s[2], s[3], 0, 0, 0, 0))
        }
        IpAddr::V6(v6) => IpAddr::V4(v6.to_ipv4_mapped().unwrap()),
        v4 => v4,
    }
}

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs())
}

/// The client's address. Behind a proxy on the same host (Cloudflare Tunnel,
/// nginx) the peer is loopback, so the proxy's header names the client; a
/// peer that is not loopback is the client itself and its headers are ignored.
pub struct ClientIp(pub IpAddr);

impl<S: Send + Sync> FromRequestParts<S> for ClientIp {
    type Rejection = Infallible;

    async fn from_request_parts(parts: &mut Parts, _state: &S) -> Result<Self, Self::Rejection> {
        let peer = parts
            .extensions
            .get::<ConnectInfo<SocketAddr>>()
            .map_or(IpAddr::from([0, 0, 0, 0]), |c| c.0.ip());
        Ok(Self(client_ip(peer, &parts.headers)))
    }
}

fn client_ip(peer: IpAddr, headers: &HeaderMap) -> IpAddr {
    if !peer.is_loopback() {
        return peer;
    }
    let header = |name: &str| headers.get(name).and_then(|v| v.to_str().ok());
    header("cf-connecting-ip")
        .or_else(|| header("x-real-ip"))
        // the proxy appends the address it saw as the last entry
        .or_else(|| header("x-forwarded-for").and_then(|v| v.rsplit(',').next()))
        .and_then(|v| v.trim().parse().ok())
        .unwrap_or(peer)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn budget_per_client_and_window() {
        let l = Limiter::new(2, 60);
        let a: IpAddr = "192.0.2.1".parse().unwrap();
        let b: IpAddr = "192.0.2.2".parse().unwrap();
        l.hit_at(a, 100);
        assert!(l.allowed_at(a, 100));
        l.hit_at(a, 110);
        assert!(!l.allowed_at(a, 120), "budget used up");
        assert!(l.allowed_at(b, 120), "other clients keep theirs");
        assert!(l.allowed_at(a, 160), "new window");
        l.hit_at(a, 160);
        assert!(l.allowed_at(a, 161));
    }

    #[test]
    fn ipv6_counts_per_64() {
        let l = Limiter::new(1, 60);
        l.hit_at("2001:db8:1:2::1".parse().unwrap(), 0);
        assert!(!l.allowed_at("2001:db8:1:2::ffff".parse().unwrap(), 1));
        assert!(l.allowed_at("2001:db8:1:3::1".parse().unwrap(), 1));
    }

    #[test]
    fn proxy_headers_only_from_loopback() {
        let mut h = HeaderMap::new();
        h.insert("x-forwarded-for", "198.51.100.9, 203.0.113.7".parse().unwrap());
        let lo: IpAddr = "127.0.0.1".parse().unwrap();
        let remote: IpAddr = "192.0.2.5".parse().unwrap();
        assert_eq!(client_ip(lo, &h), "203.0.113.7".parse::<IpAddr>().unwrap());
        assert_eq!(client_ip(remote, &h), remote);
        h.insert("cf-connecting-ip", "198.51.100.1".parse().unwrap());
        assert_eq!(client_ip(lo, &h), "198.51.100.1".parse::<IpAddr>().unwrap());
    }
}
