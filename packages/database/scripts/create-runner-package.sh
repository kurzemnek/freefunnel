#!/usr/bin/env bash
set -euo pipefail

# Emit minimal package.json for Docker helpers (migrate or seed runner).
# Versions are taken from packages/database/package.json — update Drizzle there only.
#
# Usage:
#   ./scripts/create-runner-package.sh migrate <path-to-database-package.json>
#   ./scripts/create-runner-package.sh seed <path-to-database-package.json>

cmd="${1:-}"
pkgPath="${2:-}"

usage() {
  echo "usage: create-runner-package.sh <migrate|seed> <path-to-database-package.json>" >&2
  exit 1
}

if [[ -z "$cmd" || -z "$pkgPath" ]]; then
  usage
fi

if [[ ! -f "$pkgPath" ]]; then
  echo "file not found: $pkgPath" >&2
  exit 1
fi

node - "$cmd" "$pkgPath" <<'NODE'
const fs = require("node:fs")
const [, , cmd, pkgPath] = process.argv
const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"))
const deps = pkg.dependencies || {}
const drizzle = deps["drizzle-orm"]
const pg = deps["pg"]
if (!drizzle || !pg) {
  console.error("packages/database/package.json must declare drizzle-orm and pg in dependencies")
  process.exit(1)
}
if (cmd === "migrate") {
  console.log(JSON.stringify({
    name: "@chatbotx.io/database-migrate-runner",
    private: true,
    type: "module",
    dependencies: { "drizzle-orm": drizzle, pg },
  }, null, 2))
} else if (cmd === "seed") {
  console.log(JSON.stringify({
    name: "@chatbotx.io/database-seed-runner",
    private: true,
    type: "module",
    dependencies: { pg },
  }, null, 2))
} else {
  console.error(`unknown command: ${cmd} (expected migrate or seed)`)
  process.exit(1)
}
NODE
