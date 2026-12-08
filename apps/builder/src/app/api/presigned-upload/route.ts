import { createHmac, timingSafeEqual } from "node:crypto"
import {
  fileService,
  isPlatformAdmin,
  resolveTenantSettings,
  resolveTenantSettingsByDomain,
} from "@chatbotx.io/business"
import { fileContextTypes, uploadTypes } from "@chatbotx.io/database/partials"
import { uploader } from "@chatbotx.io/filesystem"
import { type NextRequest, NextResponse } from "next/server"
import { env } from "@/env"
import { presignImportUploadRequest } from "@/features/import/schema/presign"
import { assertWorkspaceSuperAdmin } from "@/lib/auth/assert-workspace-super-admin"
import {
  assertCurrentUserCanAccessChatbot,
  getCurrentUser,
  getCurrentUserId,
} from "@/lib/auth/utils"
import { getDomainFromHeader } from "@/lib/domain"
import { serverErrorHandler } from "@/lib/errors/server-handler"
import { safeJsonParse } from "@/lib/serialize"
import { getUploadHandler } from "@/lib/upload/handlers"
import { loadServableWorkspace } from "@/lib/workspace/load-servable-workspace"

const UPLOAD_TOKEN_TTL_SECONDS = 15 * 60
const MAX_PROXY_UPLOAD_BYTES = 50 * 1024 * 1024
const TRAILING_SLASH_RE = /\/+$/
const PRIVATE_IPV4_RE =
  /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/

type SignedUploadTokenPayload = {
  v: 1
  path: string
  mimeType: string
  userId: string
  exp: number
}

function mintUploadToken(payload: Omit<SignedUploadTokenPayload, "v">): string {
  const encodedPayload = Buffer.from(
    JSON.stringify({ v: 1 as const, ...payload }),
    "utf8",
  ).toString("base64url")
  const signature = createHmac("sha256", env.BETTER_AUTH_SECRET)
    .update(encodedPayload)
    .digest("base64url")
  return `${encodedPayload}.${signature}`
}

function verifyUploadToken(token: string): SignedUploadTokenPayload | null {
  const parts = token.split(".")
  if (parts.length !== 2) {
    return null
  }
  const [encodedPayload, encodedSig] = parts
  if (!(encodedPayload && encodedSig)) {
    return null
  }

  const expectedSig = createHmac("sha256", env.BETTER_AUTH_SECRET)
    .update(encodedPayload)
    .digest()
  let actualSig: Buffer
  try {
    actualSig = Buffer.from(encodedSig, "base64url")
  } catch {
    return null
  }

  if (
    actualSig.byteLength !== expectedSig.byteLength ||
    !timingSafeEqual(actualSig, expectedSig)
  ) {
    return null
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8"),
    ) as Partial<SignedUploadTokenPayload>

    if (
      parsed.v !== 1 ||
      typeof parsed.path !== "string" ||
      !parsed.path ||
      parsed.path.includes("..") ||
      parsed.path.startsWith("/") ||
      typeof parsed.mimeType !== "string" ||
      !parsed.mimeType ||
      typeof parsed.userId !== "string" ||
      !parsed.userId ||
      typeof parsed.exp !== "number" ||
      !Number.isFinite(parsed.exp)
    ) {
      return null
    }

    if (parsed.exp <= Math.floor(Date.now() / 1000)) {
      return null
    }

    return parsed as SignedUploadTokenPayload
  } catch {
    return null
  }
}

function shouldProxyStorageUploads(
  appOriginUrl: string,
  presignedTargetUrl: string,
): boolean {
  const explicitOverride = process.env.FF_PROXY_STORAGE_UPLOADS?.trim()
  if (explicitOverride === "true") {
    return true
  }
  if (explicitOverride === "false") {
    return false
  }

  if (!presignedTargetUrl) {
    return false
  }

  try {
    const s3Url = new URL(presignedTargetUrl)
    const builderUrl = new URL(appOriginUrl)
    const s3Host = s3Url.hostname.toLowerCase().replace(/^\[|\]$/g, "")
    const builderHost = builderUrl.hostname
      .toLowerCase()
      .replace(/^\[|\]$/g, "")

    const isInternalS3Host =
      !s3Host.includes(".") ||
      s3Host === "localhost" ||
      s3Host === "::1" ||
      s3Host.endsWith(".internal") ||
      s3Host.endsWith(".local") ||
      PRIVATE_IPV4_RE.test(s3Host)

    if (isInternalS3Host) {
      return true
    }

    if (s3Url.protocol === "http:" && builderUrl.protocol === "https:") {
      return true
    }

    if (s3Host !== builderHost && s3Url.protocol === "http:") {
      return true
    }

    return false
  } catch {
    return true
  }
}

async function readBoundedUploadBody(
  req: NextRequest,
  maxBytes: number,
): Promise<Buffer | null> {
  const advertised = Number.parseInt(
    req.headers.get("content-length") ?? "",
    10,
  )
  if (Number.isFinite(advertised) && advertised > maxBytes) {
    await req.body?.cancel().catch(() => undefined)
    return null
  }

  if (!req.body) {
    return Buffer.alloc(0)
  }

  const reader = req.body.getReader()
  const chunks: Buffer[] = []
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
          await reader.cancel().catch(() => undefined)
          return null
        }
        chunks.push(Buffer.from(value))
      }
    }
  } finally {
    reader.releaseLock()
  }

  return Buffer.concat(chunks, total)
}

export async function POST(req: NextRequest) {
  try {
    const body = await safeJsonParse(req)
    const input = presignImportUploadRequest.parse(body)

    const userId = await getCurrentUserId()
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    let storageUrl: string
    let appUrl: string

    if (input.workspaceId) {
      await assertCurrentUserCanAccessChatbot(input.workspaceId)

      // Membership alone is not enough: a scheduled-for-deletion (or already
      // purged) workspace must not accumulate new storage objects and File rows
      // that the purge cron has no chance of cleaning up.
      const { servable } = await loadServableWorkspace(input.workspaceId)
      if (!servable) {
        return NextResponse.json(
          { error: "Workspace deletion scheduled" },
          { status: 403 },
        )
      }

      // Ads-creative uploads carry the same super-admin posture the old
      // wizard-time `uploadAdImage` oRPC asserted — membership alone (this
      // route's default) would be a real authz downgrade for this type.
      // Gate on `subType` too, not just `type`: a member could otherwise send
      // `type: "generic"` + `subType: "adsCampaignCreative"` and mint a File
      // row that later passes the create-time ownership preflight.
      const targetsAdsCreative =
        input.type === uploadTypes.enum.adsCampaignCreative ||
        input.subType === uploadTypes.enum.adsCampaignCreative
      if (targetsAdsCreative) {
        await assertWorkspaceSuperAdmin(input.workspaceId)
      }

      ;({ storageUrl, appUrl } = await resolveTenantSettings({
        workspaceId: input.workspaceId,
      }))
    } else {
      if (input.type === "import") {
        return NextResponse.json(
          { error: "workspaceId is required for import uploads" },
          { status: 400 },
        )
      }

      // A user's own avatar is scoped to their own storage namespace by
      // genericHandler (public/platform/${userId}/...), so any authenticated
      // user may upload one without the platform-admin gate that otherwise
      // protects workspace-less uploads (e.g. platform branding assets).
      const isOwnAvatarUpload = input.path?.startsWith("avatar/")
      if (isOwnAvatarUpload) {
        if (!input.mimeType.startsWith("image/")) {
          return NextResponse.json(
            { error: "Avatar uploads must be an image" },
            { status: 400 },
          )
        }
      } else {
        const user = await getCurrentUser()
        if (!(user && (await isPlatformAdmin(user)))) {
          return NextResponse.json({ error: "Forbidden" }, { status: 403 })
        }
      }
      const domain = await getDomainFromHeader()
      ;({ storageUrl, appUrl } = await resolveTenantSettingsByDomain(domain))
    }

    const handlerInput = { ...input, userId }

    const handler = getUploadHandler(input.type)
    const result = handler(handlerInput)

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status },
      )
    }

    const { path } = result
    const builderOrigin = (appUrl || env.NEXT_PUBLIC_BUILDER_URL).replace(
      TRAILING_SLASH_RE,
      "",
    )

    const rawPresignedUrl = await uploader.getPresignedUpload(path)
    let presignedPostUrl = rawPresignedUrl
    if (shouldProxyStorageUploads(builderOrigin, rawPresignedUrl)) {
      const uploadToken = mintUploadToken({
        path,
        mimeType: input.mimeType,
        userId,
        exp: Math.floor(Date.now() / 1000) + UPLOAD_TOKEN_TTL_SECONDS,
      })
      presignedPostUrl = `${builderOrigin}/api/presigned-upload?uploadToken=${encodeURIComponent(uploadToken)}`
    }

    const publicUrl = new URL(path, storageUrl).toString()

    const file = await fileService.createPending({
      workspaceId: input.workspaceId ?? null,
      userId,
      contextType:
        input.type === "import"
          ? fileContextTypes.enum.import
          : fileContextTypes.enum.generic,
      subType: input.subType,
      path,
      fileName: input.fileName,
      mimeType: input.mimeType,
    })

    return NextResponse.json({
      fileId: file.id,
      presignedPostUrl,
      publicUrl,
      path,
    })
  } catch (error) {
    return serverErrorHandler(error)
  }
}

export async function PUT(req: NextRequest) {
  try {
    const uploadToken = req.nextUrl.searchParams.get("uploadToken") ?? ""
    const verified = verifyUploadToken(uploadToken)
    if (!verified) {
      return NextResponse.json(
        { error: "Invalid or expired upload token" },
        { status: 403 },
      )
    }

    const bodyBuffer = await readBoundedUploadBody(req, MAX_PROXY_UPLOAD_BYTES)
    if (bodyBuffer === null) {
      return NextResponse.json(
        { error: "Upload exceeds maximum size of 50 MiB" },
        { status: 413 },
      )
    }

    const contentType =
      verified.mimeType ||
      req.headers.get("content-type")?.trim() ||
      "application/octet-stream"

    await uploader.putObject(verified.path, bodyBuffer, {
      ContentType: contentType,
      ContentLength: bodyBuffer.byteLength,
    })

    return new NextResponse(null, { status: 200 })
  } catch (error) {
    return serverErrorHandler(error)
  }
}
