#!/usr/bin/env node
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { closeSync, openSync } from "node:fs"
import {
  chmod,
  copyFile,
  mkdir,
  readFile,
  stat,
  writeFile,
} from "node:fs/promises"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const [, , envPathArg, backupDirArg] = process.argv
if (!(envPathArg && backupDirArg) || process.argv.length !== 4) {
  process.stderr.write(
    "Usage: node scripts/freefunnel/backup.mjs <instance-.env> <backup-directory>\n",
  )
  process.exit(1)
}

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..")
const composeFile = resolve(repoRoot, "deploy/freefunnel/compose.yml")
const envFile = resolve(envPathArg)
const backupDir = resolve(backupDirArg)

const NEWLINE_RE = /\r?\n/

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

const envText = await readFile(envFile, "utf8")
const env = parseEnv(envText)
if (!(env.ENCRYPTION_KEY && env.POSTGRES_USER && env.POSTGRES_DB)) {
  process.stderr.write(
    "Invalid instance .env: missing ENCRYPTION_KEY or POSTGRES_*.\n",
  )
  process.exit(1)
}

await mkdir(backupDir, { recursive: true, mode: 0o700 })
await chmod(backupDir, 0o700)

// 1. Stream PostgreSQL dump directly to file descriptor (zero RAM buffering)
const dumpPath = resolve(backupDir, "postgres.dump")
const dumpFd = openSync(dumpPath, "w", 0o600)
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
      "postgres",
      "pg_dump",
      "--format=custom",
      "--no-owner",
      "--no-privileges",
      "-U",
      env.POSTGRES_USER,
      "-d",
      env.POSTGRES_DB,
    ],
    { stdio: ["ignore", dumpFd, "inherit"] },
  )
} finally {
  closeSync(dumpFd)
}
await chmod(dumpPath, 0o600)
const dumpStat = await stat(dumpPath)

// 2. Stream S3 filesystem archive directly to file descriptor (zero RAM buffering)
const storageArchivePath = resolve(backupDir, "storage.tar.gz")
const storageFd = openSync(storageArchivePath, "w", 0o600)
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
      "-czf",
      "-",
      "-C",
      "/data",
      ".",
    ],
    { stdio: ["ignore", storageFd, "inherit"] },
  )
} finally {
  closeSync(storageFd)
}
await chmod(storageArchivePath, 0o600)
const storageStat = await stat(storageArchivePath)

// 3. Copy .env with explicit 0600 permissions + write non-secret manifest with key fingerprint
const envBackupPath = resolve(backupDir, ".env.backup")
await copyFile(envFile, envBackupPath)
await chmod(envBackupPath, 0o600)

const encryptionKeySha256 = createHash("sha256")
  .update(env.ENCRYPTION_KEY)
  .digest("hex")

const manifest = {
  formatVersion: 1,
  createdAt: new Date().toISOString(),
  projectName: env.COMPOSE_PROJECT_NAME ?? "freefunnel",
  postgresDb: env.POSTGRES_DB,
  s3Bucket: env.S3_BUCKET ?? "freefunnel",
  encryptionKeySha256,
  dumpBytes: dumpStat.size,
  storageBytes: storageStat.size,
}

const manifestPath = resolve(backupDir, "manifest.json")
await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, {
  mode: 0o600,
})
await chmod(manifestPath, 0o600)

process.stdout.write(
  `Backup completed at ${backupDir} (DB: ${dumpStat.size} bytes, Storage: ${storageStat.size} bytes).\n`,
)
