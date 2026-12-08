#!/usr/bin/env node
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { resolve } from "node:path"
import { fileURLToPath } from "node:url"

const [environmentFile, outputDirectory] = process.argv.slice(2)
if (!(environmentFile && outputDirectory) || process.argv.length !== 4) {
  process.stderr.write(
    "Usage: node scripts/freefunnel/lock-images.mjs <instance-env-file> <new-release-directory>\n",
  )
  process.exit(1)
}

const root = fileURLToPath(new URL("../../", import.meta.url))
const composeFile = resolve(root, "deploy/freefunnel/compose.yml")
const run = (args) =>
  execFileSync("docker", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  })
const hash = (value) => createHash("sha256").update(value).digest("hex")

try {
  const config = JSON.parse(
    run([
      "compose",
      "--env-file",
      resolve(environmentFile),
      "-f",
      composeFile,
      "--profile",
      "workers",
      "--profile",
      "maintenance",
      "config",
      "--format",
      "json",
    ]),
  )
  const services = {}
  const images = []
  for (const [service, spec] of Object.entries(config.services)) {
    const image = JSON.parse(run(["image", "inspect", spec.image]))[0]
    services[service] = { image: image.Id, pull_policy: "never" }
    images.push({
      service,
      reference: spec.image,
      id: image.Id,
      architecture: image.Architecture,
      repositoryDigests: image.RepoDigests ?? [],
    })
  }
  const metadata = {
    createdAt: new Date().toISOString(),
    purpose: "Local development candidate; not a public FreeFunnel release",
    sourceCommit: execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: root,
      encoding: "utf8",
    }).trim(),
    dirtySource: Boolean(
      execFileSync("git", ["status", "--porcelain"], {
        cwd: root,
        encoding: "utf8",
      }).trim(),
    ),
    composeSha256: hash(await readFile(composeFile)),
    pnpmLockSha256: hash(await readFile(resolve(root, "pnpm-lock.yaml"))),
    nodeVersion: (await readFile(resolve(root, ".nvmrc"), "utf8")).trim(),
    images,
  }
  const destination = resolve(outputDirectory)
  await mkdir(destination, { mode: 0o700 })
  await writeFile(
    resolve(destination, "images.lock.json"),
    `${JSON.stringify({ services }, null, 2)}\n`,
    { flag: "wx" },
  )
  await writeFile(
    resolve(destination, "release.json"),
    `${JSON.stringify(metadata, null, 2)}\n`,
    { flag: "wx" },
  )
  process.stdout.write(
    `Locked ${images.length} service references in ${destination}. No credentials were exported.\n`,
  )
} catch {
  process.stderr.write(
    "Could not lock the candidate. Build/pull every image first and choose a new output directory. No credentials were printed.\n",
  )
  process.exitCode = 1
}
