// @vitest-environment node

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { join, resolve } from "node:path"
import { describe, expect, test } from "vitest"

const REPO_ROOT = resolve(import.meta.dirname, "../../..")

function walkFiles(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) {
    return out
  }
  for (const entry of readdirSync(dir)) {
    if (
      entry === "node_modules" ||
      entry === ".git" ||
      entry === ".next" ||
      entry === ".turbo" ||
      entry === "docs"
    ) {
      continue
    }
    const full = join(dir, entry)
    const stat = statSync(full)
    if (stat.isDirectory()) {
      walkFiles(full, out)
    } else if (
      entry === "LICENSE" ||
      entry.endsWith(".ts") ||
      entry.endsWith(".tsx")
    ) {
      out.push(full)
    }
  }
  return out
}

describe("FreeFunnel MIT edition purity", () => {
  test("commercial enterprise directories are removed", () => {
    expect(existsSync(join(REPO_ROOT, "apps/builder/src/enterprise"))).toBe(
      false,
    )
    expect(
      existsSync(join(REPO_ROOT, "packages/database/src/schema/enterprise")),
    ).toBe(false)
  })

  test("no source or license file carries the ChatbotX Commercial License", () => {
    const files = walkFiles(REPO_ROOT).filter(
      (file) => !file.endsWith("mit-edition-purity.test.ts"),
    )
    const commercialHits = files.filter((file) =>
      readFileSync(file, "utf8").includes("The ChatbotX Commercial License"),
    )
    expect(commercialHits).toEqual([])
  })
})
