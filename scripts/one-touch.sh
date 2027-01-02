#!/bin/bash
set -ex

WORKSPACE=/opt/ServerStatus
mkdir -p ${WORKSPACE}

# 下载, arm 机器替换 x86_64 为 aarch64
OS_ARCH="x86_64"
latest_version=$(curl -m 10 -sL "https://api.github.com/repos/zdz/ServerStatus-Rust/releases/latest" | grep "tag_name" | head -n 1 | awk -F ":" '{print $2}' | sed 's/\"//g;s/,//g;s/ //g')
test -n "${latest_version}"

# 下载解压到临时目录，全部成功后再安装；失败时 set -e 直接退出，已安装的文件不动
STAGE=$(mktemp -d)
trap 'rm -rf "${STAGE}"' EXIT
for part in server client; do
    wget -qO "${STAGE}/${part}.zip" "https://github.com/zdz/ServerStatus-Rust/releases/download/${latest_version}/${part}-${OS_ARCH}-unknown-linux-musl.zip"
    unzip -o -q "${STAGE}/${part}.zip" -d "${STAGE}"
done
test -s "${STAGE}/stat_server" && test -s "${STAGE}/stat_client"

# 服务以非特权用户 ssr 运行。工作目录和其中的数据归 ssr（兼容以 root 跑过的旧安装），
# 程序和 unit 归 root
id -u ssr >/dev/null 2>&1 || useradd --system --user-group --no-create-home --shell "$(command -v nologin || echo /bin/false)" ssr
chown -R ssr:ssr ${WORKSPACE}
install -m 0755 "${STAGE}/stat_server" "${STAGE}/stat_client" ${WORKSPACE}/
# 已有配置不覆盖；但下面会用示例覆盖两个 unit，已配置好的机器不要重跑本脚本
[ -f ${WORKSPACE}/config.toml ] || install -o ssr -g ssr -m 0600 "${STAGE}/config.toml" ${WORKSPACE}/config.toml

# systemd service
install -o root -g root -m 0644 "${STAGE}/stat_server.service" /etc/systemd/system/stat_server.service
install -o root -g root -m 0644 "${STAGE}/stat_client.service" /etc/systemd/system/stat_client.service

systemctl daemon-reload

# 启动；已在运行（升级）时 restart 才会换成新的二进制和 unit
systemctl restart stat_server
systemctl restart stat_client

# 状态查看
systemctl status stat_server
systemctl status stat_client

# 使用以下命令开机自启
# systemctl enable stat_server
# systemctl enable stat_client

# 停止
# systemctl stop stat_server
# systemctl stop stat_client

# https://fedoraproject.org/wiki/Systemd/zh-cn
# https://docs.fedoraproject.org/en-US/quick-docs/understanding-and-administering-systemd/index.html

# 修改 /etc/systemd/system/stat_client.service 文件，将IP改为你服务器的IP或你的域名
