import {
  parseFormUrlEncodedBracketParams,
  ruIntegrationService,
} from "@chatbotx.io/business"
import { distributedStore } from "@chatbotx.io/redis"
import { type NextRequest, NextResponse } from "next/server"
import { logger } from "@/lib/log"
import { getGuestClientIp } from "@/lib/rate-limit/guest-rate-limit"

const VALID_TOKEN_RE = /^[a-f0-9]{24,80}$/i
const MAX_BODY_BYTES = 64 * 1024
const RATE_LIMIT_WINDOW_SECONDS = 60
const RATE_LIMIT_MAX_REQUESTS = 60

class PayloadTooLargeError extends Error {
  constructor() {
    super("Payload too large")
    this.name = "PayloadTooLargeError"
  }
}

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

async function checkWebhookRateLimit(
  webhookToken: string,
  clientIp: string,
): Promise<{ limited: boolean; retryAfter: number }> {
  const now = Date.now()
  const windowMs = RATE_LIMIT_WINDOW_SECONDS * 1000
  const windowBucket = Math.floor(now / windowMs)
  const retryAfter = Math.max(
    1,
    Math.ceil((windowMs - (now % windowMs)) / 1000),
  )
  const key = `ru-wh-rl:${webhookToken}:${clientIp}:${windowBucket}`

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
      "RU webhook Redis rate limit unavailable, falling back to memory",
    )
    const count = incrementMemoryBucket(key, RATE_LIMIT_WINDOW_SECONDS)
    return { limited: count > RATE_LIMIT_MAX_REQUESTS, retryAfter }
  }
}

async function readBoundedBytes(
  req: NextRequest,
  maxBytes: number,
): Promise<Uint8Array> {
  const contentLengthHeader = req.headers.get("content-length")
  if (contentLengthHeader) {
    const declaredLength = Number(contentLengthHeader)
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      throw new PayloadTooLargeError()
    }
  }

  if (!req.body) {
    return new Uint8Array(0)
  }

  const reader = req.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) {
        break
      }
      if (value) {
        total += value.byteLength
        if (total > maxBytes) {
          await reader.cancel()
          throw new PayloadTooLargeError()
        }
        chunks.push(value)
      }
    }
  } finally {
    reader.releaseLock()
  }

  const merged = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    merged.set(chunk, offset)
    offset += chunk.byteLength
  }
  return merged
}

function collectLowercaseHeaders(
  headers: Headers,
): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {}
  headers.forEach((value, key) => {
    out[key.toLowerCase()] = value
  })
  return out
}

function collectQueryParams(url: URL): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {}
  url.searchParams.forEach((value, key) => {
    out[key] = value
  })
  return out
}

async function handleRequest(
  req: NextRequest,
  method: "GET" | "POST",
  context: { params: Promise<{ webhookToken: string }> },
): Promise<NextResponse> {
  const { webhookToken } = await context.params
  if (!VALID_TOKEN_RE.test(webhookToken)) {
    return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 })
  }

  const clientIp = getGuestClientIp(req.headers)
  const rateLimit = await checkWebhookRateLimit(webhookToken, clientIp)
  if (rateLimit.limited) {
    return NextResponse.json(
      { ok: false, error: "Too many requests" },
      {
        status: 429,
        headers: {
          "Retry-After": String(rateLimit.retryAfter),
        },
      },
    )
  }

  try {
    const rawBytes =
      method === "POST"
        ? await readBoundedBytes(req, MAX_BODY_BYTES)
        : new Uint8Array(0)
    const rawBody = new TextDecoder().decode(rawBytes)
    const contentType = (req.headers.get("content-type") ?? "").toLowerCase()

    let payload: Record<string, unknown> = {}
    if (method === "POST" && rawBody.trim().length > 0) {
      if (contentType.includes("application/json")) {
        const parsed: unknown = JSON.parse(rawBody)
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          payload = parsed as Record<string, unknown>
        }
      } else if (contentType.includes("application/x-www-form-urlencoded")) {
        payload = parseFormUrlEncodedBracketParams(new URLSearchParams(rawBody))
      } else if (contentType.includes("multipart/form-data")) {
        const syntheticReq = new Request(req.url, {
          method: "POST",
          headers: req.headers,
          body: Buffer.from(rawBytes),
        })
        const formData = await syntheticReq.formData()
        const searchParams = new URLSearchParams()
        formData.forEach((value, key) => {
          if (typeof value === "string") {
            searchParams.append(key, value)
          }
        })
        payload = parseFormUrlEncodedBracketParams(searchParams)
      } else if (rawBody.trim().startsWith("{")) {
        const parsed: unknown = JSON.parse(rawBody)
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          payload = parsed as Record<string, unknown>
        }
      } else {
        payload = parseFormUrlEncodedBracketParams(new URLSearchParams(rawBody))
      }
    }

    const result = await ruIntegrationService.handleInboundPaymentWebhook({
      webhookToken,
      method,
      query: collectQueryParams(req.nextUrl),
      headers: collectLowercaseHeaders(req.headers),
      payload,
      rawBody,
    })

    return new NextResponse(result.body, {
      status: result.status,
      headers: {
        "Content-Type": result.contentType,
        "Cache-Control": "no-store",
      },
    })
  } catch (error: unknown) {
    if (error instanceof PayloadTooLargeError) {
      return NextResponse.json(
        { ok: false, error: "Payload too large (max 64 KB)" },
        { status: 413 },
      )
    }

    if (error instanceof SyntaxError) {
      return NextResponse.json(
        { ok: false, error: "Malformed request payload" },
        { status: 400 },
      )
    }

    logger.error(
      { err: error },
      "Unhandled error in public RU payment webhook route",
    )
    return NextResponse.json(
      { ok: false, error: "Internal server error" },
      { status: 500 },
    )
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ webhookToken: string }> },
) {
  return await handleRequest(req, "POST", context)
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ webhookToken: string }> },
) {
  return await handleRequest(req, "GET", context)
}
