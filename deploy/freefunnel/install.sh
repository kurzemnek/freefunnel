#!/usr/bin/env bash
set -euo pipefail

# FreeFunnel — Agent-Native & 1-Command Self-Hosted Installer (MIT)
# Usage:
#   bash deploy/freefunnel/install.sh [instance-dir] [--domain https://bot.example.ru] [--port 3123] [--no-build] [--non-interactive] [--json]

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
COMPOSE_FILE="${REPO_ROOT}/deploy/freefunnel/compose.yml"

INSTANCE_DIR="${HOME}/freefunnel-instance"
PUBLIC_URL=""
PORT_OVERRIDE=""
NO_BUILD="false"
JSON_OUTPUT="false"

log_step() {
  if [[ "${JSON_OUTPUT}" == "true" ]]; then
    echo "$@" >&2
  else
    echo "$@"
  fi
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --domain|--url)
      PUBLIC_URL="${2:-}"
      shift 2
      ;;
    --port)
      PORT_OVERRIDE="${2:-}"
      shift 2
      ;;
    --no-build)
      NO_BUILD="true"
      shift
      ;;
    --non-interactive|-y)
      # Installer is non-interactive by default; accepted explicitly for AI coding agents
      shift
      ;;
    --json)
      JSON_OUTPUT="true"
      shift
      ;;
    -*)
      echo "Unknown option: $1" >&2
      exit 1
      ;;
    *)
      INSTANCE_DIR="$1"
      shift
      ;;
  esac
done

if [[ -n "${PORT_OVERRIDE}" ]]; then
  if [[ ! "${PORT_OVERRIDE}" =~ ^[0-9]{1,5}$ ]] || (( 10#${PORT_OVERRIDE} < 1 || 10#${PORT_OVERRIDE} > 65535 )); then
    echo "Invalid --port '${PORT_OVERRIDE}': must be an integer between 1 and 65535." >&2
    exit 1
  fi
fi

if [[ -n "${PUBLIC_URL}" && ! "${PUBLIC_URL}" =~ ^https?:// ]]; then
  PUBLIC_URL="https://${PUBLIC_URL}"
fi

if [[ -n "${PUBLIC_URL}" ]]; then
  CLEAN_URL="$(FF_RAW_URL="${PUBLIC_URL}" node -e '
    const raw = (process.env.FF_RAW_URL || "").trim();
    if (!raw || /[\s"'\''\r\n]/.test(raw)) {
      process.stderr.write("Invalid --domain/--url value.\n");
      process.exit(1);
    }
    let parsed;
    try {
      parsed = new URL(raw);
    } catch {
      process.stderr.write("Invalid --domain/--url URL.\n");
      process.exit(1);
    }
    if ((parsed.protocol !== "http:" && parsed.protocol !== "https:") || parsed.username || parsed.password) {
      process.stderr.write("Invalid --domain/--url protocol or credentials.\n");
      process.exit(1);
    }
    process.stdout.write(raw.replace(/\/+$/, ""));
  ')"
else
  CLEAN_URL=""
fi

mkdir -p "$(dirname "${INSTANCE_DIR}")"
ENV_FILE="${INSTANCE_DIR}/.env"

if [[ ! -f "${ENV_FILE}" ]]; then
  log_step "[1/5] Generating isolated instance credentials at ${ENV_FILE}..."
  node "${REPO_ROOT}/scripts/freefunnel/init.mjs" "${INSTANCE_DIR}" >&2
else
  log_step "[1/5] Reusing existing instance credentials at ${ENV_FILE}."
fi

if [[ -n "${PORT_OVERRIDE}" || -n "${CLEAN_URL}" ]]; then
  FF_ENV_FILE="${ENV_FILE}" \
  FF_PORT_OVERRIDE="${PORT_OVERRIDE}" \
  FF_CLEAN_URL="${CLEAN_URL}" \
  node -e '
    const fs = require("node:fs");
    const envFile = process.env.FF_ENV_FILE;
    const portOverride = process.env.FF_PORT_OVERRIDE || "";
    const cleanUrl = process.env.FF_CLEAN_URL || "";

    const updates = new Map();
    if (portOverride) {
      updates.set("BUILDER_PORT", portOverride);
      if (!cleanUrl) {
        updates.set("BUILDER_URL", `http://localhost:${portOverride}`);
        updates.set("ASSET_URL", `http://localhost:${portOverride}/storage/`);
      }
    }
    if (cleanUrl) {
      updates.set("BUILDER_URL", cleanUrl);
      updates.set("ASSET_URL", `${cleanUrl}/storage/`);
    }

    const lines = fs.readFileSync(envFile, "utf8").split(/\r?\n/);
    const seen = new Set();
    const rewritten = lines.map((line) => {
      const eq = line.indexOf("=");
      if (eq === -1 || line.trimStart().startsWith("#")) {
        return line;
      }
      const key = line.slice(0, eq);
      if (updates.has(key)) {
        seen.add(key);
        return `${key}=${updates.get(key)}`;
      }
      return line;
    });
    while (rewritten.length > 0 && rewritten[rewritten.length - 1] === "") {
      rewritten.pop();
    }
    for (const [key, value] of updates.entries()) {
      if (!seen.has(key)) {
        rewritten.push(`${key}=${value}`);
      }
    }
    fs.writeFileSync(envFile, `${rewritten.join("\n")}\n`, { mode: 0o600 });
    fs.chmodSync(envFile, 0o600);
  '
fi

if [[ "${NO_BUILD}" != "true" ]]; then
  log_step "[2/5] Building FreeFunnel application & MCP containers..."
  docker compose --env-file "${ENV_FILE}" -f "${COMPOSE_FILE}" --profile workers \
    build builder worker realtime javascript-executor mcp-server >&2
else
  log_step "[2/5] Skipping image build (--no-build)."
fi

log_step "[3/5] Starting PostgreSQL (TimescaleDB), Redis, and S3 storage..."
docker compose --env-file "${ENV_FILE}" -f "${COMPOSE_FILE}" \
  up -d postgres redis filesystem filesystem-init >&2

log_step "[4/5] Applying clean database migrations..."
docker compose --env-file "${ENV_FILE}" -f "${COMPOSE_FILE}" \
  --profile maintenance run --rm migrate >&2

log_step "[5/5] Starting Builder, Realtime, MCP Server, Gateway, and Workers..."
docker compose --env-file "${ENV_FILE}" -f "${COMPOSE_FILE}" \
  --profile workers up -d >&2

node "${REPO_ROOT}/scripts/freefunnel/doctor.mjs" "${ENV_FILE}" --workers >&2

FINAL_URL="$(grep '^BUILDER_URL=' "${ENV_FILE}" | cut -d= -f2-)"
FINAL_PORT="$(grep '^BUILDER_PORT=' "${ENV_FILE}" | cut -d= -f2-)"

if [[ "${JSON_OUTPUT}" == "true" ]]; then
  FF_ENV_FILE="${ENV_FILE}" FF_FINAL_URL="${FINAL_URL}" FF_FINAL_PORT="${FINAL_PORT}" node -e '
    const finalUrl = process.env.FF_FINAL_URL || "";
    process.stdout.write(`${JSON.stringify({
      status: "ready",
      instanceEnvFile: process.env.FF_ENV_FILE,
      builderUrl: finalUrl,
      localGatewayPort: process.env.FF_FINAL_PORT,
      signUpUrl: `${finalUrl}/auth/sign-up`,
      mcpStreamableHttpUrl: `${finalUrl}/mcp/messages`,
      mcpSseUrl: `${finalUrl}/mcp/sse`,
      openApiSpecUrl: `${finalUrl}/api/public-spec.json`,
      llmsTxtUrl: `${finalUrl}/llms.txt`,
    }, null, 2)}\n`);
  '
else
  echo ""
  echo "FreeFunnel is ready: ${FINAL_URL}"
  echo "1. Sign up first workspace owner (no SMTP required): ${FINAL_URL}/auth/sign-up"
  echo "2. Connect Claude Code / Cursor / Codex via MCP:    ${FINAL_URL}/mcp/messages"
  echo "3. Machine-readable guide for AI agents:            ${FINAL_URL}/llms.txt"
fi
