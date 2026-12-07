FROM oven/bun:1-debian
RUN apt-get update -q && apt-get install -yq git python3 curl ca-certificates ripgrep >/dev/null
COPY --from=ghcr.io/astral-sh/uv:latest /uv /usr/local/bin/uv
RUN uv tool install --python 3.12 freehand-ai==0.1.3 && ln -s /root/.local/bin/freehand /usr/local/bin/freehand
WORKDIR /task
