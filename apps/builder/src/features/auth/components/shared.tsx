"use client"

import { CardTitle } from "@chatbotx.io/ui/components/ui/card"
import Image from "next/image"
import Link from "next/link"
import { useTranslations } from "next-intl"
import { useEffect, useState } from "react"
import { useTenantSettings } from "@/features/tenant"
import { useCurrentTheme } from "@/hooks/use-current-theme"

export type AuthHeaderProps = {
  title: string
}

export const AuthHeader = ({ title }: AuthHeaderProps) => {
  const currentTheme = useCurrentTheme()
  const [mounted, setMounted] = useState(false)
  const { name, logoLightUrl, logoDarkUrl } = useTenantSettings()

  useEffect(() => {
    setMounted(true)
  }, [])

  const logoUrl = currentTheme === "dark" ? logoLightUrl : logoDarkUrl

  return (
    <>
      <div className="flex items-center justify-center gap-4 pb-1">
        {mounted ? (
          <Image
            alt={name}
            className="h-14 w-auto object-contain"
            height={56}
            priority={true}
            src={logoUrl}
            width={220}
          />
        ) : (
          <div className="h-14 w-[220px]" />
        )}
      </div>

      <CardTitle className="font-semibold text-foreground text-xl tracking-[-0.02em]">
        {title}
      </CardTitle>
    </>
  )
}

export const AcceptTermsAndPolicy = ({
  termsOfService,
  privacyPolicy,
}: {
  termsOfService?: string | null
  privacyPolicy?: string | null
}) => {
  const t = useTranslations()

  if (!(termsOfService || privacyPolicy)) {
    return null
  }

  return (
    <div className="text-balance text-center text-muted-foreground text-xs [&_a]:underline [&_a]:underline-offset-4 hover:[&_a]:text-primary">
      <span>{t("auth.acceptTermsAndPolicy")}</span>{" "}
      {termsOfService && (
        <Link href={termsOfService} target="_blank">
          {t("auth.termsOfService")}
        </Link>
      )}{" "}
      {termsOfService && privacyPolicy && <span>{t("auth.and")}</span>}{" "}
      {privacyPolicy && (
        <Link href={privacyPolicy} target="_blank">
          {t("auth.privacyPolicy")}
        </Link>
      )}
    </div>
  )
}

export const OrSeparator = () => {
  const t = useTranslations()

  return (
    <div className="relative flex h-4 w-full items-center justify-center text-center text-sm">
      <hr className="w-full" />
      <span className="absolute bg-card px-2 font-medium text-foreground/60 text-sm">
        {t("auth.orContinueWith")}
      </span>
    </div>
  )
}
