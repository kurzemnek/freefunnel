#!/usr/bin/env node
import { execFileSync } from "node:child_process"
import { resolve } from "node:path"
import { fileURLToPath } from "node:url"

const environmentFile = process.argv[2]
const withWorkers = process.argv[3] === "--workers"
if (
  !environmentFile ||
  process.argv.length > 4 ||
  (process.argv[3] && !withWorkers)
) {
  process.stderr.write(
    "Usage: node scripts/freefunnel/doctor.mjs <instance-env-file> [--workers]\n",
  )
  process.exit(1)
}

const composeFile = fileURLToPath(
  new URL("../../deploy/freefunnel/compose.yml", import.meta.url),
)
const compose = [
  "compose",
  "--env-file",
  resolve(environmentFile),
  "-f",
  composeFile,
]
const required = [
  "postgres",
  "redis",
  "filesystem",
  "filesystem-init",
  "builder",
  "realtime",
  "gateway",
]
if (withWorkers) {
  required.push("worker", "javascript-executor")
}

try {
  // Never print the resolved configuration: it contains instance credentials.
  const config = JSON.parse(
    execFileSync(
      "docker",
      [...compose, "--profile", "workers", "config", "--format", "json"],
      { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
    ),
  )
  const output = execFileSync(
    "docker",
    [...compose, "ps", "--all", "--format", "json"],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  ).trim()
  const containers = output.startsWith("[")
    ? JSON.parse(output)
    : output
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line))
  const failures = []
  const statuses = required.map((service) => {
    const container = containers.find((item) => item.Service === service)
    const initialized = service === "filesystem-init"
    const healthy =
      container &&
      (initialized
        ? container.State === "exited" && container.ExitCode === 0
        : container.State === "running" &&
          (!config.services[service].healthcheck ||
            container.Health === "healthy"))
    if (!healthy) {
      failures.push(service)
    }
    return {
      service,
      ready: Boolean(healthy),
      state: container?.State ?? "missing",
      health: container?.Health ?? "",
    }
  })
  const unsafeStartup = ["builder", "worker", "realtime"].some((service) =>
    ["RUN_DB_MIGRATE", "RUN_DB_SEED"].some(
      (key) => config.services[service].environment[key] !== "false",
    ),
  )
  if (unsafeStartup) {
    failures.push("automatic-database-startup")
  }
  try {
    const response = await fetch(
      `${config.services.builder.environment.BETTER_AUTH_URL}/api/health`,
      { signal: AbortSignal.timeout(5000) },
    )
    const body = await response.json()
    if (
      !response.ok ||
      body.status !== "healthy" ||
      body.service !== "builder"
    ) {
      failures.push("builder-http")
    }
  } catch {
    failures.push("builder-http")
  }
  process.stdout.write(
    `${JSON.stringify({ ready: failures.length === 0, services: statuses, failures }, null, 2)}\n`,
  )
  if (failures.length) {
    process.exitCode = 1
  }
} catch {
  process.stderr.write(
    "Could not verify the instance. Check Docker, the environment path and the builder URL. Credentials were not printed.\n",
  )
  process.exitCode = 1
}
