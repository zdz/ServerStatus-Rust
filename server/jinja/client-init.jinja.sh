#!/bin/bash
# ServerStatus-Rust client init script

export SSR_PASS={{pass}}
export SSR_UID={{uid}}
export SSR_GID={{gid}}
export SSR_ALIAS={{alias}}
export SSR_SCHEME={{scheme}}
export SSR_DOMAIN={{domain}}
export SSR_SERVER_URL={{server_url}}
export SSR_VNSTAT={{vnstat}}
export SSR_WEIGHT={{weight}}
export SSR_PKG_VERSION={{pkg_version}}
export SSR_CLIENT_OPTS='{{client_opts}}'
export SSR_WORKSPACE={{workspace}}
export SSR_CN={{cn}}

Info="\033[32m[info]\033[0m"
Error="\033[31m[err]\033[0m"

# The client is installed as a systemd service: on a host without systemd
# (e.g. Alpine with OpenRC) stop before changing anything.
if ! command -v systemctl > /dev/null 2>&1; then
    printf "${Error} ssr-client-init: %s\n" "need 'systemctl' (command not found), this script only supports systemd" >&2
    exit 1
fi

mkdir -p ${SSR_WORKSPACE}
cd ${SSR_WORKSPACE}

if [ "${DBG}" = "1" ]; then
    set -x
fi

function say() {
    printf "${Info} ssr-client-init: %s\n" "$1"
}

function err() {
    printf "${Error} ssr-client-init: %s\n" "$1" >&2
    exit 1
}

function check_cmd() {
    command -v "$1" > /dev/null 2>&1
}

function need_cmd() {
    if ! check_cmd "$1"; then
        err "need '$1' (command not found)"
    fi
}

# check arch
function check_arch() {
    need_cmd uname

    case $(uname -m) in
        x86_64)
            arch=x86_64
        ;;
        aarch64 | aarch64_be | arm64 | armv8b | armv8l)
            arch=aarch64
        ;;
        *)
            err "暂不支持该系统架构"
            exit 1
        ;;
    esac

    say "os arch: ${arch}"
}

function install_deps() {
    say "checking dependencies"

    if [ "${SSR_VNSTAT}" == "true" ]; then
        cmd_deps=("unzip" "wget" "chmod" "vnstat")
    else
        cmd_deps=("unzip" "wget" "chmod")
    fi
    need_deps=""
    for i in "${!cmd_deps[@]}"; do
        cur_dep="${cmd_deps[$i]}"
        if [ ! -x "$(command -v $cur_dep 2>/dev/null)" ]; then
            say "$cur_dep 未安装"
            need_deps="$cur_dep ${need_deps}"
        fi
    done
    if [ "${need_deps}" ]; then
        say "start installing dependencies: ${need_deps}"

        if [ -x "$(command -v apk 2>/dev/null)" ]; then
            apk update > /dev/null 2>&1
            apk --no-cache add coreutils ${need_deps} > /dev/null 2>&1
        elif [ -x "$(command -v apt-get 2>/dev/null)" ]; then
            apt-get update -y > /dev/null 2>&1
            apt-get install -y  ${need_deps} > /dev/null 2>&1
        elif [ -x "$(command -v yum 2>/dev/null)" ]; then
            yum install -y  ${need_deps} > /dev/null 2>&1
        else
            err "未找到合适的包管理工具,请手动安装: ${need_deps}"
            exit 1
        fi
        for i in "${!cmd_deps[@]}"; do
            cur_dep="${cmd_deps[$i]}"
            if [ ! -x "$(command -v $cur_dep)" ]; then
                err "$cur_dep 未成功安装,请尝试手动安装!"
                exit 1
            fi
        done
    fi
}

function download_client() {
    need_cmd mktemp

    # Download and unpack into a temp dir; the installed client is only
    # replaced once that worked. Other files in the workspace (stat_server
    # may live there too) are left alone.
    SSR_STAGE=$(mktemp -d)
    trap 'rm -rf "${SSR_STAGE}"' EXIT
    local stage="${SSR_STAGE}"

    say "start download the stat_client"

    local url
    if [ "${SSR_CN}" = true ]; then
        say "using cn mirror: coding.net"
        url="https://d0ge-generic.pkg.coding.net/ServerStatus-Rust/releases/client-${arch}-unknown-linux-musl-v{{pkg_version}}.zip?version=v{{pkg_version}}"
    else
        url="https://github.com/zdz/ServerStatus-Rust/releases/download/v{{pkg_version}}/client-${arch}-unknown-linux-musl.zip"
    fi
    if ! wget -qO "${stage}/client.zip" "${url}" || ! unzip -o -q "${stage}/client.zip" -d "${stage}" || [ ! -s "${stage}/stat_client" ]; then
        err "download or unzip of stat_client failed, nothing was changed"
        exit 1
    fi
    say "download stat_client succ"

    say "try stop stat_client.service"
    systemctl stop stat_client > /dev/null 2>&1 || true

    install -m 0755 "${stage}/stat_client" "${SSR_WORKSPACE}/stat_client"
}

function install_client_service() {
    need_cmd cat
    need_cmd systemctl
    need_cmd sleep

    # stat_client runs as the unprivileged user ssr
    if ! id -u ssr > /dev/null 2>&1; then
        say "create user ssr"
        useradd --system --user-group --no-create-home --shell "$(command -v nologin || echo /bin/false)" ssr
    fi
    chown -R ssr:ssr ${SSR_WORKSPACE}

    # the report password lives in a root-only env file, not in ExecStart
    say "write ${SSR_WORKSPACE}/client.env"
    (umask 077 && printf 'SSR_PASS=%s\n' "${SSR_PASS}" > "${SSR_WORKSPACE}/client.env")
    chown root:root "${SSR_WORKSPACE}/client.env"
    chmod 600 "${SSR_WORKSPACE}/client.env"

    say "start install stat_client.service"

    # the unit stays root-owned
    umask 022
    cat > /etc/systemd/system/stat_client.service <<-EOF
[Unit]
Description=ServerStatus-Rust Client
After=network-online.target
Wants=network-online.target

[Service]
User=ssr
Group=ssr
Environment="RUST_BACKTRACE=1"
WorkingDirectory={{workspace}}
EnvironmentFile={{workspace}}/client.env
ExecStart={{workspace}}/stat_client {{unit_opts}}
ExecReload=/bin/kill -HUP \$MAINPID
Restart=on-failure
# group members keep their host id in the workspace
ReadWritePaths={{workspace}}
NoNewPrivileges=yes
CapabilityBoundingSet=
ProtectSystem=strict
ProtectHome=read-only
PrivateTmp=yes
PrivateDevices=yes
ProtectKernelTunables=yes
ProtectKernelModules=yes
ProtectKernelLogs=yes
ProtectControlGroups=yes
ProtectClock=yes
ProtectHostname=yes
RestrictNamespaces=yes
RestrictRealtime=yes
RestrictSUIDSGID=yes
LockPersonality=yes
MemoryDenyWriteExecute=yes
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX
SystemCallArchitectures=native
SystemCallFilter=@system-service
SystemCallFilter=~@privileged @resources
UMask=0077

[Install]
WantedBy=multi-user.target

EOF

    say "systemctl daemon-reload"
    systemctl daemon-reload
    say "start stat_client.service"
    systemctl start stat_client
    say "enable stat_client.service"
    systemctl enable stat_client

    sleep 2
    say "status stat_client.service"
    systemctl status stat_client

}

check_arch
install_deps
download_client
install_client_service
