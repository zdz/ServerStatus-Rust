//! Process-wide crypto backends. ServerStatusRust uses ring everywhere: it
//! builds with just a C compiler, which keeps static musl and cross builds
//! simple, and a single backend means nothing has to guess between two.

use jsonwebtoken::crypto::{CryptoProvider, JwtSigner, JwtVerifier, KeyUtils};
use jsonwebtoken::errors::{ErrorKind, Result};
use jsonwebtoken::signature::{self, Signer, Verifier};
use jsonwebtoken::{Algorithm, AlgorithmFamily, DecodingKey, EncodingKey};
use ring::hmac;
use std::sync::Once;

/// Installs ring as the crypto provider for rustls (gRPC TLS, reqwest,
/// lettre) and for jsonwebtoken. Idempotent; everything that needs a
/// provider calls it first, so nothing depends on main() having run.
pub fn install_providers() {
    static ONCE: Once = Once::new();
    ONCE.call_once(|| {
        // Deprecated since rustls 0.23.48 only because ring has no
        // post-quantum key exchange; tonic's own "tls-ring" path allows it
        // the same way. Err only means a provider is already installed.
        #[allow(deprecated)]
        let _ = rustls::crypto::ring::default_provider().install_default();
        let _ = JWT_PROVIDER.install_default();
    });
}

/// The only way to create a reqwest client in this crate (clippy.toml
/// forbids the others): it installs ring before reqwest looks for it.
#[allow(clippy::disallowed_methods)]
pub fn http_client() -> reqwest::Client {
    install_providers();
    reqwest::Client::new()
}

/// jsonwebtoken provider backed by ring. Only the HMAC family is supported:
/// admin tokens are HS256, and nothing here uses RSA, EC keys or JWKs.
static JWT_PROVIDER: CryptoProvider = CryptoProvider {
    signer_factory: new_signer,
    verifier_factory: new_verifier,
    key_utils: KeyUtils::new_unimplemented(),
};

fn hmac_algorithm(alg: Algorithm) -> Result<hmac::Algorithm> {
    match alg {
        Algorithm::HS256 => Ok(hmac::HMAC_SHA256),
        Algorithm::HS384 => Ok(hmac::HMAC_SHA384),
        Algorithm::HS512 => Ok(hmac::HMAC_SHA512),
        _ => Err(ErrorKind::InvalidAlgorithm.into()),
    }
}

struct HmacKey {
    alg: Algorithm,
    key: hmac::Key,
}

fn new_signer(alg: &Algorithm, key: &EncodingKey) -> Result<Box<dyn JwtSigner>> {
    if key.family() != AlgorithmFamily::Hmac {
        return Err(ErrorKind::InvalidKeyFormat.into());
    }
    let key = hmac::Key::new(hmac_algorithm(*alg)?, key.as_bytes());
    Ok(Box::new(HmacKey { alg: *alg, key }))
}

fn new_verifier(alg: &Algorithm, key: &DecodingKey) -> Result<Box<dyn JwtVerifier>> {
    if key.family() != AlgorithmFamily::Hmac {
        return Err(ErrorKind::InvalidKeyFormat.into());
    }
    let key = hmac::Key::new(hmac_algorithm(*alg)?, key.try_get_as_bytes()?);
    Ok(Box::new(HmacKey { alg: *alg, key }))
}

impl Signer<Vec<u8>> for HmacKey {
    fn try_sign(&self, msg: &[u8]) -> std::result::Result<Vec<u8>, signature::Error> {
        Ok(hmac::sign(&self.key, msg).as_ref().to_vec())
    }
}

impl JwtSigner for HmacKey {
    fn algorithm(&self) -> Algorithm {
        self.alg
    }
}

impl Verifier<Vec<u8>> for HmacKey {
    fn verify(&self, msg: &[u8], signature: &Vec<u8>) -> std::result::Result<(), signature::Error> {
        // Constant-time comparison.
        hmac::verify(&self.key, msg, signature).map_err(|_| signature::Error::new())
    }
}

impl JwtVerifier for HmacKey {
    fn algorithm(&self) -> Algorithm {
        self.alg
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn http_client_builds_without_main() {
        // No main() ran here: the helper must still install a provider.
        let _ = super::http_client();
    }
}
