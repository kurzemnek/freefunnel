import { writeFileSync } from "node:fs"

// PartyKit 0.0.115 bridges .env into its Workers runtime, not the container's
// process environment. Export only the two keys used by the realtime server.
const secret = process.env.REALTIME_BROADCAST_SECRET
const builderUrl = process.env.NEXT_PUBLIC_BUILDER_URL
if (!secret || secret.length < 32 || !builderUrl) {
  throw new Error(
    "Realtime requires REALTIME_BROADCAST_SECRET and NEXT_PUBLIC_BUILDER_URL",
  )
}
const url = new URL(builderUrl)
if (!["http:", "https:"].includes(url.protocol)) {
  throw new Error("NEXT_PUBLIC_BUILDER_URL must be an HTTP(S) URL")
}

writeFileSync(
  "/app/apps/realtime/.env",
  `REALTIME_BROADCAST_SECRET=${JSON.stringify(secret)}\nNEXT_PUBLIC_BUILDER_URL=${JSON.stringify(builderUrl)}\n`,
  { mode: 0o600 },
)
