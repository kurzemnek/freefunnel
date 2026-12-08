"use client"

import { cn } from "@chatbotx.io/ui/lib/utils"
import Image from "next/image"
import { useTenantSettings } from "@/features/tenant"

type BrandIconProps = {
  alt?: string
  className?: string
}

export const BrandIcon = ({ alt, className }: BrandIconProps) => {
  const { name, logoLightUrl, logoDarkUrl, faviconUrl } = useTenantSettings()

  return (
    <>
      {/* Logo - shown when expanded (SSR-safe light/dark swap via CSS) */}
      <span className="brand-expanded inline-flex items-center group-data-[collapsible=icon]:hidden">
        <Image
          alt={alt ?? name}
          className={cn("h-8 w-auto object-contain dark:hidden", className)}
          height={40}
          loading="eager"
          src={logoDarkUrl}
          width={236}
        />
        <Image
          alt={alt ?? name}
          className={cn(
            "hidden h-8 w-auto object-contain dark:block",
            className,
          )}
          height={40}
          loading="eager"
          src={logoLightUrl}
          width={236}
        />
      </span>
      {/* Icon - shown when collapsed */}
      <span className="brand-collapsed hidden w-(--sidebar-width-icon) items-center justify-center group-data-[collapsible=icon]:inline-flex">
        <Image
          alt={alt ?? name}
          className={cn("mx-auto size-6 object-contain dark:invert", className)}
          height={40}
          loading="eager"
          src={faviconUrl}
          width={36}
        />
      </span>
    </>
  )
}
