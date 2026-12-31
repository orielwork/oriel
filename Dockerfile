FROM --platform=$BUILDPLATFORM oven/bun:1.5.0-slim AS bun

FROM --platform=$BUILDPLATFORM node:26.15-slim AS build
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 TURBO_TELEMETRY_DISABLED=1
# Node no longer ships corepack, which reads the pnpm version from package.json.
RUN npm install --global corepack@0.37.0 && corepack enable
WORKDIR /repo

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
RUN pnpm fetch

COPY . .
RUN pnpm install --frozen-lockfile --offline && pnpm turbo run build --filter=@oriel/server

# libSQL loads a native binary, so its package has to match the machine the image runs on and
# not the one building it. Choosing it here keeps the last stage free of RUN, which is what lets
# an arm64 image build on amd64 without emulation.
ARG TARGETARCH
RUN case "$TARGETARCH" in \
      amd64) cpu=x64 ;; \
      arm64) cpu=arm64 ;; \
      *) echo "unsupported architecture: $TARGETARCH" >&2; exit 1 ;; \
    esac \
  && pnpm --filter @oriel/server deploy --legacy --prod --os=linux --cpu="$cpu" --libc=glibc /out \
  && ls -d /out/node_modules/.pnpm/@libsql+linux-"$cpu"-gnu@* \
  && mkdir /data

FROM oven/bun:1.5.0-slim
# The base image sets a version of its own, which an image built from source would pass off as ours.
LABEL org.opencontainers.image.source="https://github.com/orielwork/oriel" \
      org.opencontainers.image.version="" \
      org.opencontainers.image.description="Self-hosted server and web client for capturing, planning and doing tasks" \
      org.opencontainers.image.licenses="AGPL-3.0-only"
ENV NODE_ENV=production ORIEL_HOST=0.0.0.0 ORIEL_PORT=8787 ORIEL_DATA_DIR=/data
WORKDIR /app
COPY --from=build /out/node_modules ./node_modules
COPY --from=build /repo/apps/server/dist ./dist
COPY --from=build --chown=bun:bun /data /data
USER bun
VOLUME /data
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD ["bun", "-e", "const r = await fetch(`http://127.0.0.1:${process.env.ORIEL_PORT}/v1/health`); process.exit(r.ok ? 0 : 1)"]
CMD ["bun", "dist/index.js"]
