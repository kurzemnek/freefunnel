#!/usr/bin/env node
import { randomBytes } from "node:crypto"
import { mkdir, writeFile } from "node:fs/promises"
import { resolve } from "node:path"

const directory = process.argv[2]
if (!directory || process.argv.length !== 3) {
  process.stderr.write(
    "Usage: node scripts/freefunnel/init.mjs <instance-directory>\n",
  )
  process.exit(1)
}

const instanceDirectory = resolve(directory)
const secret = () => randomBytes(32).toString("hex")
const environment = {
  COMPOSE_PROJECT_NAME: `freefunnel-${randomBytes(4).toString("hex")}`,
  BUILDER_URL: "http://localhost:3123",
  BUILDER_PORT: "3123",
  REALTIME_PORT: "1999",
  ASSET_URL: "http://localhost:3123/storage/",
  S3_PORT: "9000",
  MAILHOG_PORT: "8025",
  POSTGRES_DB: "freefunnel",
  POSTGRES_USER: "freefunnel",
  POSTGRES_PASSWORD: secret(),
  BETTER_AUTH_SECRET: secret(),
  ENCRYPTION_KEY: secret(),
  REALTIME_API_KEY: secret(),
  REALTIME_BROADCAST_SECRET: secret(),
  JAVASCRIPT_EXECUTOR_TOKEN: secret(),
  S3_ACCESS_KEY_ID: `ff${randomBytes(10).toString("hex")}`,
  S3_SECRET_ACCESS_KEY: secret(),
  S3_BUCKET: "freefunnel",
  FF_AUTO_VERIFY_FIRST_OWNER: "true",
  FF_SINGLE_OWNER_MODE: "true",
  FF_REQUIRE_EMAIL_VERIFICATION: "false",
}

try {
  await mkdir(instanceDirectory, { recursive: true, mode: 0o700 })
  await writeFile(
    resolve(instanceDirectory, ".env"),
    `${Object.entries(environment)
      .map(([key, value]) => `${key}=${value}`)
      .join("\n")}\n`,
    { flag: "wx", mode: 0o600 },
  )
  process.stdout.write(
    `Created ${instanceDirectory}/.env; existing files are never overwritten.\n`,
  )
} catch (error) {
  process.stderr.write(
    error.code === "EEXIST"
      ? "Instance environment already exists; nothing was changed.\n"
      : "Could not create the instance environment.\n",
  )
  process.exitCode = 1
}
