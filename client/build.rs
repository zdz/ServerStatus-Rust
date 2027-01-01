use chrono::Utc;
use std::process::Command;

// SSR_GIT_HASH names the commit for builds without .git (source archives);
// otherwise ask git, and say "unknown" rather than print an empty hash.
fn commit_hash() -> Option<String> {
    println!("cargo:rerun-if-env-changed=SSR_GIT_HASH");
    if let Ok(hash) = std::env::var("SSR_GIT_HASH") {
        if !hash.trim().is_empty() {
            return Some(hash.trim().into());
        }
    }
    let hash = Command::new("git")
        .args(["rev-parse", "--short", "HEAD"])
        .output()
        .ok()
        .filter(|output| output.status.success())
        .and_then(|output| String::from_utf8(output.stdout).ok())
        .map(|hash| hash.trim().to_owned())
        .filter(|hash| !hash.is_empty());
    Some(hash.unwrap_or_else(|| "unknown".into()))
}

fn rustc_version() -> Option<String> {
    Command::new("rustc")
        .args(["--version"])
        .output()
        .ok()
        .and_then(|output| String::from_utf8(output.stdout).ok())
        .map(|s| {
            s.split_whitespace()
                .enumerate()
                .filter(|&(idx, _)| idx < 2)
                .map(|(_, s)| s)
                .collect::<Vec<&str>>()
                .join(" ")
        })
}

fn main() {
    let mut app_version = String::from(env!("CARGO_PKG_VERSION"));
    if let Some(commit_hash) = commit_hash() {
        app_version = format!(
            "v{} ({}, {}, {}, {})",
            app_version,
            commit_hash,
            Utc::now().format("%Y-%m-%d %H:%M:%S %Z"),
            rustc_version().unwrap(),
            std::env::var("TARGET").unwrap(),
        );
    }
    println!("cargo:rustc-env=APP_VERSION={app_version}");
}
