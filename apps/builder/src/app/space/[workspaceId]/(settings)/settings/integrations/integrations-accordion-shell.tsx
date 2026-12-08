"use client"

import { Card } from "@chatbotx.io/ui/components/ui/card"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@chatbotx.io/ui/components/ui/collapsible"
import { cn } from "@chatbotx.io/ui/lib/utils"
import { ChevronDownIcon, MailIcon } from "lucide-react"
import { useParams, usePathname } from "next/navigation"
import { useTranslations } from "next-intl"
import { type ReactNode, useEffect, useMemo, useState } from "react"
import { RouteAccordionShell } from "@/components/route-accordion-shell"
import {
  INTEGRATION_SETTINGS_REGISTRY,
  LEGACY_EMAIL_INTEGRATION_SLUGS,
} from "@/features/integrations/settings-registry"

type IntegrationsAccordionShellProps = {
  readonly children?: ReactNode
}

/** Integrations settings list — see `RouteAccordionShell` for navigation shape. */
export function IntegrationsAccordionShell({
  children,
}: IntegrationsAccordionShellProps) {
  const t = useTranslations()
  const params = useParams<{ workspaceId: string }>()
  const pathname = usePathname()
  const basePath = `/space/${params.workspaceId}/settings/integrations`

  const primaryIntegrations = useMemo(
    () =>
      INTEGRATION_SETTINGS_REGISTRY.filter(
        (entry) => !LEGACY_EMAIL_INTEGRATION_SLUGS.has(entry.slug),
      ),
    [],
  )

  const legacyEmailIntegrations = useMemo(
    () =>
      INTEGRATION_SETTINGS_REGISTRY.filter((entry) =>
        LEGACY_EMAIL_INTEGRATION_SLUGS.has(entry.slug),
      ),
    [],
  )

  const isLegacyEmailRouteActive = useMemo(() => {
    const segments = pathname.split("/")
    const integrationsIdx = segments.indexOf("integrations")
    const activeSlug =
      integrationsIdx === -1 ? undefined : segments[integrationsIdx + 1]
    return Boolean(activeSlug && LEGACY_EMAIL_INTEGRATION_SLUGS.has(activeSlug))
  }, [pathname])

  const [emailSectionOpen, setEmailSectionOpen] = useState(
    isLegacyEmailRouteActive,
  )

  useEffect(() => {
    if (isLegacyEmailRouteActive) {
      setEmailSectionOpen(true)
    }
  }, [isLegacyEmailRouteActive])

  return (
    <div className="space-y-4">
      <RouteAccordionShell
        basePath={basePath}
        items={primaryIntegrations.map((integration) => ({
          value: integration.slug,
          label: (
            <div className="flex items-center gap-2.5">
              <integration.icon size={20} />
              <span>{t(integration.titleKey as Parameters<typeof t>[0])}</span>
            </div>
          ),
        }))}
      >
        {children}
      </RouteAccordionShell>

      <Collapsible onOpenChange={setEmailSectionOpen} open={emailSectionOpen}>
        <Card className="overflow-hidden py-0">
          <CollapsibleTrigger className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3.5 text-start font-medium text-sm transition-colors hover:bg-muted/60">
            <div className="flex items-center gap-2.5 text-muted-foreground">
              <MailIcon className="size-4" />
              <span>
                Международные Email-сервисы ({legacyEmailIntegrations.length})
              </span>
            </div>
            <ChevronDownIcon
              className={cn(
                "size-4 text-muted-foreground transition-transform duration-200",
                emailSectionOpen && "rotate-180",
              )}
            />
          </CollapsibleTrigger>
          <CollapsibleContent>
            <div className="border-t p-3">
              <RouteAccordionShell
                basePath={basePath}
                items={legacyEmailIntegrations.map((integration) => ({
                  value: integration.slug,
                  label: (
                    <div className="flex items-center gap-2.5">
                      <integration.icon size={20} />
                      <span>
                        {t(integration.titleKey as Parameters<typeof t>[0])}
                      </span>
                    </div>
                  ),
                }))}
              >
                {children}
              </RouteAccordionShell>
            </div>
          </CollapsibleContent>
        </Card>
      </Collapsible>
    </div>
  )
}
