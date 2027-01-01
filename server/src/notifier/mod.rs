use anyhow::Result;
use once_cell::sync::Lazy;
use serde::Serialize;
use std::future::Future;
use std::sync::Mutex;
use std::time::Duration;
use tokio::runtime::Handle;
use tokio::task::JoinHandle;

use crate::payload::HostStat;

pub mod email;
pub mod log;
pub mod tgbot;
pub mod webhook;
pub mod wechat;

pub static NOTIFIER_HANDLE: Lazy<Mutex<Option<Handle>>> = Lazy::new(Default::default);

type SendTask = (&'static str, JoinHandle<Result<()>>);

/// Sends started during `--notify-test`, so the test can wait for them.
static TEST_SENDS: Lazy<Mutex<Option<Vec<SendTask>>>> = Lazy::new(Default::default);

/// Runs one send in the background and logs it if it fails. A failing
/// channel never takes the server down.
pub fn spawn_send<F>(kind: &'static str, fut: F)
where
    F: Future<Output = Result<()>> + Send + 'static,
{
    let handle = NOTIFIER_HANDLE.lock().unwrap().as_ref().unwrap().clone();
    let task = handle.spawn(async move {
        let res = fut.await;
        if let Err(err) = &res {
            error!("{kind} send failed: {err:#}");
        }
        res
    });
    if let Some(sends) = TEST_SENDS.lock().unwrap().as_mut() {
        sends.push((kind, task));
    }
}

/// Keeps the sends started from now on, for `finish_test`.
pub fn start_test() {
    *TEST_SENDS.lock().unwrap() = Some(Vec::new());
}

/// Waits for the sends started since `start_test`; true if all succeeded.
pub async fn finish_test(timeout: Duration) -> bool {
    let sends = TEST_SENDS.lock().unwrap().take().unwrap_or_default();
    let deadline = tokio::time::Instant::now() + timeout;
    let mut all_ok = true;
    for (kind, task) in sends {
        match tokio::time::timeout_at(deadline, task).await {
            Ok(Ok(Ok(()))) => eprintln!("✅ {kind}: sent"),
            Ok(Ok(Err(err))) => {
                eprintln!("❌ {kind}: {err:#}");
                all_ok = false;
            }
            Ok(Err(err)) => {
                eprintln!("❌ {kind}: {err}");
                all_ok = false;
            }
            Err(_) => {
                eprintln!("❌ {kind}: no answer within {}s", timeout.as_secs());
                all_ok = false;
            }
        }
    }
    all_ok
}

/// A reqwest error without its URL: some URLs carry a token (Telegram,
/// WeChat) that must not reach the logs.
pub fn http_err(err: reqwest::Error) -> anyhow::Error {
    anyhow::Error::new(err.without_url())
}

/// Fails unless the receiver answered 2xx; keeps a short piece of the body.
pub async fn check_status(who: &str, resp: reqwest::Response) -> Result<String> {
    let status = resp.status();
    let body = resp.text().await.unwrap_or_default();
    if !status.is_success() {
        anyhow::bail!(
            "{who} answered HTTP {status}: {}",
            body.chars().take(200).collect::<String>()
        );
    }
    Ok(body)
}

#[derive(Debug, Serialize, Clone)]
pub enum Event {
    NodeUp,
    NodeDown,
    Custom,
}

fn get_tag(e: &Event) -> &'static str {
    match *e {
        Event::NodeUp => "NodeUp",
        Event::NodeDown => "NodeDown",
        Event::Custom => "Custom",
    }
}

pub trait Notifier {
    fn kind(&self) -> &'static str;
    fn notify(&self, e: &Event, stat: &HostStat) -> Result<()>;
    // send notify impl
    fn send_notify(&self, content: String) -> Result<()>;
    fn notify_test(&self) -> Result<()> {
        self.send_notify("❗ServerStatus test msg".to_string())
    }
}
