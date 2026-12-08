# syntax=docker/dockerfile:1
ARG NODE_IMAGE=node:24.20.0-trixie-slim@sha256:50c3b2f6988dfc307b86e5301d69611af31f4789bdf232863b07d3b02fe55ae0
FROM ${NODE_IMAGE} AS base

ENV PNPM_HOME="/pnpm"
ENV COREPACK_HOME="/pnpm/corepack"
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT="0"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable

WORKDIR /app
COPY LICENSE ./LICENSE

# Install dependencies only when needed
FROM base AS pre
RUN npm install -g turbo@2.10.4

# Generate a partial monorepo for a target package
WORKDIR /app
COPY . .
RUN turbo prune freefunnel-mcp --docker

FROM base AS deps
ENV NODE_OPTIONS="--max-old-space-size=4096"

WORKDIR /app
COPY --from=pre /app/out/json/ .
# COPY --from=pre /app/.env .env
RUN --mount=type=cache,target=/pnpm/store \
  pnpm install --frozen-lockfile

COPY --from=pre /app/out/full/ .
RUN pnpm turbo run build --filter=freefunnel-mcp

FROM base AS release
COPY apps/mcp-server/docker/rootfs/ /

COPY --from=deps --chown=node:node /app/apps/mcp-server/dist /app/apps/mcp-server/dist
RUN chmod 0755 /usr/local/bin/docker-entrypoint.sh \
  && mkdir -p /home/node \
  && chown -R node:node /app /home/node

USER node
ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
EXPOSE 3333
