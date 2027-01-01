use axum::{
    extract::FromRequestParts,
    http::{request::Parts, StatusCode},
    response::{IntoResponse, Response},
    RequestPartsExt,
};
use axum_extra::{
    headers::{authorization::Basic, Authorization},
    TypedHeader,
};

use crate::config::Reporter;
use crate::G_CONFIG;

/// An authenticated agent; the handler must check what it may report.
#[derive(Debug)]
pub struct HostAuth(pub Reporter);

impl<S> FromRequestParts<S> for HostAuth
where
    S: Send + Sync,
{
    type Rejection = Response;

    async fn from_request_parts(parts: &mut Parts, _state: &S) -> Result<Self, Self::Rejection> {
        // Extract the token from the authorization header
        let TypedHeader(Authorization(basic_auth)) = parts
            .extract::<TypedHeader<Authorization<Basic>>>()
            .await
            .map_err(|_| StatusCode::UNAUTHORIZED.into_response())?;

        let group = parts.headers.get("ssr-auth").and_then(|h| h.to_str().ok()) == Some("group");
        G_CONFIG
            .get()
            .and_then(|cfg| cfg.reporter_auth(basic_auth.username(), basic_auth.password(), group))
            .map(HostAuth)
            .ok_or_else(|| StatusCode::UNAUTHORIZED.into_response())
    }
}
