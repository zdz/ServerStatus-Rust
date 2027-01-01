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

fn main() {
    let mut app_version = String::from(env!("CARGO_PKG_VERSION"));
    if let Some(commit_hash) = commit_hash() {
        app_version = format!(
            "v{} ({}, {})",
            app_version,
            commit_hash,
            Utc::now().format("%Y-%m-%d %H:%M:%S %Z")
        );
    }
    println!("cargo:rustc-env=APP_VERSION={app_version}");

    #[cfg(not(target_env = "msvc"))]
    std::env::set_var("PROTOC", protobuf_src::protoc());

    tonic_prost_build::configure()
        .type_attribute(".", "#[derive(serde::Serialize, serde::Deserialize)]")
        .compile_protos(&["proto/server_status.proto"], &["proto"])
        .unwrap();
}
