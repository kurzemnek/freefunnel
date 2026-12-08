import { INVITE_COOKIE_NAME } from "@chatbotx.io/auth/server"
import { invitationService } from "@chatbotx.io/business"
import { getPublicOriginFromRequest } from "@chatbotx.io/utils"
import { type NextRequest, NextResponse } from "next/server"
import { env } from "@/env"

const INVITE_COOKIE_MAX_AGE_SECONDS = 60 * 60

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ code: string }> },
) {
  const { code } = await context.params
  const origin = getPublicOriginFromRequest(req)
  const mode =
    req.nextUrl.searchParams.get("mode") === "sign-in" ? "sign-in" : "sign-up"

  try {
    const invitation = await invitationService.findByCodeOrFail(code)
    if (invitation.expiresAt <= new Date()) {
      return NextResponse.redirect(new URL("/auth/sign-in", origin))
    }

    const target = new URL(`/auth/${mode}`, origin)
    target.searchParams.set(
      "callbackURL",
      `/invitations/${encodeURIComponent(invitation.code)}`,
    )

    const response = NextResponse.redirect(target)
    response.cookies.set(INVITE_COOKIE_NAME, invitation.code, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: INVITE_COOKIE_MAX_AGE_SECONDS,
      secure: env.NEXT_PUBLIC_BUILDER_URL.startsWith("https://"),
    })
    return response
  } catch {
    return NextResponse.redirect(new URL("/auth/sign-in", origin))
  }
}
