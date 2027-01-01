#![deny(warnings)]
// #![allow(unused)]
#[macro_use]
extern crate log;
extern crate pretty_env_logger;

use clap::Parser;
use once_cell::sync::OnceCell;
use std::process;
use std::sync::Arc;
use std::sync::Mutex;
use std::time::Duration;
use tokio::net::TcpListener;
use tokio::runtime::Handle;
use tokio::signal;

use axum::{
    http::{Method, Uri},
    response::IntoResponse,
    routing::{delete, get, post},
    Router,
};
use tower_http::cors::{Any, CorsLayer};

mod assets;
mod auth;
mod config;
mod crypto;
mod fsutil;
mod grpc;
mod http;
mod jinja;
mod jwt;
mod notifier;
mod passkey;
mod payload;
mod ratelimit;
mod stats;

static G_CONFIG: OnceCell<crate::config::Config> = OnceCell::new();
static G_STATS_MGR: OnceCell<crate::stats::StatsMgr> = OnceCell::new();

#[derive(Parser, Debug)]
#[command(author, version = env!("APP_VERSION"), about, long_about = None)]
struct Args {
    #[arg(short, long, default_value = "config.toml")]
    config: String,
    #[arg(short = 't', long, help = "config test, default:false")]
    config_test: bool,
    #[arg(long = "notify-test", help = "notify test, default:false")]
    notify_test: bool,
    #[arg(long = "cloud", help = "cloud mode, load cfg from env var: SRV_CONF")]
    cloud: bool,
}

fn create_app_router() -> Router {
    let cors_layer = CorsLayer::new()
        .allow_methods([Method::GET, Method::POST])
        .allow_origin(Any);

    Router::new()
        .route("/report", post(http::report))
        .route("/json/stats.json", get(http::get_stats_json)) // 兼容就旧主题
        // .route("/config.pub.json", get(http::get_site_config_json)) // TODO
        .route("/api/admin/authorize", post(jwt::authorize))
        .route("/api/admin/passkey/status", get(passkey::status))
        .route("/api/admin/passkey/login/start", post(passkey::login_start))
        .route("/api/admin/passkey/login/finish", post(passkey::login_finish))
        .route("/api/admin/passkeys", get(passkey::list))
        .route("/api/admin/passkeys/register/start", post(passkey::register_start))
        .route("/api/admin/passkeys/register/finish", post(passkey::register_finish))
        .route("/api/admin/passkeys/{id}", delete(passkey::delete))
        .route("/api/admin/{path}", get(http::admin_api)) // stats.json
        // The UI uses history-mode routes: /admin is served by index.html too.
        .route("/admin", get(assets::index_handler))
        .route("/admin/", get(assets::index_handler))
        .route("/admin/{*rest}", get(assets::index_handler))
        .route("/i", get(http::init_client))
        .route("/", get(assets::index_handler))
        .fallback(fallback)
        .layer(cors_layer)
}

async fn fallback(uri: Uri) -> impl IntoResponse {
    assets::static_handler(&uri)
}

/// Waits for Ctrl-C or SIGTERM to initiate graceful shutdown.
#[allow(clippy::missing_panics_doc)]
pub async fn shutdown_signal() {
    let ctrl_c = async {
        signal::ctrl_c().await.expect("failed to install Ctrl+C handler");
    };

    #[cfg(unix)]
    let terminate = async {
        signal::unix::signal(signal::unix::SignalKind::terminate())
            .expect("failed to install signal handler")
            .recv()
            .await;
    };

    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();

    tokio::select! {
        () = ctrl_c => {},
        () = terminate => {},
    }

    println!("signal received, starting graceful shutdown");
}

#[tokio::main]
async fn main() -> Result<(), anyhow::Error> {
    pretty_env_logger::init();
    crypto::install_providers();
    let args = Args::parse();

    eprintln!("✨ {} {}", env!("CARGO_BIN_NAME"), env!("APP_VERSION"));

    // config test
    if args.config_test {
        let checked = config::test_from_file(&args.config).and_then(|cfg| {
            match cfg.passkey_origin.as_deref().filter(|s| !s.is_empty()) {
                Some(origin) => passkey::build_webauthn(origin).map(|_| ()),
                None => Ok(()),
            }
        });
        if let Err(e) = checked {
            eprintln!("❌ {e:#}");
            process::exit(1);
        }
        eprintln!("✨ the conf file {} syntax is ok", args.config);
        eprintln!("✨ the conf file {} test is successful", args.config);
        process::exit(0);
    }

    // config load
    match if args.cloud {
        // export SRV_CONF=$(cat config.toml)
        // echo "$SRV_CONF"
        eprintln!("✨ run in cloud mode, load config from env");
        config::from_env()
    } else {
        eprintln!("✨ run in normal mode, load conf from local file `{}", args.config);
        config::from_file(&args.config)
    } {
        Ok(cfg) => {
            eprintln!("✨ admin_user: {}", cfg.admin_user.as_deref().unwrap_or_default());
            // Only a generated password is printed; a configured one stays out of logs.
            if cfg.admin_pass_generated {
                eprintln!(
                    "✨ admin_pass (random, set admin_pass to keep one): {}",
                    cfg.admin_pass.as_deref().unwrap_or_default()
                );
            }
            G_CONFIG.set(cfg).unwrap();
        }
        Err(e) => {
            error!("{e:#}");
            process::exit(1);
        }
    }

    // passkey login (optional)
    if let Err(err) = passkey::init() {
        error!("{err:#}");
        process::exit(1);
    }

    // init tpl
    http::init_jinja_tpl().unwrap();

    // init notifier
    *notifier::NOTIFIER_HANDLE.lock().unwrap() = Some(Handle::current());
    let cfg = G_CONFIG.get().unwrap();
    let notifies: Arc<Mutex<Vec<Box<dyn notifier::Notifier + Send>>>> = Arc::new(Mutex::new(Vec::new()));
    if cfg.tgbot.enabled {
        let o = Box::new(notifier::tgbot::TGBot::new(&cfg.tgbot));
        notifies.lock().unwrap().push(o);
    }
    if cfg.wechat.enabled {
        let o = Box::new(notifier::wechat::WeChat::new(&cfg.wechat));
        notifies.lock().unwrap().push(o);
    }
    if cfg.email.enabled {
        let o = Box::new(notifier::email::Email::new(&cfg.email));
        notifies.lock().unwrap().push(o);
    }
    if cfg.log.enabled {
        let o = Box::new(notifier::log::Log::new(&cfg.log));
        notifies.lock().unwrap().push(o);
    }
    if cfg.webhook.enabled {
        let o = Box::new(notifier::webhook::Webhook::new(&cfg.webhook));
        notifies.lock().unwrap().push(o);
    }
    // init notifier end

    // notify test
    // Waits for every channel and exits non-zero if any send failed.
    if args.notify_test {
        notifier::start_test();
        let mut all_ok = true;
        for notifier in &*notifies.lock().unwrap() {
            eprintln!("send test message to {}", notifier.kind());
            if let Err(err) = notifier.notify_test() {
                eprintln!("❌ {}: {err:#}", notifier.kind());
                all_ok = false;
            }
        }
        all_ok &= notifier::finish_test(Duration::from_secs(30)).await;
        if !all_ok {
            eprintln!("❌ some notifications failed, see above");
            process::exit(1);
        }
        eprintln!("Please check for notifications");
        process::exit(0);
    }

    // init mgr
    let mut mgr = crate::stats::StatsMgr::new();
    mgr.init(G_CONFIG.get().unwrap(), notifies)?;
    if G_STATS_MGR.set(mgr).is_err() {
        error!("can't set G_STATS_MGR");
        process::exit(1);
    }

    // serv grpc; without it no client can report, so a failure (bad
    // address, missing TLS files, port taken) stops the server.
    tokio::spawn(async move {
        if let Err(err) = grpc::serv_grpc(cfg).await {
            error!("grpc server failed: {err:#}");
            process::exit(1);
        }
    });

    let http_addr = cfg.http_addr.clone();
    eprintln!("🚀 listening on http://{http_addr}");

    let listener = TcpListener::bind(&http_addr).await.unwrap();
    // the peer address feeds the login rate limits (ratelimit::ClientIp)
    axum::serve(
        listener,
        create_app_router().into_make_service_with_connect_info::<std::net::SocketAddr>(),
    )
    .with_graceful_shutdown(shutdown_signal())
    .await
    .unwrap();

    // Keep the traffic baselines of the last minute.
    if let Some(mgr) = G_STATS_MGR.get() {
        mgr.save();
    }

    Ok(())
}
