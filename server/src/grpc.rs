// #![allow(unused)]
use anyhow::Result;
use std::str::FromStr;
use tonic::{
    transport::{Certificate, Identity, Server, ServerTlsConfig},
    Request, Response, Status,
};

use stat_common::server_status;
use stat_common::server_status::server_status_server::{ServerStatus, ServerStatusServer};
use stat_common::server_status::StatRequest;

use crate::config::{Config, Reporter};
use crate::G_CONFIG;
use crate::G_STATS_MGR;

#[derive(Default)]
pub struct ServerStatusSrv {}

#[tonic::async_trait]
impl ServerStatus for ServerStatusSrv {
    async fn report(&self, request: Request<StatRequest>) -> Result<Response<server_status::Response>, Status> {
        // Set by check_auth; the credentials must belong to the host (or group) being reported.
        let reporter = request
            .extensions()
            .get::<Reporter>()
            .ok_or_else(|| Status::unauthenticated("invalid user/group && pass"))?;
        let stat = request.get_ref();
        if !G_CONFIG
            .get()
            .is_some_and(|cfg| cfg.may_report(reporter, &stat.name, &stat.gid))
        {
            warn!(
                "reject report for `{}` (gid `{}`) from {reporter:?}",
                stat.name, stat.gid
            );
            return Err(Status::permission_denied("credentials do not match the reported host"));
        }

        if let Some(mgr) = G_STATS_MGR.get() {
            match serde_json::to_value(request.get_ref()) {
                Ok(v) => {
                    let _ = mgr.report(v);
                }
                Err(err) => {
                    error!("serde_json::to_value err => {err:?}");
                }
            }
        }

        Ok(Response::new(server_status::Response {
            code: 0,
            message: "ok".to_string(),
        }))
    }
}

fn check_auth(mut req: Request<()>) -> Result<Request<()>, Status> {
    let group = req.metadata().get("ssr-auth").and_then(|v| v.to_str().ok()) == Some("group");
    let reporter = req
        .metadata()
        .get("authorization")
        .and_then(|token| token.to_str().ok())
        .and_then(|token| token.split_once("@_@"))
        .and_then(|(user, pass)| G_CONFIG.get()?.reporter_auth(user, pass, group))
        .ok_or_else(|| Status::unauthenticated("invalid user/group && pass"))?;
    // Handed to `report`, which checks it against the payload.
    req.extensions_mut().insert(reporter);
    Ok(req)
}

pub async fn serv_grpc(cfg: &Config) -> anyhow::Result<()> {
    let sock_addr = cfg.grpc_addr.parse().unwrap();
    let sss = ServerStatusSrv::default();
    let svc = ServerStatusServer::with_interceptor(sss, check_auth);

    if cfg.grpc_tls > 0 {
        let mut proto = " + TLS";
        let tls_dir = std::path::PathBuf::from_str(&cfg.tls_dir)?;
        let cert = std::fs::read_to_string(tls_dir.join("server.pem"))?;
        let key = std::fs::read_to_string(tls_dir.join("server.key"))?;
        let identity = Identity::from_pem(cert, key);

        let mut tls = ServerTlsConfig::new().identity(identity);
        if cfg.grpc_tls > 1 {
            let ca = Certificate::from_pem(std::fs::read_to_string(tls_dir.join("ca.pem"))?);
            tls = tls.client_ca_root(ca);
            proto = " + mTLS";
        }

        eprintln!("🚀 listening on grpc://{sock_addr}{proto}");
        Server::builder()
            .tls_config(tls)?
            .add_service(svc)
            .serve(sock_addr)
            .await
            .map_err(anyhow::Error::new)
    } else {
        eprintln!("🚀 listening on grpc://{sock_addr}");
        Server::builder()
            .accept_http1(true)
            .add_service(svc)
            .serve(sock_addr)
            .await
            .map_err(anyhow::Error::new)
    }
}
