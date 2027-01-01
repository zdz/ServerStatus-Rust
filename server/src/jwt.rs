use axum::{
    extract::FromRequestParts,
    http::{request::Parts, StatusCode},
    response::{IntoResponse, Response},
    Json, RequestPartsExt,
};
use axum_extra::{
    headers::{authorization::Bearer, Authorization},
    TypedHeader,
};
use jsonwebtoken::{decode, encode, DecodingKey, EncodingKey, Header, Validation};
use once_cell::sync::Lazy;
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::fmt::Display;
use std::time::{SystemTime, UNIX_EPOCH};

use crate::ratelimit::{ClientIp, PASSWORD_FAILURES};
use crate::G_CONFIG;

pub static KEYS: Lazy<Keys> = Lazy::new(|| {
    crate::crypto::install_providers();
    let cfg = G_CONFIG.get().unwrap();
    Keys::new(&signing_key(
        cfg.jwt_secret.as_deref().unwrap_or_default(),
        cfg.admin_user.as_deref().unwrap_or_default(),
        cfg.admin_pass.as_deref().unwrap_or_default(),
    ))
});

/// The admin credentials are part of the key, so changing the admin user or
/// password signs out every existing session, even with a fixed `jwt_secret`.
fn signing_key(secret: &str, user: &str, pass: &str) -> Vec<u8> {
    [secret, user, pass].join("\0").into_bytes()
}

pub async fn authorize(ClientIp(ip): ClientIp, Json(payload): Json<AuthPayload>) -> Result<Json<AuthBody>, AuthError> {
    if payload.username.is_empty() || payload.password.is_empty() {
        return Err(AuthError::MissingCredentials);
    }
    if !PASSWORD_FAILURES.allowed(ip) {
        return Err(AuthError::TooManyAttempts);
    }

    let mut auth_ok = false;
    if let Some(cfg) = G_CONFIG.get() {
        auth_ok = cfg.admin_auth(&payload.username, &payload.password);
    }
    if !auth_ok {
        PASSWORD_FAILURES.hit(ip);
        warn!("admin login failed from {ip}");
        return Err(AuthError::WrongCredentials);
    }
    issue_token().map(Json)
}

/// Issues an admin token, after password or passkey login.
pub fn issue_token() -> Result<AuthBody, AuthError> {
    let claims = Claims {
        sub: "dev@ssr.rs".to_owned(),
        company: "Company".to_owned(),
        // Mandatory expiry time as UTC timestamp
        exp: usize::try_from(SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_secs()).unwrap_or(usize::MAX)
            + 7 * 24 * 3600,
    };
    // Create the authorization token
    let token = encode(&Header::default(), &claims, &KEYS.encoding).map_err(|_| AuthError::TokenCreation)?;
    Ok(AuthBody::new(token))
}

pub struct Keys {
    pub encoding: EncodingKey,
    pub decoding: DecodingKey,
}

impl Keys {
    /// `secret` must not be empty; `config` replaces an empty `jwt_secret`
    /// with a random one before this runs.
    pub fn new(secret: &[u8]) -> Self {
        Self {
            encoding: EncodingKey::from_secret(secret).expect("jwt_secret must not be empty"),
            decoding: DecodingKey::from_secret(secret).expect("jwt_secret must not be empty"),
        }
    }
}

#[derive(Debug, Serialize, Deserialize)]
pub struct Claims {
    pub sub: String, // 可选。标题 (令牌指向的人)
    pub company: String,
    pub exp: usize, // 必须。(validate_exp 在验证中默认为真值)。截止时间 (UTC 时间戳)
}

#[derive(Debug, Serialize)]
pub struct AuthBody {
    pub access_token: String,
    pub token_type: String,
}

#[derive(Debug, Deserialize)]
pub struct AuthPayload {
    pub username: String,
    pub password: String,
}

#[derive(Debug)]
pub enum AuthError {
    WrongCredentials,
    MissingCredentials,
    TooManyAttempts,
    TokenCreation,
    InvalidToken,
}

impl Display for Claims {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "Email: {}\nCompany: {}\nexp: {}", self.sub, self.company, self.exp)
    }
}

impl AuthBody {
    pub fn new(access_token: String) -> Self {
        Self {
            access_token,
            token_type: "Bearer".to_string(),
        }
    }
}

impl<S> FromRequestParts<S> for Claims
where
    S: Send + Sync,
{
    type Rejection = AuthError;

    async fn from_request_parts(parts: &mut Parts, _state: &S) -> Result<Self, Self::Rejection> {
        // Extract the token from the authorization header
        let TypedHeader(Authorization(bearer)) = parts
            .extract::<TypedHeader<Authorization<Bearer>>>()
            .await
            .map_err(|_| AuthError::InvalidToken)?;
        // Decode the user data
        let token_data = decode::<Claims>(bearer.token(), &KEYS.decoding, &Validation::default())
            .map_err(|_| AuthError::InvalidToken)?;

        Ok(token_data.claims)
    }
}

impl IntoResponse for AuthError {
    fn into_response(self) -> Response {
        let (status, error_message) = match self {
            AuthError::WrongCredentials => (StatusCode::UNAUTHORIZED, "Wrong credentials"),
            AuthError::MissingCredentials => (StatusCode::BAD_REQUEST, "Missing credentials"),
            AuthError::TooManyAttempts => (StatusCode::TOO_MANY_REQUESTS, "Too many failed logins, try again later"),
            AuthError::TokenCreation => (StatusCode::INTERNAL_SERVER_ERROR, "Token creation error"),
            AuthError::InvalidToken => (StatusCode::FORBIDDEN, "Invalid token"),
        };
        let body = Json(json!({
            "error": error_message,
        }));
        (status, body).into_response()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    // jsonwebtoken has no backend of its own here: without the ring provider
    // from crate::crypto, encode() panics and takes admin login down.
    #[test]
    fn encode_and_decode_round_trip() {
        crate::crypto::install_providers();
        let keys = Keys::new(b"test-secret");
        let claims = Claims {
            sub: "dev@ssr.rs".to_owned(),
            company: "Company".to_owned(),
            exp: usize::try_from(SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_secs()).unwrap() + 60,
        };
        let token = encode(&Header::default(), &claims, &keys.encoding).unwrap();
        let data = decode::<Claims>(&token, &keys.decoding, &Validation::default()).unwrap();
        assert_eq!(data.claims.sub, "dev@ssr.rs");
    }

    #[test]
    fn rejects_tampered_or_foreign_tokens() {
        crate::crypto::install_providers();
        let keys = Keys::new(b"test-secret");
        let claims = Claims {
            sub: "dev@ssr.rs".to_owned(),
            company: "Company".to_owned(),
            exp: usize::try_from(SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_secs()).unwrap() + 60,
        };
        let token = encode(&Header::default(), &claims, &keys.encoding).unwrap();

        // Signed with another secret.
        let other = Keys::new(b"other-secret");
        assert!(decode::<Claims>(&token, &other.decoding, &Validation::default()).is_err());

        // Signature byte flipped.
        let mut tampered = token.into_bytes();
        let last = tampered.len() - 1;
        tampered[last] = if tampered[last] == b'A' { b'B' } else { b'A' };
        let tampered = String::from_utf8(tampered).unwrap();
        assert!(decode::<Claims>(&tampered, &keys.decoding, &Validation::default()).is_err());
    }

    #[test]
    fn password_change_revokes_tokens() {
        crate::crypto::install_providers();
        let old = Keys::new(&signing_key("fixed-secret", "admin", "old-pass"));
        let claims = Claims {
            sub: "dev@ssr.rs".to_owned(),
            company: "Company".to_owned(),
            exp: usize::try_from(SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_secs()).unwrap() + 60,
        };
        let token = encode(&Header::default(), &claims, &old.encoding).unwrap();
        let same = Keys::new(&signing_key("fixed-secret", "admin", "old-pass"));
        assert!(decode::<Claims>(&token, &same.decoding, &Validation::default()).is_ok());
        let new = Keys::new(&signing_key("fixed-secret", "admin", "new-pass"));
        assert!(decode::<Claims>(&token, &new.decoding, &Validation::default()).is_err());
    }
}
