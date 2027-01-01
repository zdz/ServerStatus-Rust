use axum::extract::{Path, Query};
use axum::{
    body::Bytes,
    http::{header, header::HeaderMap, StatusCode, Uri},
    response::{IntoResponse, Response},
    Json,
};
use minijinja::context;
use prost::Message;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::fmt::Write as _;

use stat_common::server_status::StatRequest;

use crate::auth;
use crate::jinja;
use crate::jwt;
use crate::G_CONFIG;
use crate::G_STATS_MGR;

const KIND: &str = "http";

pub async fn get_stats_json() -> impl IntoResponse {
    (
        [(header::CONTENT_TYPE, "application/json")],
        G_STATS_MGR.get().unwrap().get_stats_json(),
    )
}

#[allow(unused)]
pub fn get_site_config_json() -> impl IntoResponse {
    // TODO
    ([(header::CONTENT_TYPE, "application/json")], "{}")
}

pub async fn admin_api(_claims: jwt::Claims, Path(path): Path<String>) -> Json<Value> {
    match path.as_str() {
        "stats.json" => {
            let resp = G_STATS_MGR.get().unwrap().get_all_info().unwrap();
            return Json(resp);
        }
        _ => {
            //
        }
    }

    Json(json!({ "code": 0, "message": "ok" }))
}

#[allow(clippy::unnecessary_wraps)]
pub fn init_jinja_tpl() -> Result<(), anyhow::Error> {
    jinja::add_template(
        KIND,
        "client-init.sh",
        include_str!("../jinja/client-init.jinja.sh").to_string(),
    );
    Ok(())
}

#[allow(clippy::too_many_lines)]
/// Characters allowed in values written into the client init shell script:
/// letters, digits, any non-ASCII character (e.g. Chinese aliases) and a few
/// punctuation marks that the shell does not interpret inside a word.
fn is_shell_safe(s: &str) -> bool {
    s.chars().all(|c| {
        c.is_ascii_alphanumeric()
            || (!c.is_ascii() && !c.is_control() && !c.is_whitespace())
            || "-_.:/@%+=,!#^~".contains(c)
    })
}

pub async fn init_client(uri: Uri, req_header: HeaderMap, Query(params): Query<HashMap<String, String>>) -> Response {
    // dbg!(&params);

    // query args
    let invalid = String::new();
    let pass = params.get("pass").unwrap_or(&invalid);
    let uid = params.get("uid").unwrap_or(&invalid);
    let gid = params.get("gid").unwrap_or(&invalid);
    let alias = params.get("alias").unwrap_or(&invalid);

    if pass.is_empty() || (uid.is_empty() && gid.is_empty()) || (uid.is_empty() && alias.is_empty()) {
        return (StatusCode::UNAUTHORIZED, StatusCode::UNAUTHORIZED.to_string()).into_response();
    }

    // Every value below ends up unquoted in a shell script (and in a systemd
    // ExecStart line), so only accept characters with no meaning to the shell.
    // The probe addresses also take brackets for IPv6 ("[2400:3200::1]:80");
    // they are only used inside double quotes.
    let probe_safe = |v: &str| is_shell_safe(&v.replace(['[', ']'], ""));
    if let Some((k, _)) = params.iter().find(|(k, v)| {
        if matches!(k.as_str(), "cm" | "ct" | "cu") {
            !probe_safe(v)
        } else {
            !is_shell_safe(v)
        }
    }) {
        return (
            StatusCode::BAD_REQUEST,
            format!("invalid characters in parameter `{k}`"),
        )
            .into_response();
    }

    // auth
    let (user, group) = if gid.is_empty() { (uid, false) } else { (gid, true) };
    if G_CONFIG
        .get()
        .and_then(|cfg| cfg.reporter_auth(user, pass, group))
        .is_none()
    {
        return (StatusCode::UNAUTHORIZED, StatusCode::UNAUTHORIZED.to_string()).into_response();
    }

    let mut domain = "localhost".to_string();
    let mut scheme = "http".to_string();
    let mut server_url = String::new();
    let mut workspace = String::new();

    // load deploy config
    if let Some(cfg) = G_CONFIG.get() {
        server_url.clone_from(&cfg.server_url);
        workspace.clone_from(&cfg.workspace);
    }
    // build server url
    if server_url.is_empty() {
        if let Some(v) = uri.scheme() {
            scheme = v.to_string();
            debug!("Http Scheme => {scheme}");
        }
        req_header.get("x-forwarded-proto").map(|v| {
            v.to_str().map(|s| {
                debug!("x-forwarded-proto => {s}");
                scheme = s.to_string();
            })
        });

        req_header.get("Host").map(|v| {
            v.to_str().map(|host| {
                debug!("Http Host => {host}");
                domain = host.to_string();
            })
        });
        req_header.get("x-forwarded-host").map(|v| {
            v.to_str().map(|host| {
                debug!("x-forwarded-host => {host}");
                domain = host.to_string();
            })
        });
        server_url = format!("{scheme}://{domain}/report");
    }
    if !is_shell_safe(&server_url) || !is_shell_safe(&workspace) {
        return (StatusCode::BAD_REQUEST, "invalid server url or workspace").into_response();
    }

    let debug = params.get("debug").is_some_and(|p| p.eq("1"));
    let vnstat = params.get("vnstat").is_some_and(|p| p.eq("1"));
    let disable_ping = params.get("ping").is_some_and(|p| p.eq("0"));
    let disable_tupd = params.get("tupd").is_some_and(|p| p.eq("0"));
    let disable_extra = params.get("extra").is_some_and(|p| p.eq("0"));
    let cn = params.get("cn").is_some_and(|p| p.eq("1"));
    let weight = params
        .get("weight")
        .map_or(0_u64, |p| p.parse::<u64>().unwrap_or(0_u64));
    let vnstat_mr = params
        .get("vnstat-mr")
        .map_or(1_u32, |p| p.parse::<u32>().unwrap_or(1_u32));
    let interval = params
        .get("interval")
        .map_or(1_u32, |p| p.parse::<u32>().unwrap_or(1_u32));

    let notify = params.get("notify").is_none_or(|p| !p.eq("0"));
    let host_type = params.get("type").unwrap_or(&invalid);
    let location = params.get("loc").unwrap_or(&invalid);

    // cm, ct, cu
    let cm = params.get("cm").unwrap_or(&invalid);
    let ct = params.get("ct").unwrap_or(&invalid);
    let cu = params.get("cu").unwrap_or(&invalid);

    let iface = params.get("iface").unwrap_or(&invalid);
    let exclude_iface = params.get("exclude-iface").unwrap_or(&invalid);

    // build client opts
    // The password is not part of the options: the script writes it to an
    // EnvironmentFile (root, 0600), so it stays out of ExecStart and `ps`.
    let mut client_opts = format!(r#"-a "{server_url}""#);
    if debug {
        client_opts.push_str(" -d");
    }
    if vnstat {
        client_opts.push_str(" -n");
    }
    if 1 < vnstat_mr && vnstat_mr <= 28 {
        let _ = write!(client_opts, r" --vnstat-mr {vnstat_mr}");
    }
    if disable_ping {
        client_opts.push_str(" --disable-ping");
    }
    if disable_tupd {
        client_opts.push_str(" --disable-tupd");
    }
    if disable_extra {
        client_opts.push_str(" --disable-extra");
    }
    if weight > 0 {
        let _ = write!(client_opts, r" -w {weight}");
    }
    if !gid.is_empty() {
        let _ = write!(client_opts, r#" -g "{gid}""#);
        let _ = write!(client_opts, r#" --alias "{alias}""#);
    }
    if !uid.is_empty() {
        let _ = write!(client_opts, r#" -u "{uid}""#);
    }
    if !notify {
        client_opts.push_str(" --disable-notify");
    }
    if !host_type.is_empty() {
        let _ = write!(client_opts, r#" -t "{host_type}""#);
    }
    if !location.is_empty() {
        let _ = write!(client_opts, r#" --location "{location}""#);
    }
    if !cm.is_empty() && cm.contains(':') {
        let _ = write!(client_opts, r#" --cm "{cm}""#);
    }
    if !ct.is_empty() && ct.contains(':') {
        let _ = write!(client_opts, r#" --ct "{ct}""#);
    }
    if !cu.is_empty() && cu.contains(':') {
        let _ = write!(client_opts, r#" --cu "{cu}""#);
    }

    if !iface.is_empty() {
        let _ = write!(client_opts, r#" --iface "{iface}""#);
    }
    if !exclude_iface.is_empty() {
        let _ = write!(client_opts, r#" --exclude-iface "{exclude_iface}""#);
    }

    if interval > 0 {
        let _ = write!(client_opts, r" --interval {interval}");
    }

    let ip_source = params.get("ip-source").unwrap_or(&invalid);
    if !ip_source.is_empty() {
        let _ = write!(client_opts, r#" --ip-source "{ip_source}""#);
    }

    // systemd expands `%` specifiers in ExecStart; `%%` is a literal %.
    let unit_opts = client_opts.replace('%', "%%");
    jinja::render_template(
        KIND,
        "client-init.sh",
        context!(
            pass => pass, uid => uid, gid => gid, alias => alias,
            vnstat => vnstat, weight => weight, cn => cn,
            domain => domain, scheme => scheme,
            server_url => server_url, workspace => workspace,
            client_opts => client_opts,
            unit_opts => unit_opts,
            pkg_version => env!("CARGO_PKG_VERSION"),
        ),
        false,
    )
    .map(|contents| {
        (
            [
                (header::CONTENT_TYPE, "text/x-sh"),
                (
                    header::CONTENT_DISPOSITION,
                    r#"attachment; filename="ssr-client-init.sh""#,
                ),
            ],
            contents,
        )
            .into_response()
    })
    .unwrap_or(
        //
        (
            StatusCode::INTERNAL_SERVER_ERROR,
            StatusCode::INTERNAL_SERVER_ERROR.to_string(),
        )
            .into_response(),
    )
}

// report
pub async fn report(auth::HostAuth(reporter): auth::HostAuth, req_header: HeaderMap, body: Bytes) -> impl IntoResponse {
    let mut json_data: Option<serde_json::Value> = None;

    let content_type_header = req_header.get(header::CONTENT_TYPE);
    let content_type = content_type_header.and_then(|value| value.to_str().ok());
    if let Some(content_type) = content_type {
        if content_type.starts_with("application/octet-stream") {
            if let Ok(stat) = StatRequest::decode(body) {
                match serde_json::to_value(stat) {
                    Ok(v) => {
                        json_data = Some(v);
                    }
                    Err(err) => {
                        error!("Invalid pb data! {err:?}");
                    }
                }
            }
        } else if content_type.starts_with("application/json") {
            match serde_json::from_slice(&body) {
                Ok(v) => {
                    json_data = Some(v);
                }
                Err(err) => {
                    error!("Invalid json data! {err:?}");
                }
            }
        } else {
            return StatusCode::UNSUPPORTED_MEDIA_TYPE;
        }
    }

    let Some(data) = json_data else {
        error!("{}", "Invalid json data!");
        return StatusCode::BAD_REQUEST;
    };

    // The credentials must belong to the host (or group) being reported.
    let name = data["name"].as_str().unwrap_or_default();
    let gid = data["gid"].as_str().unwrap_or_default();
    if !G_CONFIG.get().is_some_and(|cfg| cfg.may_report(&reporter, name, gid)) {
        warn!("reject report for `{name}` (gid `{gid}`) from {reporter:?}");
        return StatusCode::FORBIDDEN;
    }

    let Some(mgr) = G_STATS_MGR.get() else {
        return StatusCode::SERVICE_UNAVAILABLE;
    };
    match mgr.report(data) {
        Ok(()) => StatusCode::OK,
        Err(crate::stats::ReportError::Invalid(_)) => StatusCode::BAD_REQUEST,
        Err(crate::stats::ReportError::Busy) => StatusCode::SERVICE_UNAVAILABLE,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shell_safe_values() {
        for ok in [
            "h1",
            "group-a",
            "node_01.example.com",
            "上海-电信",
            "127.0.0.1:9394",
            "p@ss!word#1",
            "a,b",
        ] {
            assert!(is_shell_safe(ok), "{ok}");
        }
        for bad in [
            "a b", "x;id", "$(id)", "`id`", "a'b", "a\"b", "a\\b", "a\nb", "a|b", "a&b", "a>b", "*", "a$b",
        ] {
            assert!(!is_shell_safe(bad), "{bad:?}");
        }
    }
}
