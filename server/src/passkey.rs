//! Passkey (WebAuthn) login for the admin UI.
//!
//! Enabled only when `passkey_origin` is set in the config, e.g.
//! `passkey_origin = "https://stat.example.com"`: browsers only offer
//! passkeys on https (or localhost), bound to that domain.
//!
//! Registered passkeys (public keys only) live in `passkeys.json`, next to
//! `stats.json`. A successful login issues the same JWT as password login.

use axum::{
    extract::Path,
    http::StatusCode,
    response::{IntoResponse, Response},
    Json,
};
use once_cell::sync::OnceCell;
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::collections::HashMap;
use std::fs;
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};
use webauthn_rs::prelude::*;

use crate::jwt::{self, AuthBody, Claims};
use crate::ratelimit::{ClientIp, PASSKEY_STARTS};
use crate::G_CONFIG;

const STORE_FILE: &str = "passkeys.json";
/// Seconds a started registration/login stays valid.
const CHALLENGE_TTL: u64 = 300;
/// Caps on outstanding challenges. login/start needs no auth, so it gets its
/// own budget and can't use up the slots that registration needs.
const MAX_PENDING_LOGIN: usize = 256;
const MAX_PENDING_REGISTER: usize = 16;
const MAX_NAME_LEN: usize = 64;

static MGR: OnceCell<Mgr> = OnceCell::new();

struct Mgr {
    webauthn: Webauthn,
    store: Mutex<Store>,
    pending: Mutex<HashMap<String, (u64, Pending)>>,
}

enum Pending {
    Register { name: String, state: PasskeyRegistration },
    Login(PasskeyAuthentication),
}

#[derive(Default, Serialize, Deserialize)]
struct Store {
    user_id: Option<Uuid>,
    #[serde(default)]
    passkeys: Vec<Entry>,
}

#[derive(Clone, Serialize, Deserialize)]
struct Entry {
    id: String,
    name: String,
    created_at: u64,
    last_used_at: Option<u64>,
    passkey: Passkey,
}

#[derive(Serialize)]
pub struct EntryView {
    id: String,
    name: String,
    created_at: u64,
    last_used_at: Option<u64>,
}

impl From<&Entry> for EntryView {
    fn from(e: &Entry) -> Self {
        Self {
            id: e.id.clone(),
            name: e.name.clone(),
            created_at: e.created_at,
            last_used_at: e.last_used_at,
        }
    }
}

#[derive(Serialize)]
pub struct ChallengeBody<T> {
    challenge_id: String,
    options: T,
}

#[derive(Deserialize)]
pub struct RegisterStart {
    name: String,
}

#[derive(Deserialize)]
pub struct Finish<T> {
    challenge_id: String,
    credential: T,
}

pub struct ApiError(StatusCode, String);

impl ApiError {
    fn bad(msg: impl Into<String>) -> Self {
        Self(StatusCode::BAD_REQUEST, msg.into())
    }
    fn internal(msg: impl Into<String>) -> Self {
        Self(StatusCode::INTERNAL_SERVER_ERROR, msg.into())
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        (self.0, Json(json!({ "error": self.1 }))).into_response()
    }
}

type ApiResult<T> = Result<Json<T>, ApiError>;

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs())
}

/// The WebAuthn setup for `passkey_origin`; also used by `-t`.
pub fn build_webauthn(origin: &str) -> anyhow::Result<Webauthn> {
    let url = Url::parse(origin).map_err(|e| anyhow::anyhow!("invalid passkey_origin `{origin}`: {e}"))?;
    let rp_id = url
        .domain()
        .ok_or_else(|| anyhow::anyhow!("passkey_origin `{origin}` must use a domain name, not an IP"))?
        .to_owned();
    Ok(WebauthnBuilder::new(&rp_id, &url)?.rp_name("ServerStatus").build()?)
}

/// Sets up passkey login if `passkey_origin` is configured.
pub fn init() -> anyhow::Result<()> {
    let cfg = G_CONFIG.get().unwrap();
    let Some(origin) = cfg.passkey_origin.as_deref().filter(|s| !s.is_empty()) else {
        return Ok(());
    };
    let webauthn = build_webauthn(origin)?;

    let store = match fs::read_to_string(STORE_FILE) {
        Ok(s) if s.trim().is_empty() => Store::default(),
        Ok(s) => serde_json::from_str(&s).map_err(|e| anyhow::anyhow!("invalid {STORE_FILE}: {e}"))?,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Store::default(),
        Err(e) => return Err(anyhow::anyhow!("can't read {STORE_FILE}: {e}")),
    };
    let _ = MGR.set(Mgr {
        webauthn,
        store: Mutex::new(store),
        pending: Mutex::new(HashMap::new()),
    });
    eprintln!("✨ passkey login enabled for {origin}");
    Ok(())
}

fn mgr() -> Result<&'static Mgr, ApiError> {
    MGR.get()
        .ok_or_else(|| ApiError(StatusCode::NOT_FOUND, "passkey login is not enabled".into()))
}

impl Mgr {
    fn put_pending(&self, p: Pending) -> Result<String, ApiError> {
        let mut pending = self.pending.lock().unwrap();
        let t = now();
        pending.retain(|_, (exp, _)| *exp > t);
        let is_login = matches!(p, Pending::Login(_));
        let (used, cap) = (
            pending
                .values()
                .filter(|(_, q)| matches!(q, Pending::Login(_)) == is_login)
                .count(),
            if is_login {
                MAX_PENDING_LOGIN
            } else {
                MAX_PENDING_REGISTER
            },
        );
        if used >= cap {
            return Err(ApiError(
                StatusCode::TOO_MANY_REQUESTS,
                "too many pending challenges".into(),
            ));
        }
        let id = Uuid::new_v4().to_string();
        pending.insert(id.clone(), (t + CHALLENGE_TTL, p));
        Ok(id)
    }

    /// Removes and returns the challenge: each one can be used only once.
    fn take_pending(&self, id: &str) -> Result<Pending, ApiError> {
        match self.pending.lock().unwrap().remove(id) {
            Some((exp, p)) if exp > now() => Ok(p),
            _ => Err(ApiError::bad("challenge expired or unknown, please try again")),
        }
    }
}

/// Writes the store via a temp file so a crash can't truncate it.
fn save(store: &Store) -> Result<(), ApiError> {
    let data = serde_json::to_string_pretty(store).map_err(|e| ApiError::internal(e.to_string()))?;
    crate::fsutil::write_atomic(STORE_FILE, data.as_bytes())
        .map_err(|e| ApiError::internal(format!("can't save {STORE_FILE}: {e}")))
}

pub async fn status() -> Json<serde_json::Value> {
    Json(json!({ "enabled": MGR.get().is_some() }))
}

pub async fn list(_claims: Claims) -> ApiResult<Vec<EntryView>> {
    let m = mgr()?;
    let store = m.store.lock().unwrap();
    Ok(Json(store.passkeys.iter().map(EntryView::from).collect()))
}

pub async fn register_start(
    _claims: Claims,
    Json(req): Json<RegisterStart>,
) -> ApiResult<ChallengeBody<CreationChallengeResponse>> {
    let m = mgr()?;
    let name = req.name.trim().to_owned();
    if name.is_empty() || name.chars().count() > MAX_NAME_LEN {
        return Err(ApiError::bad(format!("name must be 1-{MAX_NAME_LEN} characters")));
    }
    let cfg = G_CONFIG.get().unwrap();
    let user = cfg.admin_user.as_deref().unwrap_or("admin");

    let (user_id, exclude) = {
        let mut store = m.store.lock().unwrap();
        let user_id = match store.user_id {
            Some(id) => id,
            None => {
                let id = Uuid::new_v4();
                store.user_id = Some(id);
                save(&store)?;
                id
            }
        };
        let exclude: Vec<CredentialID> = store.passkeys.iter().map(|e| e.passkey.cred_id().clone()).collect();
        (user_id, exclude)
    };

    let (options, state) = m
        .webauthn
        .start_passkey_registration(user_id, user, user, Some(exclude))
        .map_err(|e| ApiError::internal(e.to_string()))?;
    let challenge_id = m.put_pending(Pending::Register { name, state })?;
    Ok(Json(ChallengeBody { challenge_id, options }))
}

pub async fn register_finish(
    _claims: Claims,
    Json(req): Json<Finish<RegisterPublicKeyCredential>>,
) -> ApiResult<EntryView> {
    let m = mgr()?;
    let Pending::Register { name, state } = m.take_pending(&req.challenge_id)? else {
        return Err(ApiError::bad("not a registration challenge"));
    };
    let passkey = m
        .webauthn
        .finish_passkey_registration(&req.credential, &state)
        .map_err(|e| ApiError::bad(format!("passkey registration failed: {e}")))?;

    let entry = Entry {
        id: Uuid::new_v4().to_string(),
        name,
        created_at: now(),
        last_used_at: None,
        passkey,
    };
    let mut store = m.store.lock().unwrap();
    store.passkeys.push(entry.clone());
    if let Err(e) = save(&store) {
        store.passkeys.pop();
        return Err(e);
    }
    Ok(Json(EntryView::from(&entry)))
}

pub async fn delete(_claims: Claims, Path(id): Path<String>) -> ApiResult<serde_json::Value> {
    let m = mgr()?;
    let mut store = m.store.lock().unwrap();
    let Some(pos) = store.passkeys.iter().position(|e| e.id == id) else {
        return Err(ApiError(StatusCode::NOT_FOUND, "passkey not found".into()));
    };
    let removed = store.passkeys.remove(pos);
    if let Err(e) = save(&store) {
        store.passkeys.insert(pos, removed);
        return Err(e);
    }
    Ok(Json(json!({ "ok": true })))
}

pub async fn login_start(ClientIp(ip): ClientIp) -> ApiResult<ChallengeBody<RequestChallengeResponse>> {
    let m = mgr()?;
    if !PASSKEY_STARTS.allowed(ip) {
        return Err(ApiError(
            StatusCode::TOO_MANY_REQUESTS,
            "too many login attempts, try again later".into(),
        ));
    }
    PASSKEY_STARTS.hit(ip);
    let creds: Vec<Passkey> = m
        .store
        .lock()
        .unwrap()
        .passkeys
        .iter()
        .map(|e| e.passkey.clone())
        .collect();
    if creds.is_empty() {
        return Err(ApiError::bad(
            "no passkey registered yet, log in with the password first",
        ));
    }
    let (options, state) = m
        .webauthn
        .start_passkey_authentication(&creds)
        .map_err(|e| ApiError::internal(e.to_string()))?;
    let challenge_id = m.put_pending(Pending::Login(state))?;
    Ok(Json(ChallengeBody { challenge_id, options }))
}

pub async fn login_finish(Json(req): Json<Finish<PublicKeyCredential>>) -> ApiResult<AuthBody> {
    let m = mgr()?;
    let Pending::Login(state) = m.take_pending(&req.challenge_id)? else {
        return Err(ApiError::bad("not a login challenge"));
    };
    let result = m
        .webauthn
        .finish_passkey_authentication(&req.credential, &state)
        .map_err(|_| ApiError(StatusCode::UNAUTHORIZED, "passkey verification failed".into()))?;

    {
        let mut store = m.store.lock().unwrap();
        let Some(entry) = store
            .passkeys
            .iter_mut()
            .find(|e| e.passkey.cred_id() == result.cred_id())
        else {
            // Deleted between start and finish.
            return Err(ApiError(StatusCode::UNAUTHORIZED, "passkey not found".into()));
        };
        entry.passkey.update_credential(&result);
        entry.last_used_at = Some(now());
        // Losing last_used_at/counter on a failed write must not block login.
        if let Err(ApiError(_, msg)) = save(&store) {
            warn!("{msg}");
        }
    }

    jwt::issue_token()
        .map(Json)
        .map_err(|_| ApiError::internal("token creation error"))
}
