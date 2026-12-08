"use client"

import type { WorkspaceMemberPermissions } from "@chatbotx.io/database/partials"
import { Badge } from "@chatbotx.io/ui/components/ui/badge"
import { Card, CardContent } from "@chatbotx.io/ui/components/ui/card"
import { cn } from "@chatbotx.io/ui/lib/utils"
import {
  SiFacebook,
  SiInstagram,
  SiThreads,
  SiTiktok,
} from "@icons-pack/react-simple-icons"
import {
  CalendarClockIcon,
  CalendarIcon,
  CardSimIcon,
  ChevronDownIcon,
  CircleQuestionMarkIcon,
  CopyIcon,
  CreditCardIcon,
  FileSpreadsheetIcon,
  Gamepad2Icon,
  ImagesIcon,
  LinkIcon,
  MegaphoneIcon,
  QrCodeIcon,
  SmartphoneIcon,
  TicketPercentIcon,
  Wand2Icon,
} from "lucide-react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { useCallback, useMemo } from "react"
import { buildMessagingAdsToolPath } from "@/features/ads-campaign/lib/tool-path"
import { useWorkspaceId } from "@/hooks/routing"
import {
  hasWorkspacePermission,
  type WorkspacePermissionKey,
} from "@/lib/auth/permission-routes"

// Exported for tests (`__tests__/tools-list-config.test.ts`) only.
export const TOOLS_CONFIG = [
  {
    id: "mini-landings",
    labelKey: "miniLandings.navTitle",
    descriptionKey: "miniLandings.description",
    icon: SmartphoneIcon,
    getLink: (id: string) => `/space/${id}/mini-landings`,
  },
  {
    id: "lead-forms",
    labelKey: "leadForms.navTitle",
    descriptionKey: "leadForms.subtitle",
    icon: FileSpreadsheetIcon,
    getLink: (id: string) => `/space/${id}/lead-forms`,
  },
  {
    id: "webinars",
    labelKey: "webinars.navTitle",
    descriptionKey: "webinars.subtitle",
    icon: CalendarClockIcon,
    getLink: (id: string) => `/space/${id}/webinars`,
  },
  {
    id: "ru-integrations",
    labelKey: "ruIntegrations.title",
    descriptionKey: "ruIntegrations.description",
    icon: CreditCardIcon,
    getLink: (id: string) => `/space/${id}/ru-integrations`,
  },
  {
    id: "templates",
    labelKey: "templates.title",
    descriptionKey: "templates.description",
    icon: CopyIcon,
    getLink: (id: string) => `/space/${id}/templates`,
  },
  {
    id: "qr-code",
    labelKey: "qrCodeGenerator.title",
    descriptionKey: "qrCodeGenerator.description",
    icon: QrCodeIcon,
    getLink: (id: string) => `/space/${id}/qr-codes`,
  },
  {
    id: "reflinks",
    labelKey: "reflinks.title",
    descriptionKey: "reflinks.description",
    icon: LinkIcon,
    getLink: (id: string) => `/space/${id}/reflinks`,
  },
  {
    id: "magic-links",
    labelKey: "magicLinks.title",
    descriptionKey: "magicLinks.description",
    icon: Wand2Icon,
    getLink: (id: string) => `/space/${id}/magic-links`,
  },
  {
    id: "questionnaires",
    labelKey: "questionnaires.title",
    descriptionKey: "questionnaires.description",
    icon: CircleQuestionMarkIcon,
    getLink: (id: string) => `/space/${id}/questionnaires`,
  },
  {
    id: "appointment",
    labelKey: "appointmentScheduling.title",
    descriptionKey: "appointmentScheduling.description",
    icon: CalendarIcon,
    getLink: (id: string) => `/space/${id}/appointment-calendars`,
  },
  {
    id: "ecommerce",
    labelKey: "ecommerce.title",
    descriptionKey: "ecommerce.description",
    icon: CardSimIcon,
    getLink: (id: string) => `/space/${id}/products`,
  },
  {
    id: "coupons",
    labelKey: "coupons.title",
    descriptionKey: "coupons.description",
    icon: TicketPercentIcon,
    getLink: (id: string) => `/space/${id}/topic-coupons`,
  },
  {
    id: "dynamic-image",
    labelKey: "dynamicImages.title",
    descriptionKey: "dynamicImages.description",
    icon: ImagesIcon,
    getLink: (id: string) => `/space/${id}/dynamic-images`,
  },
  {
    id: "minigames",
    labelKey: "minigames.title",
    descriptionKey: "minigames.description",
    icon: Gamepad2Icon,
    getLink: (id: string) => `/space/${id}/minigames`,
  },
  {
    id: "instagram-comment",
    labelKey: "instagramCommentAutomation.title",
    descriptionKey: "instagramCommentAutomation.description",
    icon: SiInstagram,
    getLink: (id: string) => `/space/${id}/ig-comments`,
  },
  {
    id: "instagram-story",
    labelKey: "instagramStoryAutomation.title",
    descriptionKey: "instagramStoryAutomation.description",
    icon: SiInstagram,
    getLink: (id: string) => `/space/${id}/ig-stories`,
  },
  {
    id: "facebook-comment",
    labelKey: "facebookCommentAutomation.title",
    descriptionKey: "facebookCommentAutomation.description",
    icon: SiFacebook,
    getLink: (id: string) => `/space/${id}/fb-comments`,
  },
  {
    id: "facebook-lead-ads",
    labelKey: "facebookLeadAdsAutomation.title",
    descriptionKey: "facebookLeadAdsAutomation.description",
    icon: SiFacebook,
    getLink: (id: string) => `/space/${id}/fb-lead-ads`,
  },
  {
    id: "facebook-marketing-messages",
    labelKey: "facebookMarketingMessages.title",
    descriptionKey: "facebookMarketingMessages.description",
    icon: SiFacebook,
    getLink: (id: string) => `/space/${id}/fb-marketing-messages`,
  },
  {
    id: "click-to-message-ads",
    labelKey: "clickToMessageAds.title",
    descriptionKey: "clickToMessageAds.description",
    icon: MegaphoneIcon,
    permission: "superAdmin",
    getLink: (id: string) => buildMessagingAdsToolPath({ workspaceId: id }),
  },
  {
    id: "threads-comment",
    labelKey: "threadsCommentAutomation.title",
    descriptionKey: "threadsCommentAutomation.description",
    icon: SiThreads,
    // Threads is still awaiting Meta's API approval, so this card only shows
    // for the preview allowlist (`lib/workspace/preview-channels.ts`), the
    // same gate that hides the channel itself. Drop the flag once approved.
    previewOnly: true,
    getLink: (id: string) => `/space/${id}/threads-comments`,
  },
  {
    id: "tiktok-comment",
    labelKey: "tiktokCommentAutomation.title",
    descriptionKey: "tiktokCommentAutomation.description",
    icon: SiTiktok,
    // TikTok delivers comment events within five minutes rather than in real
    // time, and the write scopes are still pending approval — the card is
    // marked Beta so the delay reads as a known limitation, not a fault.
    beta: true,
    getLink: (id: string) => `/space/${id}/tiktok-comments`,
  },
] as const

type ToolsListProps = {
  /**
   * The current member's permissions — may be a partial object (the jsonb
   * column defaults to `{}`), which `hasWorkspacePermission` treats as
   * fail-closed, exactly like the sidebar's nav filtering (`app-sidebar.tsx`).
   */
  permissions: WorkspaceMemberPermissions
  /**
   * Whether the signed-in user is on the preview allowlist
   * (`lib/workspace/preview-channels.ts`) and may see cards for channels still
   * awaiting provider approval. Defaults to `false` so a call site that
   * forgets to resolve it hides those cards rather than leaking them.
   */
  canSeePreviewTools?: boolean
}

/**
 * A config entry declares the permission that gates its card (only
 * `click-to-message-ads` today, `superAdmin`); entries without one are
 * visible to everyone who can open the Tools page. Reuses the app-wide
 * `hasWorkspacePermission` check rather than a local visibility table so a
 * future gated card only needs a `permission` field, and an unknown flag
 * hides the card instead of leaking it.
 */
export function canShowTool(
  permission: WorkspacePermissionKey | undefined,
  permissions: WorkspaceMemberPermissions,
): boolean {
  return !permission || hasWorkspacePermission(permissions, permission)
}

/**
 * A card flagged `previewOnly` belongs to a channel whose provider approval is
 * still pending (today: Threads) — it stays hidden until the signed-in user is
 * on the preview allowlist, independently of workspace permissions.
 */
export function canShowPreviewTool(
  previewOnly: boolean,
  canSeePreviewTools: boolean,
): boolean {
  return !previewOnly || canSeePreviewTools
}

const CORE_TOOL_IDS = new Set<string>([
  "mini-landings",
  "lead-forms",
  "webinars",
  "ru-integrations",
  "templates",
  "qr-code",
  "reflinks",
  "magic-links",
  "questionnaires",
  "appointment",
  "dynamic-image",
])

export const ToolsList = ({
  permissions,
  canSeePreviewTools = false,
}: ToolsListProps) => {
  const workspaceId = useWorkspaceId()
  const t = useTranslations()
  const router = useRouter()

  const tools = useMemo(
    () =>
      TOOLS_CONFIG.filter((config) => {
        const permission =
          "permission" in config ? config.permission : undefined
        const previewOnly =
          "previewOnly" in config ? Boolean(config.previewOnly) : false
        return (
          canShowTool(permission, permissions) &&
          canShowPreviewTool(previewOnly, canSeePreviewTools)
        )
      }).map((config) => ({
        id: config.id,
        label: t(config.labelKey),
        description: t(config.descriptionKey),
        icon: config.icon,
        beta: "beta" in config ? Boolean(config.beta) : false,
        link: config.getLink(workspaceId.toString()),
      })),
    [t, workspaceId, permissions, canSeePreviewTools],
  )

  const handleCardClick = useCallback(
    (link: string | undefined) => {
      if (link) {
        router.push(link)
      }
    },
    [router],
  )

  const handleCardKeyDown = useCallback(
    (link: string | undefined, e: React.KeyboardEvent) => {
      if (!link) {
        return
      }
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault()
        router.push(link)
      }
    },
    [router],
  )

  const coreTools = useMemo(
    () => tools.filter((tool) => CORE_TOOL_IDS.has(tool.id)),
    [tools],
  )
  const secondaryTools = useMemo(
    () => tools.filter((tool) => !CORE_TOOL_IDS.has(tool.id)),
    [tools],
  )

  const renderToolCard = (tool: (typeof tools)[number]) => (
    <Card
      aria-label={tool.label}
      className={cn(
        "group cursor-pointer transition-all hover:border-primary/40 hover:shadow-sm",
      )}
      key={tool.id}
      onClick={() => handleCardClick(tool.link)}
      onKeyDown={(e) => handleCardKeyDown(tool.link, e)}
      role="button"
      tabIndex={0}
    >
      <CardContent className="flex items-start gap-3.5">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary transition-colors group-hover:bg-primary/15">
          <tool.icon size={20} />
        </div>
        <div className="min-w-0 flex-1 space-y-1 text-start">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-semibold text-sm leading-snug">{tool.label}</h3>
            {tool.beta ? (
              <Badge className="uppercase" variant="secondary">
                {t("tools.beta")}
              </Badge>
            ) : null}
          </div>
          <p className="line-clamp-4 text-muted-foreground text-xs leading-relaxed">
            {tool.description}
          </p>
        </div>
      </CardContent>
    </Card>
  )

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {coreTools.map(renderToolCard)}
      </div>

      {secondaryTools.length > 0 && (
        <details className="group mt-2 rounded-xl border bg-card/60 p-4">
          <summary className="flex cursor-pointer select-none list-none items-center justify-between gap-3 font-medium text-foreground text-sm [&::-webkit-details-marker]:hidden">
            <div className="flex items-center gap-2">
              <span>Международные соцсети и дополнительные модули</span>
              <Badge variant="secondary">{secondaryTools.length}</Badge>
            </div>
            <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-open:rotate-180" />
          </summary>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {secondaryTools.map(renderToolCard)}
          </div>
        </details>
      )}
    </div>
  )
}
