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
COPY . .
RUN turbo prune realtime --docker

FROM base AS release
ENV NODE_OPTIONS="--max-old-space-size=4096"

COPY apps/realtime/docker/rootfs/ /

COPY --from=pre --chown=node:node /app/out/json/ .
RUN --mount=type=cache,target=/pnpm/store \
  pnpm install --frozen-lockfile

COPY --from=pre --chown=node:node /app/out/full/ .
RUN chmod 0755 /usr/local/bin/docker-entrypoint.sh \
  && mkdir -p /pnpm /home/node \
  && chown -R node:node /app /pnpm /home/node

USER node
ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
EXPOSE 1999
