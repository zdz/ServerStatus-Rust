#![deny(warnings)]
use anyhow::{Context, Result};
use lettre::{
    message::{header, Mailboxes, MultiPart, SinglePart},
    transport::smtp::authentication::Credentials,
    AsyncSmtpTransport, AsyncTransport, Message, Tokio1Executor,
};
use log::info;
use minijinja::{context, value::Serde};
use serde::{Deserialize, Serialize};

use crate::jinja::{add_template, render_template};
use crate::notifier::{get_tag, spawn_send, Event, HostStat};

const KIND: &str = "email";

#[derive(Debug, Default, Deserialize, Serialize)]
pub struct Config {
    pub enabled: bool,
    pub server: String,
    pub username: String,
    pub password: String,
    pub to: String,
    pub subject: String,
    pub title: String,
    pub online_tpl: String,
    pub offline_tpl: String,
    pub custom_tpl: String,
}

pub struct Email {
    config: &'static Config,
}

impl Email {
    pub fn new(cfg: &'static Config) -> Self {
        let o = Self { config: cfg };
        add_template(KIND, get_tag(&Event::NodeUp), o.config.online_tpl.clone());
        add_template(KIND, get_tag(&Event::NodeDown), o.config.offline_tpl.clone());
        add_template(KIND, get_tag(&Event::Custom), o.config.custom_tpl.clone());
        o
    }
}

impl crate::notifier::Notifier for Email {
    fn kind(&self) -> &'static str {
        KIND
    }

    fn send_notify(&self, html_content: String) -> Result<()> {
        let mut builder = Message::builder().subject(self.config.subject.clone()).from(
            format!("ServerStatus <{}>", self.config.username)
                .parse()
                .context("invalid email username")?,
        );

        let mailboxes: Mailboxes = self.config.to.parse().context("invalid email addresses in `to`")?;
        for mailbox in mailboxes.iter() {
            builder = builder.to(mailbox.clone());
        }

        let email = builder
            .multipart(
                MultiPart::alternative().singlepart(
                    SinglePart::builder()
                        .header(header::ContentType::TEXT_HTML)
                        .body(html_content),
                ),
            )
            .context("can't build the email")?;

        let creds = Credentials::new(self.config.username.clone(), self.config.password.clone());

        let smtp_server = self.config.server.clone();
        spawn_send(KIND, async move {
            let mailer: AsyncSmtpTransport<Tokio1Executor> =
                AsyncSmtpTransport::<Tokio1Executor>::starttls_relay(smtp_server.as_str())
                    .context("invalid email server")?
                    .credentials(creds)
                    .build();

            mailer.send(email).await.context("could not send email")?;
            info!("Email sent successfully!");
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
