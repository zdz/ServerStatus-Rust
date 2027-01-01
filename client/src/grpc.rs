// #![allow(unused)]
use std::str::FromStr;
use std::thread;
use std::time::Duration;

use tonic::{metadata::MetadataValue, Request};
use tower::timeout::Timeout;
use url::Url;

use crate::{connect_retry_delay, sample_all, Args, MAX_CONNECT_RETRIES};
use stat_common::server_status::server_status_client::ServerStatusClient;
use stat_common::server_status::StatRequest;
use tonic::transport::{Certificate, Channel, ClientTlsConfig, Endpoint, Identity};

/// Connects to the server, retrying with the same backoff as the HTTP client
/// when the name can't be resolved or the server isn't reachable yet.
async fn connect_with_retry(endpoint: &Endpoint) -> anyhow::Result<Channel> {
    let mut retries = 0;
    loop {
        match endpoint.connect().await {
            Ok(channel) => return Ok(channel),
            Err(err) => {
                // tonic's Display is just "transport error"; show the cause
                // chain (e.g. "invalid peer certificate: UnknownIssuer").
                let err = anyhow::Error::from(err);
                if retries >= MAX_CONNECT_RETRIES {
                    return Err(err);
                }
                retries += 1;
                let delay = connect_retry_delay(retries);
                eprintln!("gRPC connect failed ({err:#}), retrying in {delay:?}...");
                tokio::time::sleep(delay).await;
            }
        }
    }
}

pub async fn report(args: &Args, stat_base: &mut StatRequest) -> anyhow::Result<()> {
    let auth_user: String;
    let ssr_auth: &[u8];
    if args.gid.is_empty() {
        auth_user = args.user.clone();
        ssr_auth = b"single";
    } else {
        auth_user = args.gid.clone();
        ssr_auth = b"group";
    }
    let token = MetadataValue::try_from(format!("{}@_@{}", auth_user, args.pass))?;

    let addr = args.addr.replace("grpcs://", "https://");

    // Reaching the server proves connectivity in its address family even
    // where the google probes are blocked (campus networks, China). The HTTP
    // path already does this; without it the panel hid all data (#356).
    if let Some(a) = Url::parse(&addr)
        .ok()
        .and_then(|u| u.socket_addrs(|| None).ok())
        .and_then(|v| v.into_iter().next())
    {
        if a.is_ipv4() {
            stat_base.online4 = true;
        } else {
            stat_base.online6 = true;
        }
    }

    let endpoint: Endpoint = if args.mtls {
        // === mTLS 模式 ===
        let u = Url::parse(&addr)?;
        let domain_name = u
            .host_str()
            .ok_or_else(|| anyhow::anyhow!("invalid URL: missing host"))?;

        let tls_dir = std::path::PathBuf::from_str(&args.tls_dir)?;
        let ca_pem = std::fs::read(tls_dir.join("ca.pem"))?;
        let client_cert_pem = std::fs::read(tls_dir.join("client.pem"))?;
        let client_key_pem = std::fs::read(tls_dir.join("client.key"))?;
        let client_identity = Identity::from_pem(client_cert_pem, client_key_pem);
        let ca = Certificate::from_pem(ca_pem);

        let tls_config = ClientTlsConfig::new()
            .domain_name(domain_name)
            .ca_certificate(ca)
            .identity(client_identity);

        Channel::from_shared(addr)?.tls_config(tls_config)?
    } else if addr.starts_with("https://") {
        // TLS against a public CA (e.g. behind Cloudflare). tonic >= 0.12 ships
        // no trust anchors by default: use the bundled Mozilla roots, as 1.8.1
        // did, so it also works where the system has no CA bundle (OpenWrt).
        let tls_config = ClientTlsConfig::new().with_webpki_roots();
        Channel::from_shared(addr)?.tls_config(tls_config)?
    } else {
        Channel::from_shared(addr)?
    };
    let channel = connect_with_retry(&endpoint).await?;

    let timeout_channel = Timeout::new(channel, Duration::from_millis(3000));
    let grpc_client = ServerStatusClient::with_interceptor(timeout_channel, move |mut req: Request<()>| {
        req.metadata_mut().insert("authorization", token.clone());
        req.metadata_mut()
            .insert("ssr-auth", MetadataValue::try_from(ssr_auth).unwrap());
        Ok(req)
    });

    loop {
        let stat_rt = sample_all(args, stat_base);
        let mut client = grpc_client.clone();

        tokio::spawn(async move {
            let request = tonic::Request::new(stat_rt);
            match client.report(request).await {
                Ok(resp) => {
                    info!("grpc report resp => {resp:?}");
                }
                Err(status) => {
                    error!("grpc report status => {status:?}");
                }
            }
        });

        thread::sleep(Duration::from_secs(args.report_interval));
    }
}
