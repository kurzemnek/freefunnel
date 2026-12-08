import {
  getPublicHostFromRequest,
  getPublicOriginFromRequest,
  getPublicProtocolFromRequest,
} from "@chatbotx.io/utils"
import { getSessionCookie } from "better-auth/cookies"
import { headers } from "next/headers"
import { type NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth/auth"
import { isPublicRoute } from "@/lib/public-routes"
import { httpLogger } from "./lib/log"

const signinPath = "/auth/sign-in"

async function _logRequest(request: NextRequest) {
  try {
    // biome-ignore lint/suspicious/noExplicitAny: safe to use any
    const headers = Object.fromEntries(request.headers as any)
    const body = await request.clone().json()
    httpLogger.info(
      {
        headers,
        body,
      },
      `LOG ${request.method} ${request.url}`,
    )
  } catch {
    // Body might be empty or not JSON
    httpLogger.info(
      {
        headers,
      },
      `LOG ${request.method} ${request.url} (Empty or not JSON)`,
    )
  }
}

export async function proxy(request: NextRequest) {
  // await logRequest(request)

  const { pathname, search } = request.nextUrl

  if (isPublicRoute(pathname)) {
    return attachProxyUrl(request)
  }

  const cookies = getSessionCookie(request)
  if (!cookies) {
    const redirectResponse = NextResponse.redirect(
      buildSigninUrl(request, pathname, search),
    )
    attachInviteCookieIfPresent(pathname, redirectResponse)
    return redirectResponse
  }

  // Verify the session is valid
  const session = await auth.api.getSession({
    headers: await headers(),
  })
  if (!session) {
    const redirectResponse = NextResponse.redirect(
      buildSigninUrl(request, pathname, search),
    )
    attachInviteCookieIfPresent(pathname, redirectResponse)
    return redirectResponse
  }

  return attachProxyUrl(request)
}

function attachInviteCookieIfPresent(
  pathname: string,
  response: NextResponse,
): void {
  const match = pathname.match(/^\/invitations\/([A-Za-z0-9_-]{6,128})(?:\/|$)/)
  if (!match?.[1]) {
    return
  }
  response.cookies.set("ff_invite_code", match[1], {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 3600,
  })
}

function attachProxyUrl(request: NextRequest): NextResponse {
  const originUrl = new URL(request.url)
  originUrl.host = getPublicHostFromRequest(request)
  originUrl.protocol = getPublicProtocolFromRequest(request)
  originUrl.port = ""

  const requestHeaders = new Headers(request.headers)
  requestHeaders.set("x-url", originUrl.toString())
  requestHeaders.set("x-domain", originUrl.hostname)

  return NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  })
}

function buildSigninUrl(
  request: NextRequest,
  pathname: string,
  search: string,
): URL {
  const publicOrigin = getPublicOriginFromRequest(request)
  const signinUrl = new URL(signinPath, publicOrigin)
  signinUrl.searchParams.set(
    "callbackURL",
    `${publicOrigin}${pathname}${search}`,
  )
  return signinUrl
}

export const config = {
  matcher: [
    "/((?!zalo_verifier|pricing|chat-widget|assets|fonts|ws|storage|_next/static|_next/image|favicon.ico|avatars|.*.svg|brand|openapi.json|dynamic-image/|mini-game/).*)",
    "/api/presigned-upload",
  ],
}
