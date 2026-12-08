import { buildPublicBundleForShareToken } from "@chatbotx.io/business"
import { distributedStore } from "@chatbotx.io/redis"
import { type NextRequest, NextResponse } from "next/server"
import { logger } from "@/lib/log"
import { getGuestClientIp } from "@/lib/rate-limit/guest-rate-limit"

const SHARE_TOKEN_RE = /^[A-Za-z0-9_-]{8,128}$/
const RATE_LIMIT_WINDOW_SECONDS = 60
const RATE_LIMIT_MAX_REQUESTS = 30

const memoryRateBuckets = new Map<
  string,
  { count: number; expiresAt: number }
>()

function incrementMemoryBucket(key: string, windowSeconds: number): number {
  const now = Date.now()
  if (memoryRateBuckets.size > 5000) {
    for (const [k, entry] of memoryRateBuckets) {
      if (entry.expiresAt <= now) {
        memoryRateBuckets.delete(k)
      }
    }
  }
  const existing = memoryRateBuckets.get(key)
  if (!existing || existing.expiresAt <= now) {
    memoryRateBuckets.set(key, {
      count: 1,
      expiresAt: now + windowSeconds * 1000,
    })
    return 1
  }
  const next = existing.count + 1
  memoryRateBuckets.set(key, { ...existing, count: next })
  return next
}

async function checkPublicTemplateRateLimit(
  clientIp: string,
): Promise<{ limited: boolean; retryAfter: number }> {
  const now = Date.now()
  const windowMs = RATE_LIMIT_WINDOW_SECONDS * 1000
  const windowBucket = Math.floor(now / windowMs)
  const retryAfter = Math.max(
    1,
    Math.ceil((windowMs - (now % windowMs)) / 1000),
  )
  const key = `public-tpl-bundle-rl:${clientIp}:${windowBucket}`

  try {
    const created = await distributedStore.setNumberIfNotExists(
      key,
      1,
      RATE_LIMIT_WINDOW_SECONDS,
    )
    const count = created
      ? 1
      : ((await distributedStore.incrementCounter(
          key,
          1,
          RATE_LIMIT_WINDOW_SECONDS,
        )) ?? 1)
    return { limited: count > RATE_LIMIT_MAX_REQUESTS, retryAfter }
  } catch (err) {
    logger.warn(
      { err, clientIp },
      "Public template bundle Redis rate limit unavailable, falling back to memory",
    )
    const count = incrementMemoryBucket(key, RATE_LIMIT_WINDOW_SECONDS)
    return { limited: count > RATE_LIMIT_MAX_REQUESTS, retryAfter }
  }
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ shareToken: string }> },
) {
  const clientIp = getGuestClientIp(req.headers)
  const rateLimit = await checkPublicTemplateRateLimit(clientIp)
  if (rateLimit.limited) {
    return NextResponse.json(
      { error: "Too many requests" },
      {
        status: 429,
        headers: {
          "Retry-After": String(rateLimit.retryAfter),
          "Cache-Control": "no-store",
        },
      },
    )
  }

  const { shareToken } = await context.params
  if (!SHARE_TOKEN_RE.test(shareToken)) {
    return NextResponse.json(
      { error: "Not found" },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    )
  }

  try {
    const result = await buildPublicBundleForShareToken(shareToken)
    if (!result) {
      return NextResponse.json(
        { error: "Not found" },
        { status: 404, headers: { "Cache-Control": "no-store" } },
      )
    }

    return NextResponse.json(result.bundle, {
      status: 200,
      headers: {
        "Cache-Control": "public, max-age=60",
      },
    })
  } catch (err) {
    logger.error(
      { err },
      "Failed to build public template bundle for shareToken",
    )
    return NextResponse.json(
      { error: "Not found" },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    )
  }
}
