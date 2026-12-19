#!/bin/sh
# Build the stat_server image with Kaniko for one architecture and push the
# per-architecture release tags (<tag>-linux-<arch>). Runs on tag builds only.
# Woodpecker traces command lines; keep credential expansion inside this script.
set +x
set -eu

arch=${1:?Usage: kaniko.sh amd64|arm64}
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
for tag in $(release_tags); do
    set -- "$@" --destination "$repo:$tag-linux-$arch"
done

export DOCKER_CONFIG="$kaniko_dir/.docker"
write_registry_auth "$DOCKER_CONFIG"

"$kaniko_dir/executor" "$@"
