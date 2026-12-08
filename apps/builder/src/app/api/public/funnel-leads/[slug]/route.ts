import {
  funnelLeadService,
  submitPublicLeadRequest,
} from "@chatbotx.io/business"
import { ChatbotXException } from "@chatbotx.io/business/errors"
import { distributedStore } from "@chatbotx.io/redis"
import { type NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { logger } from "@/lib/log"
import { getGuestClientIp } from "@/lib/rate-limit/guest-rate-limit"

const VALID_SLUG_RE = /^[a-z0-9-]+$/
const TRAILING_SLASH_RE = /\/+$/
const MAX_SLUG_LENGTH = 80
const MAX_BODY_BYTES = 16_384
const RATE_LIMIT_WINDOW_SECONDS = 60
const RATE_LIMIT_MAX_REQUESTS = 25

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

async function checkPublicLeadRateLimit(
  slug: string,
  clientIp: string,
): Promise<{ limited: boolean; retryAfter: number }> {
  const now = Date.now()
  const windowMs = RATE_LIMIT_WINDOW_SECONDS * 1000
  const windowBucket = Math.floor(now / windowMs)
  const retryAfter = Math.max(
    1,
    Math.ceil((windowMs - (now % windowMs)) / 1000),
  )
  const key = `funnel-lead-rl:${slug}:${clientIp}:${windowBucket}`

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
      { err, slug, clientIp },
      "Funnel lead Redis rate limit unavailable, falling back to memory",
    )
    const count = incrementMemoryBucket(key, RATE_LIMIT_WINDOW_SECONDS)
    return { limited: count > RATE_LIMIT_MAX_REQUESTS, retryAfter }
  }
}

function isValidSlug(slug: string): boolean {
  return (
    slug.length >= 2 &&
    slug.length <= MAX_SLUG_LENGTH &&
    VALID_SLUG_RE.test(slug)
  )
}

function buildCorsHeaders(
  allowedOrigin: string | null,
): Record<string, string> {
  const base: Record<string, string> = {
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Idempotency-Key",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  }
  if (allowedOrigin) {
    base["Access-Control-Allow-Origin"] = allowedOrigin
  }
  return base
}

async function resolveAllowedCorsOrigin(
  slug: string,
  requestOrigin: string | null,
): Promise<{ allowedOrigin: string | null; forbidden: boolean }> {
  if (!isValidSlug(slug)) {
    return { allowedOrigin: null, forbidden: false }
  }
  try {
    const form = await funnelLeadService.findActiveFormBySlug(slug)
    if (!form) {
      return { allowedOrigin: "*", forbidden: false }
    }
    if (form.allowedOrigins.length === 0) {
      return { allowedOrigin: requestOrigin || "*", forbidden: false }
    }
    const normalizedReq = (requestOrigin ?? "")
      .trim()
      .replace(TRAILING_SLASH_RE, "")
    const matched = form.allowedOrigins.find(
      (candidate) =>
        candidate.trim().replace(TRAILING_SLASH_RE, "") === normalizedReq,
    )
    if (!matched) {
      return { allowedOrigin: null, forbidden: true }
    }
    return { allowedOrigin: matched, forbidden: false }
  } catch {
    return { allowedOrigin: null, forbidden: false }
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

export async function OPTIONS(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  const { slug } = await context.params
  if (!isValidSlug(slug)) {
    return new NextResponse(null, { status: 400 })
  }

  const origin = req.headers.get("origin")
  const cors = await resolveAllowedCorsOrigin(slug, origin)
  if (cors.forbidden) {
    return new NextResponse(null, {
      status: 403,
      headers: buildCorsHeaders(null),
    })
  }

  return new NextResponse(null, {
    status: 204,
    headers: buildCorsHeaders(cors.allowedOrigin),
  })
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  const { slug } = await context.params
  const origin = req.headers.get("origin")

  if (!isValidSlug(slug)) {
    return NextResponse.json(
      { ok: false, error: "Некорректный адрес формы" },
      { status: 400, headers: buildCorsHeaders(null) },
    )
  }

  const corsCheck = await resolveAllowedCorsOrigin(slug, origin)
  if (corsCheck.forbidden) {
    return NextResponse.json(
      { ok: false, error: "Домен не разрешён в настройках формы" },
      { status: 403, headers: buildCorsHeaders(null) },
    )
  }

  const clientIp = getGuestClientIp(req.headers)
  const rateLimit = await checkPublicLeadRateLimit(slug, clientIp)
  if (rateLimit.limited) {
    return NextResponse.json(
      {
        ok: false,
        error: "Слишком много запросов. Повторите попытку через минуту.",
      },
      {
        status: 429,
        headers: {
          ...buildCorsHeaders(corsCheck.allowedOrigin),
          "Retry-After": String(rateLimit.retryAfter),
        },
      },
    )
  }

  try {
    const rawBytes = await readBoundedBytes(req, MAX_BODY_BYTES)
    const contentType = (req.headers.get("content-type") ?? "").toLowerCase()
    let rawBody: Record<string, unknown> = {}

    if (contentType.includes("application/json")) {
      const text = new TextDecoder().decode(rawBytes)
      const parsedJson: unknown = text.trim() ? JSON.parse(text) : {}
      if (
        parsedJson &&
        typeof parsedJson === "object" &&
        !Array.isArray(parsedJson)
      ) {
        rawBody = parsedJson as Record<string, unknown>
      }
    } else if (contentType.includes("application/x-www-form-urlencoded")) {
      const text = new TextDecoder().decode(rawBytes)
      const params = new URLSearchParams(text)
      params.forEach((v, k) => {
        rawBody[k] = v
      })
    } else if (contentType.includes("multipart/form-data")) {
      const syntheticReq = new Request(req.url, {
        method: "POST",
        headers: req.headers,
        body: Buffer.from(rawBytes),
      })
      const formData = await syntheticReq.formData()
      formData.forEach((v, k) => {
        if (typeof v === "string") {
          rawBody[k] = v
        }
      })
    }

    // Silent Honeypot trap (_hp / website_hp)
    const hpValue = rawBody._hp ?? rawBody.website_hp
    if (typeof hpValue === "string" && hpValue.trim().length > 0) {
      return NextResponse.json(
        {
          ok: true,
          submissionId: "0",
          claimCode: "",
          telegramUrl: null,
          maxUrl: null,
        },
        {
          status: 200,
          headers: buildCorsHeaders(corsCheck.allowedOrigin),
        },
      )
    }

    const headerIdempotency = req.headers.get("x-idempotency-key")
    if (headerIdempotency && !rawBody.idempotencyKey) {
      rawBody.idempotencyKey = headerIdempotency
    }

    if (rawBody.abVariant === "") {
      rawBody.abVariant = undefined
    }
    if (!rawBody.abVariant) {
      const stickyAb = req.cookies.get(
        `ff_ab_${encodeURIComponent(slug)}`,
      )?.value
      if (stickyAb === "a" || stickyAb === "b") {
        rawBody.abVariant = stickyAb
      }
    }

    const parsed = submitPublicLeadRequest.parse(rawBody)
    const result = await funnelLeadService.submitPublicLead({
      slug,
      origin,
      data: parsed,
    })

    return NextResponse.json(
      {
        ok: true,
        submissionId: result.submission.id,
        claimCode: result.claimCode,
        telegramUrl: result.telegramUrl,
        maxUrl: result.maxUrl,
      },
      {
        status: 200,
        headers: buildCorsHeaders(result.allowedOrigin),
      },
    )
  } catch (error: unknown) {
    if (error instanceof PayloadTooLargeError) {
      return NextResponse.json(
        { ok: false, error: "Превышен допустимый размер запроса (16 КБ)" },
        {
          status: 413,
          headers: buildCorsHeaders(corsCheck.allowedOrigin),
        },
      )
    }

    if (error instanceof SyntaxError) {
      return NextResponse.json(
        { ok: false, error: "Некорректный формат данных запроса" },
        {
          status: 400,
          headers: buildCorsHeaders(corsCheck.allowedOrigin),
        },
      )
    }

    const isForbidden =
      error instanceof ChatbotXException && error.code === "forbidden"

    let status = 500
    if (error instanceof ChatbotXException) {
      status = error.httpStatusCode ?? 400
    } else if (error instanceof z.ZodError) {
      status = 400
    }

    let message = "Не удалось отправить заявку"
    if (error instanceof ChatbotXException) {
      message = error.message
    } else if (error instanceof z.ZodError) {
      message = "Проверьте корректность заполнения полей"
    } else {
      logger.error({ err: error, slug }, "Public funnel lead submission failed")
    }

    return NextResponse.json(
      { ok: false, error: message },
      {
        status,
        headers: buildCorsHeaders(isForbidden ? null : corsCheck.allowedOrigin),
      },
    )
  }
}
