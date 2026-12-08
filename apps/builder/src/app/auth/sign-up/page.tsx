import {
  getAuthSurfaceStatus,
  INVITE_COOKIE_NAME,
  SOCIAL_PROVIDERS,
} from "@chatbotx.io/auth/server"
import { Button } from "@chatbotx.io/ui/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@chatbotx.io/ui/components/ui/card"
import { ShieldCheckIcon } from "lucide-react"
import { cookies } from "next/headers"
import Link from "next/link"
import { SignUpForm } from "@/features/auth/sign-up"
import { resolveEnabledProvidersForDomain } from "@/lib/auth/auth-instances"
import { getDomainFromHeader } from "@/lib/domain"

export const dynamic = "force-dynamic"

export default async function SignUpPage() {
  const cookieStore = await cookies()
  const inviteCode = cookieStore.get(INVITE_COOKIE_NAME)?.value ?? null

  const [enabledProviders, { selfRegistrationOpen }] = await Promise.all([
    resolveEnabledProvidersForDomain(
      await getDomainFromHeader(),
      SOCIAL_PROVIDERS,
    ),
    getAuthSurfaceStatus(inviteCode),
  ])

  if (!selfRegistrationOpen) {
    return (
      <div className="flex flex-col gap-6">
        <Card>
          <CardHeader className="items-center text-center">
            <div className="mb-1 flex size-10 items-center justify-center rounded-full border bg-muted/40">
              <ShieldCheckIcon className="size-5 text-muted-foreground" />
            </div>
            <CardTitle className="text-lg leading-snug">
              Самостоятельная регистрация закрыта владельцем сервера
            </CardTitle>
            <CardDescription className="text-sm leading-relaxed">
              Новые учётные записи создаются только по персональной ссылке
              приглашения от администратора рабочего пространства.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              className="w-full"
              nativeButton={false}
              render={<Link href="/auth/sign-in" />}
            >
              Перейти ко входу
            </Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  return <SignUpForm enabledProviders={enabledProviders} />
}
