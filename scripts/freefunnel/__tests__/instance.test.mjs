import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { fileURLToPath } from "node:url"

const script = fileURLToPath(new URL("../init.mjs", import.meta.url))
const secretPattern = /^[a-f0-9]{64}$/
const run = (directory) =>
  spawnSync(process.execPath, [script, directory], { encoding: "utf8" })
const parse = (text) =>
  Object.fromEntries(
    text
      .trim()
      .split("\n")
      .map((line) => line.split("=")),
  )

test("creates private credentials and a distinct project for each instance without printing secrets", async () => {
  const directory = await mkdtemp(join(tmpdir(), "ff-init-"))
  try {
    const environments = []
    for (const instance of ["first", "second"]) {
      const path = join(directory, instance)
      const result = run(path)
      assert.equal(result.status, 0, result.stderr)
      const environment = parse(await readFile(join(path, ".env"), "utf8"))
      for (const key of [
        "POSTGRES_PASSWORD",
        "BETTER_AUTH_SECRET",
        "ENCRYPTION_KEY",
        "REALTIME_API_KEY",
        "REALTIME_BROADCAST_SECRET",
        "JAVASCRIPT_EXECUTOR_TOKEN",
        "S3_SECRET_ACCESS_KEY",
      ]) {
        assert.match(environment[key], secretPattern)
        assert.ok(
          !`${result.stdout}${result.stderr}`.includes(environment[key]),
        )
      }
      assert.equal((await stat(path)).mode % 0o1000, 0o700)
      assert.equal((await stat(join(path, ".env"))).mode % 0o1000, 0o600)
      environments.push(environment)
    }
    assert.notEqual(
      environments[0].COMPOSE_PROJECT_NAME,
      environments[1].COMPOSE_PROJECT_NAME,
    )
    assert.notEqual(
      environments[0].POSTGRES_PASSWORD,
      environments[1].POSTGRES_PASSWORD,
    )
    assert.notEqual(
      environments[0].ENCRYPTION_KEY,
      environments[1].ENCRYPTION_KEY,
    )
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test("a repeated initialization preserves the existing credentials byte for byte", async () => {
  const directory = await mkdtemp(join(tmpdir(), "ff-repeat-"))
  try {
    const path = join(directory, "instance")
    assert.equal(run(path).status, 0)
    const before = await readFile(join(path, ".env"))
    const result = run(path)
    assert.equal(result.status, 1)
    assert.ok(result.stderr.includes("already exists"))
    assert.deepEqual(await readFile(join(path, ".env")), before)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test("rejects missing or extra arguments before creating an instance", () => {
  for (const args of [[], ["unused-instance", "unexpected"]]) {
    const result = spawnSync(process.execPath, [script, ...args], {
      encoding: "utf8",
    })
    assert.equal(result.status, 1)
    assert.ok(result.stderr.includes("Usage:"))
  }
})

test("reports a path error without exporting credentials", async () => {
  const directory = await mkdtemp(join(tmpdir(), "ff-invalid-"))
  try {
    const file = join(directory, "file")
    await writeFile(file, "existing content")
    const result = run(join(file, "instance"))
    assert.equal(result.status, 1)
    assert.equal(result.stdout, "")
    assert.ok(result.stderr.includes("Could not create"))
    assert.equal(await readFile(file, "utf8"), "existing content")
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})
