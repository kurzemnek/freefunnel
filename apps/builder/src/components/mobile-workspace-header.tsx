"use client"

import { Button } from "@chatbotx.io/ui/components/ui/button"
import { useSidebar } from "@chatbotx.io/ui/components/ui/sidebar"
import { MenuIcon } from "lucide-react"
import Image from "next/image"
import Link from "next/link"
import { useLocale } from "next-intl"
import { useTenantSettings } from "@/features/tenant"

type MobileWorkspaceHeaderProps = {
  workspaceName?: string | null
}

export function MobileWorkspaceHeader({
  workspaceName,
}: MobileWorkspaceHeaderProps) {
  const { toggleSidebar } = useSidebar()
  const { name, faviconUrl } = useTenantSettings()
  const locale = useLocale()
  const toggleLabel = locale.startsWith("ru") ? "Открыть меню" : "Toggle menu"

  return (
    <header className="sticky top-0 z-20 flex h-12 shrink-0 items-center gap-2.5 border-b bg-background/95 px-3 backdrop-blur md:hidden">
      <Button
        aria-label={toggleLabel}
        className="size-9 shrink-0"
        onClick={toggleSidebar}
        size="icon"
        type="button"
        variant="ghost"
      >
        <MenuIcon aria-hidden className="size-5" />
      </Button>
      <Link className="flex shrink-0 items-center" href="/">
        <Image
          alt={name}
          className="size-5 object-contain dark:invert"
          height={40}
          loading="eager"
          src={faviconUrl}
          width={36}
        />
      </Link>
      {workspaceName ? (
        <>
          <span aria-hidden className="text-muted-foreground/40">
            /
          </span>
          <span className="min-w-0 flex-1 truncate font-semibold text-sm">
            {workspaceName}
          </span>
        </>
      ) : null}
    </header>
  )
}
