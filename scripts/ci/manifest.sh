#!/bin/sh
# Combine the per-architecture images pushed by kaniko.sh into the multi-arch
# release tags, matching what .drone.manifest.tmpl published:
#   1.8.3-linux-{amd64,arm64} -> 1.8.3, plus latest, 1.8, 1
# Woodpecker traces command lines; keep credential expansion inside this script.
set +x
set -eu

repo=docker.io/idoge/stat_server
platforms=linux/amd64,linux/arm64/v8
repo_dir=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
. "$repo_dir/scripts/ci/registry-auth.sh"

tags=$(release_tags)
version=$(printf '%s\n' "$tags" | head -n 1)
extra=$(printf '%s\n' "$tags" | tail -n +2 | tr '\n' ',' | sed 's/,$//')
if is_stable_release; then
    extra=latest${extra:+,$extra}
fi
set -- --target "$repo:$version"
if [ -n "$extra" ]; then
    set -- "$@" --tags "$extra"
fi

config_dir=$(mktemp -d)
write_registry_auth "$config_dir"
trap 'rm -rf "$config_dir"' EXIT

"${MANIFEST_TOOL:-manifest-tool}" --docker-cfg "$config_dir" push from-args \
    --platforms "$platforms" \
    --template "$repo:$version-OS-ARCH" \
    "$@"
