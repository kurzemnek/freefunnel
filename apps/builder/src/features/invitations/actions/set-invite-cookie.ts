"use server"

import { INVITE_COOKIE_NAME } from "@chatbotx.io/auth/server"
import { invitationService } from "@chatbotx.io/business"
import { ChatbotXException } from "@chatbotx.io/business/errors"
import { cookies } from "next/headers"
import { z } from "zod"
import { env } from "@/env"
import { actionClient } from "@/lib/safe-action"

const INVITE_COOKIE_MAX_AGE_SECONDS = 60 * 60

export const setInviteCookieAction = actionClient
  .inputSchema(
    z.object({
      code: z.string().trim().min(1).max(255),
    }),
  )
  .action(async ({ parsedInput }) => {
    const invitation = await invitationService.findByCodeOrFail(
      parsedInput.code,
    )
    if (invitation.expiresAt <= new Date()) {
      throw new ChatbotXException(
        "Invitation expired",
        "invitationExpired",
        400,
      )
    }

    const cookieStore = await cookies()
    cookieStore.set(INVITE_COOKIE_NAME, invitation.code, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: INVITE_COOKIE_MAX_AGE_SECONDS,
      secure: env.NEXT_PUBLIC_BUILDER_URL.startsWith("https://"),
    })

    return { ok: true as const }
  })
