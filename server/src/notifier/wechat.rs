#![deny(warnings)]
use anyhow::Result;
use log::info;
use minijinja::{context, value::Serde};
use reqwest;
use serde::{Deserialize, Serialize};
use serde_json;
use std::collections::HashMap;
use tokio::time::Duration;

use crate::jinja::{add_template, render_template};
use crate::notifier::{check_status, get_tag, http_err, spawn_send, Event, HostStat};

// https://qydev.weixin.qq.com/wiki/index.php?title=%E4%B8%BB%E5%8A%A8%E8%B0%83%E7%94%A8
// https://qydev.weixin.qq.com/wiki/index.php?title=%E5%8F%91%E9%80%81%E6%8E%A5%E5%8F%A3%E8%AF%B4%E6%98%8E
static TOKEN_URL: &str = "https://qyapi.weixin.qq.com/cgi-bin/gettoken";
const KIND: &str = "wechat";

#[derive(Debug, Default, Deserialize, Serialize)]
pub struct Config {
    pub enabled: bool,
    pub corp_id: String,
    pub corp_secret: String,
    pub agent_id: String,
    pub title: String,
    pub online_tpl: String,
    pub offline_tpl: String,
    pub custom_tpl: String,
}

pub struct WeChat {
    config: &'static Config,
    http_client: reqwest::Client,
}

impl WeChat {
    pub fn new(cfg: &'static Config) -> Self {
        let o = Self {
            config: cfg,
            http_client: crate::crypto::http_client(),
        };
        add_template(KIND, get_tag(&Event::NodeUp), o.config.online_tpl.clone());
        add_template(KIND, get_tag(&Event::NodeDown), o.config.offline_tpl.clone());
        add_template(KIND, get_tag(&Event::Custom), o.config.custom_tpl.clone());

        o
    }
}

impl crate::notifier::Notifier for WeChat {
    fn kind(&self) -> &'static str {
        KIND
    }

    fn send_notify(&self, text_content: String) -> Result<()> {
        // get access_token
        let mut data = HashMap::new();
        data.insert("corpid", self.config.corp_id.clone());
        data.insert("corpsecret", self.config.corp_secret.clone());

        let http_client = self.http_client.clone();
        let agent_id = self.config.agent_id.clone();
        spawn_send(KIND, async move {
            // WeChat answers HTTP 200 and puts failures in errcode/errmsg.
            let ok = |v: &serde_json::Value, what: &str| -> Result<()> {
                if v["errcode"].as_i64().unwrap_or(0) != 0 {
                    anyhow::bail!("wechat {what} failed: {} {}", v["errcode"], v["errmsg"]);
                }
                Ok(())
            };

            let resp = http_client
                .post(TOKEN_URL)
                .timeout(Duration::from_secs(5))
                .json(&data)
                .send()
                .await
                .map_err(http_err)?;
            let v: serde_json::Value = serde_json::from_str(&check_status("wechat gettoken", resp).await?)?;
            ok(&v, "gettoken")?;
            let Some(token) = v["access_token"].as_str() else {
                anyhow::bail!("wechat gettoken answered without access_token");
            };

            let req_url = format!("https://qyapi.weixin.qq.com/cgi-bin/message/send?access_token={token}");
            let req_data = serde_json::json!({
                "touser": "@all",
                "agentid": agent_id,
                "msgtype": "text",
                "text": {
                    "content": text_content,
                },
                "safe": 0
            });
            let resp = http_client
                .post(&req_url)
                .timeout(Duration::from_secs(5))
                .json(&req_data)
                .send()
                .await
                .map_err(http_err)?;
            let v: serde_json::Value = serde_json::from_str(&check_status("wechat send", resp).await?)?;
            ok(&v, "send")?;
            info!("wechat send msg succ");
            Ok(())
        });

        Ok(())
    }

    fn notify(&self, e: &Event, stat: &HostStat) -> Result<()> {
        render_template(
            self.kind(),
            get_tag(e),
            context!(host => Serde(stat), config => Serde(&self.config), ip_info => Serde(&stat.ip_info), sys_info => Serde(&stat.sys_info)),
            true,
        )
        .and_then(|content| match *e {
            Event::NodeUp | Event::NodeDown => self.send_notify(content),
            Event::Custom => {
                info!("render.custom.tpl => {content}");
                if content.is_empty() {
                    Ok(())
                } else {
                    self.send_notify(format!("{}\n{}", self.config.title, content))
                }
            }
        })
    }
}
