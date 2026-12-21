//! ring is the only crypto backend (reqwest is built with
//! "rustls-no-provider"). Every HTTP client comes from `http_client_builder`,
//! which installs ring first, so no code path can build one without it.
//! clippy.toml forbids creating reqwest clients any other way.

use std::sync::Once;

/// Installs ring as the process-wide rustls provider. Idempotent.
pub fn install_crypto_provider() {
    static ONCE: Once = Once::new();
    ONCE.call_once(|| {
        // Deprecated since rustls 0.23.48 only because ring has no
        // post-quantum key exchange; tonic's "tls-ring" allows it the same
        // way. Err only means a provider is already installed.
        #[allow(deprecated)]
        let _ = rustls::crypto::ring::default_provider().install_default();
    });
}

/// The only way to create a reqwest client in this crate.
#[allow(clippy::disallowed_methods)]
pub fn http_client_builder() -> reqwest::ClientBuilder {
    install_crypto_provider();
    reqwest::Client::builder()
}

#[cfg(test)]
mod tests {
    #[test]
    fn builds_without_main() {
        // No main() ran here: the builder must still find a provider.
        super::http_client_builder().build().unwrap();
    }
}
