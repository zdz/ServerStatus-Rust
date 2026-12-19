FROM rust:1.100-alpine AS builder

WORKDIR /app
COPY ./ /app

# linux-headers: protobuf-src builds abseil, which includes <linux/futex.h>
# ca-certificates: copied into the scratch image below for HTTPS notifications
RUN apk add --no-cache musl-dev linux-headers git cmake make g++ ca-certificates
RUN cargo build --release --locked --bin stat_server
RUN strip /app/target/release/stat_server

FROM scratch AS production
LABEL maintainer="doge.py@gmail.com" \
    description="A simple server monitoring tool"

COPY --from=builder /app/config.toml /config.toml
# HTTPS (Telegram, WeChat, webhook) verifies servers against the system CA
# store, and scratch has none.
COPY --from=builder /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt
COPY --from=builder /app/target/release/stat_server /stat_server

WORKDIR /
EXPOSE 8080 9394

CMD ["/stat_server", "-c", "/config.toml"]
