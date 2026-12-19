#!/bin/sh
# Build the stat_server image with Kaniko for one architecture.
# Woodpecker traces command lines; keep credential expansion inside this script.
set +x
set -eu

usage='Usage: kaniko.sh verify|publish|release amd64|arm64'
mode=${1:?$usage}
arch=${2:?$usage}
case "$arch" in
    amd64|arm64) ;;
    *) echo "Unsupported architecture: $arch" >&2; exit 2 ;;
esac

repo=index.docker.io/idoge/stat_server
repo_dir=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
kaniko_dir=${KANIKO_DIR:-/kaniko}
. "$repo_dir/scripts/ci/registry-auth.sh"

# Kaniko does not emulate other CPUs: run this on an agent of the same
# architecture. --custom-platform makes a mismatch fail instead of silently
# publishing the agent's architecture under the wrong tag.
set -- \
    --context "dir://$repo_dir" \
    --dockerfile "$repo_dir/Dockerfile" \
    --target production \
    --skip-unused-stages \
    --custom-platform "linux/$arch" \
    --cache=false \
    --no-push-cache \
    --push-retry 3

# Same per-architecture tags Drone's auto_tag + auto_tag_suffix produced;
# manifest.sh combines them into the multi-arch tags.
case "$mode" in
    verify)
        set -- "$@" --no-push
        ;;
    publish)
        set -- "$@" --destination "$repo:linux-$arch"
        ;;
    release)
        tags=$(release_tags)
        for tag in $tags; do
            set -- "$@" --destination "$repo:$tag-linux-$arch"
        done
        ;;
    *) echo "Unsupported mode: $mode" >&2; exit 2 ;;
esac

if [ "$mode" != verify ]; then
    export DOCKER_CONFIG="$kaniko_dir/.docker"
    write_registry_auth "$DOCKER_CONFIG"
fi

"$kaniko_dir/executor" "$@"
