import {
  getAuthSurfaceStatus,
  INVITE_COOKIE_NAME,
  SOCIAL_PROVIDERS,
} from "@chatbotx.io/auth/server"
import { cookies } from "next/headers"
import { SignInForm } from "@/features/auth/sign-in"
import { resolveEnabledProvidersForDomain } from "@/lib/auth/auth-instances"
import { getDomainFromHeader } from "@/lib/domain"

export const dynamic = "force-dynamic"

export default async function SignInPage() {
  const cookieStore = await cookies()
  const inviteCode = cookieStore.get(INVITE_COOKIE_NAME)?.value ?? null

  const [enabledProviders, { selfRegistrationOpen, magicLinkAvailable }] =
    await Promise.all([
      resolveEnabledProvidersForDomain(
        await getDomainFromHeader(),
        SOCIAL_PROVIDERS,
      ),
      getAuthSurfaceStatus(inviteCode),
    ])

  return (
    <SignInForm
      enabledProviders={enabledProviders}
      magicLinkAvailable={magicLinkAvailable}
      selfRegistrationOpen={selfRegistrationOpen}
    />
  )
}
