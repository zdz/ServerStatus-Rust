FROM rust:1.100-alpine AS builder

WORKDIR /app
COPY ./ /app

# linux-headers: protobuf-src builds abseil, which includes <linux/futex.h>
RUN apk add --no-cache musl-dev linux-headers git cmake make g++
RUN cargo build --release --bin stat_server
RUN strip /app/target/release/stat_server

FROM scratch AS production
LABEL maintainer="doge.py@gmail.com" \
    description="A simple server monitoring tool"

COPY --from=builder /app/config.toml /config.toml
COPY --from=builder /app/target/release/stat_server /stat_server

WORKDIR /
EXPOSE 8080 9394

CMD ["/stat_server", "-c", "/config.toml"]
