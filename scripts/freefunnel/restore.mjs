#!/usr/bin/env node
import { execFileSync, spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { closeSync, openSync } from "node:fs"
import { readFile } from "node:fs/promises"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const args = process.argv.slice(2)
const holdPending = args.includes("--hold-pending")
const positional = args.filter((a) => !a.startsWith("--"))

if (positional.length !== 2) {
  process.stderr.write(
    "Usage: node scripts/freefunnel/restore.mjs <instance-.env> <backup-directory> [--hold-pending]\n",
  )
  process.exit(1)
}

const [envPathArg, backupDirArg] = positional
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..")
const composeFile = resolve(repoRoot, "deploy/freefunnel/compose.yml")
const envFile = resolve(envPathArg)
const backupDir = resolve(backupDirArg)

const NEWLINE_RE = /\r?\n/
const SQL_FAILURE_LINE_RE = /\b(ERROR|FATAL|PANIC):/i
const BENIGN_PG_RESTORE_ERROR_RE =
  /extension "timescaledb" already exists|schema "public" already exists|comment on extension timescaledb/i

function parseEnv(content) {
  const out = {}
  for (const rawLine of content.split(NEWLINE_RE)) {
    const line = rawLine.trim()
    if (!line || line.startsWith("#")) {
      continue
    }
    const eqIdx = line.indexOf("=")
    if (eqIdx === -1) {
      continue
    }
    out[line.slice(0, eqIdx)] = line.slice(eqIdx + 1)
  }
  return out
}

const env = parseEnv(await readFile(envFile, "utf8"))
const manifest = JSON.parse(
  await readFile(resolve(backupDir, "manifest.json"), "utf8"),
)

const currentKeyHash = createHash("sha256")
  .update(env.ENCRYPTION_KEY ?? "")
  .digest("hex")

if (currentKeyHash !== manifest.encryptionKeySha256) {
  process.stderr.write(
    "Refusing restore: target .env ENCRYPTION_KEY does not match backup manifest! Copy .env.backup first so channel credentials remain decryptable.\n",
  )
  process.exit(1)
}

const compose = (...subArgs) =>
  execFileSync(
    "docker",
    ["compose", "--env-file", envFile, "-f", composeFile, ...subArgs],
    { stdio: "inherit" },
  )

// 1. Stop gateway, mcp-server, workers, and app containers before touching DB/Redis/S3
compose(
  "--profile",
  "workers",
  "stop",
  "gateway",
  "mcp-server",
  "worker",
  "builder",
  "realtime",
)
compose("up", "-d", "postgres", "redis", "filesystem")

// 2. Flush stale BullMQ jobs in Redis so restore never fires orphaned duplicate jobs
execFileSync(
  "docker",
  [
    "compose",
    "--env-file",
    envFile,
    "-f",
    composeFile,
    "exec",
    "-T",
    "redis",
    "redis-cli",
    "FLUSHALL",
  ],
  { stdio: "inherit" },
)

// 3. Recreate clean TimescaleDB database and restore dump using official timescaledb_pre_restore / post_restore
const dbIdent = `"${env.POSTGRES_DB.replaceAll('"', '""')}"`
execFileSync(
  "docker",
  [
    "compose",
    "--env-file",
    envFile,
    "-f",
    composeFile,
    "exec",
    "-T",
    "postgres",
    "psql",
    "-U",
    env.POSTGRES_USER,
    "-d",
    "postgres",
    "-c",
    `DROP DATABASE IF EXISTS ${dbIdent} WITH (FORCE);`,
    "-c",
    `CREATE DATABASE ${dbIdent};`,
  ],
  { stdio: "inherit" },
)

execFileSync(
  "docker",
  [
    "compose",
    "--env-file",
    envFile,
    "-f",
    composeFile,
    "exec",
    "-T",
    "postgres",
    "psql",
    "-U",
    env.POSTGRES_USER,
    "-d",
    env.POSTGRES_DB,
    "-c",
    "CREATE EXTENSION IF NOT EXISTS timescaledb; SELECT timescaledb_pre_restore();",
  ],
  { stdio: "inherit" },
)

const dumpFd = openSync(resolve(backupDir, "postgres.dump"), "r")
let pgRestoreResult
try {
  pgRestoreResult = spawnSync(
    "docker",
    [
      "compose",
      "--env-file",
      envFile,
      "-f",
      composeFile,
      "exec",
      "-T",
      "postgres",
      "pg_restore",
      "--no-owner",
      "--no-privileges",
      "-U",
      env.POSTGRES_USER,
      "-d",
      env.POSTGRES_DB,
    ],
    {
      stdio: [dumpFd, "inherit", "pipe"],
      encoding: "utf8",
      maxBuffer: 16 * 1024 * 1024,
    },
  )
} finally {
  closeSync(dumpFd)
}

if (pgRestoreResult.stderr) {
  process.stderr.write(pgRestoreResult.stderr)
}
if (pgRestoreResult.error) {
  throw pgRestoreResult.error
}
if (pgRestoreResult.status !== 0) {
  const errorLines = (pgRestoreResult.stderr ?? "")
    .split(NEWLINE_RE)
    .filter((line) => SQL_FAILURE_LINE_RE.test(line))
  const fatalErrors = errorLines.filter(
    (line) => !BENIGN_PG_RESTORE_ERROR_RE.test(line),
  )
  // pg_restore exits 1 when CREATE EXTENSION timescaledb emits "already exists"
  // on a pre-created TimescaleDB database; any status > 1 or non-benign ERROR fails.
  if (
    pgRestoreResult.status !== 1 ||
    errorLines.length === 0 ||
    fatalErrors.length > 0
  ) {
    process.stderr.write(
      `pg_restore failed with exit status ${pgRestoreResult.status ?? "signal"}.\n`,
    )
    process.exit(pgRestoreResult.status ?? 1)
  }
}

execFileSync(
  "docker",
  [
    "compose",
    "--env-file",
    envFile,
    "-f",
    composeFile,
    "exec",
    "-T",
    "postgres",
    "psql",
    "-U",
    env.POSTGRES_USER,
    "-d",
    env.POSTGRES_DB,
    "-c",
    "SELECT timescaledb_post_restore();",
  ],
  { stdio: "inherit" },
)

if (holdPending) {
  execFileSync(
    "docker",
    [
      "compose",
      "--env-file",
      envFile,
      "-f",
      composeFile,
      "exec",
      "-T",
      "postgres",
      "psql",
      "-U",
      env.POSTGRES_USER,
      "-d",
      env.POSTGRES_DB,
      "-c",
      `UPDATE "WebinarEnrollment" SET status = 'paused' WHERE status = 'active';`,
    ],
    { stdio: "inherit" },
  )
}

// 4. Stream S3 filesystem archive directly from file descriptor
const storageFd = openSync(resolve(backupDir, "storage.tar.gz"), "r")
try {
  execFileSync(
    "docker",
    [
      "compose",
      "--env-file",
      envFile,
      "-f",
      composeFile,
      "exec",
      "-T",
      "filesystem",
      "tar",
      "-xzf",
      "-",
      "-C",
      "/data",
    ],
    { stdio: [storageFd, "inherit", "inherit"] },
  )
} finally {
  closeSync(storageFd)
}

// 5. Bring builder, realtime, mcp-server, and gateway back up (workers remain stopped until operator verifies or starts --profile workers)
compose("up", "-d", "builder", "realtime", "mcp-server", "gateway")
process.stdout.write(
  "Restore complete. Verify state in UI, then start workers with: docker compose --env-file <env> -f deploy/freefunnel/compose.yml --profile workers up -d\n",
)
