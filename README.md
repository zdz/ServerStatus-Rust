<p align="center">
  <a href="https://github.com/zdz/ServerStatus-Rust">
    <h1 align="center">✨ Rust 版 ServerStatus 云探针</h1>
  </a>
</p>

<div align="center">
    <p>
        <a href="https://github.com/zdz/ServerStatus-Rust/actions/workflows/release.yml">
            <img src="https://github.com/zdz/ServerStatus-Rust/actions/workflows/release.yml/badge.svg" alt="Release"></a>
        <a href="https://github.com/zdz/ServerStatus-Rust/issues">
            <img src="https://img.shields.io/github/issues/zdz/ServerStatus-Rust"
                  alt="GitHub issues">
        </a>
        <a href="https://github.com/zdz/ServerStatus-Rust/discussions">
            <img src="https://img.shields.io/github/discussions/zdz/ServerStatus-Rust"
                  alt="GitHub Discussions">
        </a>
        <a href="https://github.com/zdz/ServerStatus-Rust/releases">
            <img src="https://img.shields.io/github/v/release/zdz/ServerStatus-Rust"
                  alt="GitHub release (latest SemVer)">
        </a>
        <a href="https://github.com/zdz/ServerStatus-Rust/releases">
            <img src="https://img.shields.io/github/downloads/zdz/ServerStatus-Rust/total" alt="GitHub all releases">
        </a>
    </p>
</div>

<img alt="面板首页" src="docs/screenshots/home.png">

| 管理后台 · 技术参数 | 管理后台 · 地图 |
|-|-|
| <img alt="管理后台技术参数" src="docs/screenshots/admin-nodes.png"> | <img alt="管理后台地图" src="docs/screenshots/admin-map.png"> |

<h2>Table of Contents</h2>

- [1. 介绍](#1-介绍)
- [2. 安装部署](#2-安装部署)
  - [2.1 快速体验](#21-快速体验)
  - [2.2 添加客户端](#22-添加客户端)
  - [2.3 其它部署方式](#23-其它部署方式)
  - [2.4 服务管理脚本](#24-服务管理脚本)
- [3. 服务端说明](#3-服务端说明)
  - [3.1 配置文件 `config.toml`](#31-配置文件-configtoml)
  - [3.2 服务端运行](#32-服务端运行)
  - [3.3 管理后台与 Passkey](#33-管理后台与-passkey)
- [4. 客户端说明](#4-客户端说明)
- [5. 运维与升级](#5-运维与升级)
- [6. 开启 `vnstat` 支持](#6-开启-vnstat-支持)
- [7. FAQ](#7-faq)
- [8. 最后](#8-最后)

## 1. 介绍
  `ServerStatus` 威力加强版，保持轻量和简单部署，增加以下主要特性：

- 使用 `rust` 完全重写 `server`、`client`，单个执行文件部署
- 多系统支持 `Linux`、`MacOS`、`Windows`、`Android`、`Raspberry Pi`
- 内置管理后台：节点技术参数、地理分布地图，支持 `Passkey` 登录
- 支持上下线和简单自定义规则告警 (`telegram`、`wechat`、`email`、`webhook`)
- 支持 `http` 协议上报，方便部署到各免费容器服务和配合 `cf` 等优化上报链路
- 支持 `cloudflare tunnels` 和 `mTLS` 部署
- 支持主机分组动态注册，简化配置
- 支持 `vnstat` 统计月流量，重启不丢流量数据
- `systemd` 开机自启，以非 root 用户 `ssr` 在沙箱中运行
- 其它功能，如 🗺️  见 [wiki](https://github.com/zdz/ServerStatus-Rust/wiki)

演示：[ssr.rs](https://ssr.rs) | [cn dns](https://ck.ssr.rs)
|
下载：[Releases](https://github.com/zdz/ServerStatus-Rust/releases)
|
[Changelog](https://github.com/zdz/ServerStatus-Rust/releases)
|
反馈：[Discussions](https://github.com/zdz/ServerStatus-Rust/discussions)

📚 完整文档迁移至 [doc.ssr.rs](https://doc.ssr.rs)
|
🤖 [AI Agent 部署指南](#-ai-agent-部署指南)

### 🤖 AI Agent 部署指南

> [!TIP]
> 🤖 **让 AI Agent 帮你部署运维**：本项目提供 [`llms.txt`](llms.txt)，包含部署、配置、添加主机、升级、排障的完整步骤。
> 在 Claude Code、Codex、Cursor 等 agent 中直接说：
>
> `阅读 https://raw.githubusercontent.com/zdz/ServerStatus-Rust/master/llms.txt ，在这台服务器上部署 ServerStatus-Rust 服务端，并给出 web1、web2 两台机器的客户端安装命令`

### 🍀 主题

如果你觉得你创造/修改的主题还不错，欢迎分享/PR，前端单独部署方法参考 [#37](https://github.com/zdz/ServerStatus-Rust/discussions/37)

<details>
  <summary>第三方主题列表</summary>

<details>
  <summary>ServerStatus-theme 主题</summary>

作者 [@JingBh](https://github.com/JingBh)
👉 [主题地址](https://github.com/JingBh/ServerStatus-theme)
支持快速部署一键命令生成

| <img width="1269" alt="image" src="https://github.com/zdz/ServerStatus-Rust/assets/152173/33eb8685-b0ed-4548-92af-8cfdded7d011"> | <img width="596" alt="image" src="https://github.com/zdz/ServerStatus-Rust/assets/152173/15e9c405-6491-4f41-ad0e-68aae96d709c"> |
|-|-|

[演示：Demo](https://status.jingbh.cloud)

</details>

<details>
  <summary>ServerStatus-Theme-Light 主题</summary>

👉 [主题地址](https://github.com/orilights/ServerStatus-Theme-Light)
作者 [@orilights](https://github.com/orilights)

<img width="1836" alt="image" src="https://github.com/zdz/ServerStatus-Rust/assets/152173/35fdd138-31b8-46d0-8ea8-c2d4e7ef2b52">

[演示：Demo](https://sstl-demo.orilight.top)

</details>

<details>
  <summary>Hotaru 主题</summary>

Hotaru 主题由 [@HinataKato](https://github.com/HinataKato) 修改提供，[主题地址](https://github.com/HinataKato/hotaru_theme_for_RustVersion)

<img width="1202" alt="image" src="https://user-images.githubusercontent.com/152173/167900971-5ef0c23a-af43-4f52-aab5-d58e4a66c8ea.png">

</details>

<details>
  <summary>ServerStatus-web 主题</summary>

ServerStatus-web 主题由 [@mjjrock](https://github.com/mjjrock) 修改提供，[主题地址](https://github.com/mjjrock/ServerStatus-web)

<img width="1425" alt="image" src="https://user-images.githubusercontent.com/102237118/171837653-3a5b2cd6-bf02-4602-a132-2c80a6707f68.png">

</details>

<details>
  <summary>ServerStatus-nezha 主题</summary>

ServerStatus-nezha 主题由 [@snowie2000](https://github.com/snowie2000) 修改提供，类似于哪吒探针v1，[主题地址](https://github.com/snowie2000/serverstatus-nezha-theme)

<img width="1425" alt="image" src="https://github.com/user-attachments/assets/2f0a9ca1-0d7d-472c-bf0d-eada396f6219">

</details>


<details>
  <summary>v1.8.x 版本主题</summary>

<img width="1317" alt="image" src="https://user-images.githubusercontent.com/152173/206825541-6eaeb856-0c03-479a-b07e-006b60b41c02.png">
<img width="1436" alt="image" src="https://user-images.githubusercontent.com/152173/165958225-25fc8fda-5798-42f8-bac5-72d778c0bab5.png">
</details>

<details>
  <summary>v1.5.7 版本主题</summary>

[演示：Demo](https://tz-rust.vercel.app)

<img width="1215" alt="image" src="https://user-images.githubusercontent.com/152173/165957689-d35714a9-f7f8-49f7-9573-97d4cf3c2f79.png">
</details>

</details>

## 2. 安装部署

### 2.1 快速体验
```bash
# for CentOS/Debian/Ubuntu x86_64，用于全新安装（已有的 config.toml 会保留，但 stat_server / stat_client 两个 unit 会被示例覆盖）
mkdir -p /opt/ServerStatus && cd /opt/ServerStatus
# apt install -y unzip / yum install -y unzip
wget -qO one-touch.sh 'https://raw.githubusercontent.com/zdz/ServerStatus-Rust/master/scripts/one-touch.sh'
bash -ex one-touch.sh
# 部署完毕，打开 http://127.0.0.1:8080/ 或 http://<你的IP>:8080/
# 服务以 ssr 用户运行，脚本会自动创建该用户并把 /opt/ServerStatus 交给它
# 自定义部署可参照 scripts/one-touch.sh 脚本
```

### 2.2 添加客户端

先在 `config.toml` 的 `hosts` 里为主机添加 `name` 和 `password`（或使用 `hosts_group` 分组注册），重启服务端后，在被监控的机器上以 root 执行：

```bash
curl -sSLf "https://<你的域名>/i?uid=h1&pass=p1" | bash
# 分组动态注册
curl -sSLf "https://<你的域名>/i?gid=g1&pass=pp&alias=$(hostname)" | bash
# 可选参数：vnstat=1 interval=3 weight=10 loc=us notify=0 ping=0 iface=eth0 ...，完整列表见 llms.txt
```

脚本会下载与服务端同版本的客户端，安装 `stat_client.service` 并启动。手动部署见 [4. 客户端说明](#4-客户端说明)。

### 2.3 其它部署方式

<details>
  <summary>Docker / Railway / Heroku / 快速部署文档</summary>

```bash
# 🐳 docker 方式
wget -qO docker-compose.yml 'https://raw.githubusercontent.com/zdz/ServerStatus-Rust/master/docker-compose.yml'
wget -qO config.toml 'https://raw.githubusercontent.com/zdz/ServerStatus-Rust/master/config.toml'
touch stats.json passkeys.json
docker compose up -d
```

- 👉 [快速部署文档](https://doc.ssr.rs/rapid_deploy)
- 懒得配置 `Nginx`，`SSL` 证书？试试 [在 Railway 部署 Server](https://github.com/zdz/ServerStatus-Rust/wiki/Railway)

  [![Deploy on Railway](https://railway.app/button.svg)](https://railway.app/new/template/kzT46l?referralCode=pJYbdU)
- [如何在 Heroku 上部署 Rust 版 ServerStatus 云探针](https://github.com/zdz/ServerStatus-Rust/blob/master/heroku/README.md)

</details>

### 2.4 服务管理脚本

<details>
  <summary>服务管理脚本说明</summary>

由 [@Colsro](https://github.com/Colsro) &
[@Yooona-Lim](https://github.com/Yooona-Lim)  贡献

```bash
# 下载脚本
wget -qO status.sh 'https://raw.githubusercontent.com/zdz/ServerStatus-Rust/master/scripts/status.sh'

# 安装 服务端
bash status.sh -i -s

# 安装 客户端
bash status.sh -i -c
# or
bash status.sh -i -c protocol://username:password@master:port
# eg:
bash status.sh -i -c grpc://h1:p1@127.0.0.1:9394
bash status.sh -i -c http://h1:p1@127.0.0.1:8080

# 更多用法：
❯ bash status.sh

help:
    -i,--install    安装 Status
        -i -s           安装 Server
        -i -c           安装 Client
        -i -c conf      自动安装 Client
    -up,--upgrade   升级 Status
        -up -s          升级 Server
        -up -c          升级 Client
        -up -a          升级 Server和Client
    -un,--uninstall  卸载 Status
        -un -s           卸载 Server
        -un -c           卸载 Client
        -un -a           卸载 Server and Client
    -rc,--reconfig      更改 Status 配置
        -rc          更改 Client 配置
        -rc conf         自动更改 Client配置
    -s,--server     管理 Status 运行状态
        -s {status|start|stop|restart}
    -c,--client     管理 Client 运行状态
        -c {status|start|stop|restart}
    -b,--bakup      备份 Status
        -b -s          备份 Server
        -b -c          备份 Client
        -b -a          备份 Server and Client
    -rs,--restore    恢复 Status
        -rs -s          恢复 Server
        -rs -c          恢复 Client
        -rs -a          恢复 Server and Client
    -h,--help       查看帮助
若无法访问 Github:
    CN=true bash status.sh args
```

</details>

## 3. 服务端说明

### 3.1 配置文件 `config.toml`

最少需要修改的配置：

```toml
# 管理后台账号；admin_pass 留空会随机生成，并打印在启动日志里
jwt_secret = ""   # 使用 openssl rand -base64 16 生成，留空则每次重启都要重新登录
admin_user = "admin"
admin_pass = ""
# 每台被监控的主机一条，密码请改成随机值
hosts = [
  {name = "h1", password = "p1", alias = "n1", location = "us"},
]
```

<details>
  <summary>完整配置说明</summary>

```toml
# 侦听地址, ipv6 使用 [::]:9394
grpc_addr = "0.0.0.0:9394"
http_addr = "0.0.0.0:8080"
# 默认30s无上报判定下线
offline_threshold = 30

# 管理员账号,不设置默认随机生成，用于登录管理后台 /admin
jwt_secret = "" # 使用 openssl rand -base64 16 生成
admin_user = ""
admin_pass = ""
# 管理后台 passkey 登录，填后台的 https 访问地址，留空不启用
passkey_origin = ""

# hosts 跟 hosts_group 两种配置模式任挑一种配置即可
# name 主机唯一标识，不可重复，alias 为展示名
# notify = false 单独禁止单台机器的告警，一般针对网络差，频繁上下线
# monthstart = 1 没启用vnstat时，表示月流量从每月哪天开始统计
# disabled = true 单机禁用
# location 支持国旗 emoji https://emojixd.com/group/flags
# 或国家缩写，如 cn us 等等，所有国家见目录 web/static/flags
# 自定义标签 labels = "os=centos;ndd=2022/11/25;spec=2C/4G/60G;"
# os 标签可选，不填则使用上报数据，ndd(next due date) 下次续费时间, spec 为主机规格
# os 可用值 centos debian ubuntu alpine pi arch windows linux
hosts = [
  {name = "h1", password = "p1", alias = "n1", location = "🏠", type = "kvm", labels = "os=arch;ndd=2022/11/25;spec=2C/4G/60G;"},
  {name = "h2", password = "p2", alias = "n2", location = "🏢", type = "kvm", disabled = false},
  {name = "h3", password = "p3", alias = "n3", location = "🏡", type = "kvm", monthstart = 1},
  {name = "h4", password = "p4", alias = "n4", location = "cn", type = "kvm", notify = true, labels = "ndd=2022/11/25;spec=2C/4G/60G;"},
]

# 动态注册模式，不再需要针对每一个主机做单独配置
# gid 为模板组id, 动态注册唯一标识，不可重复
hosts_group = [
  # 可以按国家地区或用途来做分组
  {gid = "g1", password = "pp", location = "🏠", type = "kvm", notify = true},
  {gid = "g2", password = "pp", location = "🏢", type = "kvm", notify = true},
  # 例如不发送通知可以单独做一组
  {gid = "silent", password = "pp", location = "🏡", type = "kvm", notify = false},
]
# 动态注册模式下，无效数据清理间隔，默认 30s
group_gc = 30

# 不开启告警，可忽略后面配置，或者删除不需要的通知方式
# 告警间隔默认为30s
notify_interval = 30
# https://core.telegram.org/bots/api
# https://jinja.palletsprojects.com/en/3.0.x/templates/#if
[tgbot]
# 开关 true 打开
enabled = false
bot_token = "<tg bot token>"
chat_id = "<chat id>"
# host 可用字段见 payload.rs 文件 HostStat 结构, {{host.xxx}} 为占位变量
# 例如 host.name 可替换为 host.alias，大家根据自己的喜好来编写通知消息
# {{ip_info.query}} 主机 ip,  {{sys_info.host_name}} 主机 hostname
title = "❗<b>Server Status</b>"
online_tpl =  "{{config.title}} \n😆 {{host.location}} {{host.name}} 主机恢复上线啦"
offline_tpl = "{{config.title}} \n😱 {{host.location}} {{host.name}} 主机已经掉线啦"
# custom 模板置空则停用自定义告警，只保留上下线通知
custom_tpl = """
{% if host.memory_used / host.memory_total > 0.5  %}
<pre>😲 {{host.name}} 主机内存使用率超50%, 当前{{ (100 * host.memory_used / host.memory_total) | round }}%  </pre>
{% endif %}

{% if host.hdd_used / host.hdd_total  > 0.5  %}
<pre>😲 {{host.name}} 主机硬盘使用率超50%, 当前{{ (100 * host.hdd_used / host.hdd_total) | round }}% </pre>
{% endif %}
"""

# wechat, email, webhook 等其它通知方式 配置详细见 config.toml
```

</details>

### 3.2 服务端运行
```bash
# systemd 方式， 参照 scripts/one-touch.sh 脚本 (推荐)

# 💪 手动方式
# help
./stat_server -h
# 手动运行
./stat_server -c config.toml
# 或
RUST_BACKTRACE=1 RUST_LOG=trace ./stat_server -c config.toml

# 测试配置文件是否有效
./stat_server -c config.toml -t
# 根据配置发送测试消息，验证通知是否生效
./stat_server -c config.toml --notify-test
```

### 3.3 管理后台与 Passkey

- 地址 `http://<你的IP>:8080/admin`，使用 `admin_user` / `admin_pass` 登录，可查看节点技术参数和地图
- 配置 `passkey_origin = "https://<你的域名>"` 后可注册并使用 Passkey 登录，必须是 https + 域名，已注册的公钥保存在 `passkeys.json`
- 公网访问建议在 8080 前面套 https（nginx、Caddy 或 Cloudflare Tunnel）

## 4. 客户端说明

```bash
# 推荐使用 2.2 的一键安装；手动运行：
./stat_client -a "http://127.0.0.1:8080/report" -u h1 -p p1
# 或
./stat_client -a "grpc://127.0.0.1:9394" -u h1 -p p1
# 不同的主机可以运行相同的命令注册到同一组
./stat_client -a "http://127.0.0.1:8080/report" -g g1 -p pp --alias "$(hostname)"
# 全部参数
./stat_client -h
```

<details>
  <summary>常用参数说明</summary>

所有参数都可以用环境变量设置（如 `SSR_ADDR`、`SSR_USER`、`SSR_PASS`、`SSR_GID`），systemd 中用 `EnvironmentFile=` 可以避免密码出现在进程列表里。

```bash
-a, --addr          # 上报地址，http 需要带 /report，grpc 形如 grpc://host:9394
-u, --user / -p, --pass   # 主机名和密码，对应 config.toml 的 hosts
-g, --gid / --alias # 分组动态注册的组 id 和展示名
-n, --vnstat        # 使用 vnstat 统计月流量；--vnstat-mr 指定每月起始日 1-28
--interval          # 上报间隔（秒），默认 1
-w, --weight        # 排序加分，微调让主机靠前显示
-t, --type / --location  # 主机类型、位置
--ip-info           # 显示本机ip信息后立即退出
--ip-source         # ip 信息源，ip-api.com / ip.sb / ipapi.co / myip.la / internetdata.io
--sys-info          # 显示本机系统信息后立即退出
--disable-extra     # 不上报系统信息和IP信息
--disable-ping      # 停用三网延时和丢包率探测，--cm/--ct/--cu 可自定义探测地址
--disable-tupd      # 不上报 tcp/udp/进程数/线程数
--disable-notify    # 此主机不发告警
-i, --iface         # 非空时，只统计指定网口
-e, --exclude-iface # 排除指定网口，默认排除 "lo,docker,vnet,veth,vmbr,kube,br-"
-6, --ipv6          # 仅 ipv6；-o, --online 手动指定在线类型 1:ipv4 2:ipv6 3:both
--mtls / --tls-dir  # gRPC mTLS 及证书目录
--proxy / --no-proxy      # 上报使用的代理
-d, --debug         # 调试输出
```
</details>

<details>
  <summary>系统版本&架构</summary>

|  OS            | Release  |
|  ----          | ----     |
| Linux x86_64   | x86_64-unknown-linux-musl |
| Linux arm64    | aarch64-unknown-linux-musl |
| MacOS x86_64   | x86_64-apple-darwin |
| MacOS arm64    | aarch64-apple-darwin |
| Windows x86_64 | x86_64-pc-windows-msvc |
| Raspberry Pi   | armv7-unknown-linux-musleabihf |
| Android 64bit  | aarch64-linux-android |
| Android 32bit  | armv7-linux-androideabi |

</details>

<details>
  <summary> Python 版 Client 说明（Rust 版无法运行时使用）</summary>

```bash
# Python 版本 Client 依赖安装
## Centos
yum -y install epel-release
yum -y install python3-pip gcc python3-devel
python3 -m pip install psutil requests py-cpuinfo

## Ubuntu/Debian
apt -y install python3-pip
python3 -m pip install psutil requests py-cpuinfo

## Alpine linux
apk add wget python3 py3-pip gcc python3-dev musl-dev linux-headers
apk add procps iproute2 coreutils
python3 -m pip install psutil requests py-cpuinfo

wget -qO stat_client.py 'https://raw.githubusercontent.com/zdz/ServerStatus-Rust/master/client/stat_client.py'

## Windows
# 安装 python 3.10 版本，并设置环境变量
# 命令行执行 pip install psutil requests
# 下载 https://raw.githubusercontent.com/zdz/ServerStatus-Rust/master/client/stat_client.py
pip install psutil requests py-cpuinfo

python3 stat_client.py -h
python3 stat_client.py -a "http://127.0.0.1:8080/report" -u h1 -p p1
# --interval 指定数据上报间隔（秒），默认 1
python3 stat_client.py -a "http://127.0.0.1:8080/report" -u h1 -p p1 --interval 3
```
</details>

## 5. 运维与升级

```bash
# 状态与日志
systemctl status stat_server stat_client
journalctl -u stat_server -f
# 查看主机上报情况
curl -s http://127.0.0.1:8080/json/stats.json
```

- 升级服务端：先备份 `config.toml`、`stats.json`、`passkeys.json`，只替换 `stat_server` 二进制后重启；不要在已配置好的机器上重跑 `one-touch.sh`：它会保留 `config.toml`，但会用示例覆盖 `stat_server`、`stat_client` 两个 unit，客户端会变回示例的 `h1`、上报到 `127.0.0.1:8080`
- 升级客户端：重新执行 2.2 的一键安装命令，或替换 `stat_client` 后重启
- 服务以 `ssr` 用户运行：从旧版本（root 运行）升级后如遇 `Permission denied`，执行 `chown -R ssr:ssr /opt/ServerStatus`；`log_dir`、`tls_dir` 在 `/opt/ServerStatus` 之外的，需要自行 `chown` 并在 unit 中加 `ReadWritePaths=`

## 6. 开启 `vnstat` 支持
[vnstat](https://zh.wikipedia.org/wiki/VnStat) 是Linux下一个流量统计工具，开启 `vnstat` 后，`server` 完全依赖客户机的 `vnstat` 数据来显示月流量和总流量，优点是重启不丢流量数据。

<details>
  <summary>开启 vnstat 设置</summary>

```bash
# 在client端安装 vnstat
## Centos
sudo yum install epel-release -y
sudo yum install -y vnstat
## Ubuntu/Debian
sudo apt install -y vnstat

# 修改 /etc/vnstat.conf
# BandwidthDetection 0
# MaxBandwidth 0
# 默认不是 eth0 网口的需要置空 Interface 来自动选择网口
# 没报错一般不需要改
# Interface ""
systemctl restart vnstat

# 确保 version >= 2.6
vnstat --version
# 测试查看月流量 (刚安装可能需等一小段时间来采集数据)
vnstat -m
vnstat --json m

# client 使用 -n 参数开启 vnstat 统计
./stat_client -a "grpc://127.0.0.1:9394" -u h1 -p p1 -n
# 或
python3 stat_client.py -a "http://127.0.0.1:8080/report" -u h1 -p p1 -n
```
</details>

## 7. FAQ

<details>
  <summary>如何使用自定义主题</summary>

更简单的方式 👉 [#37](https://github.com/zdz/ServerStatus-Rust/discussions/37)

```nginx
server {
  # ssl, domain 等其它 nginx 配置

  # 自动反代所有请求
  location @proxy {
    proxy_set_header Host              $host;
    proxy_set_header X-Real-IP         $remote_addr;
    proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-Host  $host;
    proxy_set_header X-Forwarded-Port  $server_port;
		proxy_set_header Upgrade $http_upgrade;
		proxy_set_header Connection $http_connection;

    proxy_pass http://127.0.0.1:8080;
  }

  # 如果主题存在相关文件则使用，否则回退到上游
  location / {
    root   /opt/ServerStatus/web; # 你自己修改的主题目录
    index  index.html index.htm;
    try_files $uri $uri/ @proxy;
  }
}
```
</details>

<details>
  <summary>如何源码编译</summary>

```bash
# 按提示安装 rust 编译器
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
# 编译依赖 cmake 和 C++ 编译器（protobuf）
apt install -y git cmake g++   # 或 yum install -y git cmake gcc-c++
git clone https://github.com/zdz/ServerStatus-Rust.git
cd ServerStatus-Rust
cargo build --release
# 编译好的文件目录 target/release

# 修改了前端 ui/ 后，重新生成服务端内嵌的 web/
cd ui && npm ci && npm run build
```
</details>

<details>
  <summary>如何自定义 ping 地址</summary>

```bash
# 例如自定义移动探测地址，用 --cm 指定地址
./stat_client -a "grpc://127.0.0.1:9394" -u h1 -p p1 --cm=gd-cm-v4.ip.zstaticcdn.com:80

# 电信联通参数可以使用 -h 命令查看
./stat_client -h
OPTIONS:
    --cm <CM_ADDR>    China Mobile probe addr [default: gd-cm-v4.ip.zstaticcdn.com:80]
    --ct <CT_ADDR>    China Telecom probe addr [default: gd-ct-v4.ip.zstaticcdn.com:80]
    --cu <CU_ADDR>    China Unicom probe addr [default: gd-cu-v4.ip.zstaticcdn.com:80]
```
</details>

<details>
  <summary>关于这个轮子</summary>

  之前一直在使用 `Prometheus` + `Grafana` + `Alertmanager` + `node_exporter` 做VPS监控，这也是业界比较成熟的监控方案，用过一段时间后，发现非生产环境，很多监控指标都用不上，运维成本有点大。
  而 `ServerStatus` 很好，足够简单和轻量，一眼可以看尽所有小机机，只是 `c++` 版本很久没迭代过，自己的一些需求在原版上不是很好修改，如自带 `tcp` 上报对跨区机器不是很友好，也不方便对上报的链路做优化 等等。这是学习 `Rust` 练手的小项目，所以不会增加复杂功能，保持小而美，简单部署，配合 [Uptime Kuma](https://github.com/louislam/uptime-kuma) 基本上可以满足个人大部分监控需求。

</details>

<details>
  <summary>相关项目</summary>

- https://github.com/BotoX/ServerStatus
- https://github.com/cppla/ServerStatus
- https://github.com/mojeda/ServerStatus
- https://github.com/cokemine/ServerStatus-Hotaru
- https://github.com/ToyoDAdoubiBackup/ServerStatus-Toyo

</details>

## 8. 最后

    很高兴我的代码能跑在你的服务器上，如果对你有帮助的话，欢迎留下你的 star ⭐ 支持一下
