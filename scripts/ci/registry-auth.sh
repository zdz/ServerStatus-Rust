# Shared by kaniko.sh and manifest.sh; source it, do not execute it.
# Writes a Docker Hub config.json into $1 (mode 0600), removes it on exit and
# drops the credentials from the environment before any tool is started.
write_registry_auth() {
    : "${DOCKER_USERNAME:?Missing docker_username secret}"
    : "${DOCKER_PASSWORD:?Missing docker_password secret}"
    umask 077
    mkdir -p "$1"
    registry_auth_file="$1/config.json"
    trap 'rm -f "$registry_auth_file"' EXIT
    trap 'exit 1' HUP INT TERM
    auth=$(printf '%s:%s' "$DOCKER_USERNAME" "$DOCKER_PASSWORD" | base64 | tr -d '\n')
    printf '{"auths":{"https://index.docker.io/v1/":{"auth":"%s"}}}\n' "$auth" > "$registry_auth_file"
    unset DOCKER_USERNAME DOCKER_PASSWORD auth
}

# Prints the image tags for a Git tag, one per line, the same way Drone's
# auto_tag did: "v1.8.3" -> "1.8.3 1.8 1"; anything that is not a plain
# semantic version (e.g. "v1.9.0-rc1") -> only the tag without its "v".
release_tags() {
    : "${CI_COMMIT_TAG:?Missing Git tag}"
    version=${CI_COMMIT_TAG#v}
    if ! printf '%s\n' "$version-linux-arm64" | grep -Eq '^[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,127}$'; then
        echo "Git tag produces an invalid Docker image tag" >&2
        return 2
    fi
    if printf '%s\n' "$version" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+$'; then
        major=${version%%.*}
        minor=${version#*.}
        minor=${minor%%.*}
        printf '%s\n%s\n%s\n' "$version" "$major.$minor" "$major"
    else
        printf '%s\n' "$version"
    fi
}

# True when the Git tag is a plain semantic version (gets the "latest" tag).
is_stable_release() {
    printf '%s\n' "${CI_COMMIT_TAG#v}" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+$'
}
