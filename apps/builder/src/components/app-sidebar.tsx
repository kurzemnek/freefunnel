"use client"

import type { WorkspaceMemberPermissions } from "@chatbotx.io/database/partials"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
} from "@chatbotx.io/ui/components/ui/sidebar"
import {
  AtomIcon,
  BrainIcon,
  CalendarClockIcon,
  ChartPieIcon,
  ChevronsRight,
  CreditCardIcon,
  FileSpreadsheetIcon,
  LightbulbIcon,
  type LucideIcon,
  MessageCircleMoreIcon,
  PhoneCallIcon,
  RadioIcon,
  RocketIcon,
  SlidersHorizontalIcon,
  SmartphoneIcon,
  TerminalIcon,
  UsersIcon,
  WebhookIcon,
  WorkflowIcon,
  WrenchIcon,
} from "lucide-react"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useLocale, useTranslations } from "next-intl"
import type { ComponentProps } from "react"
import { BrandIcon } from "@/components/brand-icon"
import { NavHelp } from "@/components/nav-help"
import { NavMain } from "@/components/nav-main"
import { NavUsage, type QuotaSummary } from "@/components/nav-usage"
import { NavUser } from "@/components/nav-user"
import { WorkspaceSwitcher } from "@/components/workspace-switcher"
import type { WorkspaceResource } from "@/features/workspaces/schema/resource"
import { authClient } from "@/lib/auth/auth-client"
import {
  hasContactsAccess,
  hasWorkspacePermission,
  PERMISSION_NAV,
  type WorkspacePermissionKey,
} from "@/lib/auth/permission-routes"

type SidebarNavItem = {
  title: string
  url: string
  icon: LucideIcon
  permission: WorkspacePermissionKey
  isActive?: boolean
  /** Only present for items with an extra visibility rule beyond the
   * permission check below — computed once in the workspace layout via
   * `resolveWorkspaceRealtimeGates`. */
  visible?: boolean
}

type SidebarNavGroup = {
  id: string
  label: string
  items: SidebarNavItem[]
}

const SETTINGS_GENERAL_URL_SEGMENT = "/settings/general"

export function AppSidebar({
  workspaceId,
  allWorkspaces,
  callHistoryNavVisible,
  isSuperAdmin,
  isPlatformAdmin,
  permissions,
  quota,
  scheduledForDeletion = false,
  ...props
}: ComponentProps<typeof Sidebar> & {
  workspaceId: string
  allWorkspaces: WorkspaceResource[]
  /** Gates the Calls nav item: call-history permission AND a connected
   * call-capable channel. */
  callHistoryNavVisible: boolean
  isSuperAdmin?: boolean
  isPlatformAdmin?: boolean
  // Runtime may be a partial object (the jsonb column defaults to `{}`);
  // `hasWorkspacePermission` fails closed on any missing flag.
  permissions: WorkspaceMemberPermissions
  quota: QuotaSummary
  scheduledForDeletion?: boolean
}) {
  const t = useTranslations()
  const locale = useLocale()
  const pathname = usePathname()
  const isRu = locale.startsWith("ru")
  const { data: session } = authClient.useSession()

  const user = {
    name: session?.user.name ?? "",
    email: session?.user.email ?? "",
    avatar: session?.user.image ?? "",
  }

  const rawGroups: SidebarNavGroup[] = [
    {
      id: "overview",
      label: isRu ? "Обзор и база" : "Overview & Contacts",
      items: [
        {
          title: t("gettingStarted.navTitle"),
          url: `/space/${workspaceId}/getting-started`,
          icon: RocketIcon,
          permission: PERMISSION_NAV.flows,
        },
        {
          title: t("fields.analytics.label"),
          url: `/space/${workspaceId}/dashboard`,
          icon: ChartPieIcon,
          permission: PERMISSION_NAV.dashboard,
        },
        {
          title: t("fields.inbox.label"),
          url: `/space/${workspaceId}/inbox`,
          icon: MessageCircleMoreIcon,
          permission: PERMISSION_NAV.contacts,
        },
        {
          title: t("fields.contacts.label"),
          url: `/space/${workspaceId}/contacts`,
          icon: UsersIcon,
          permission: PERMISSION_NAV.contacts,
        },
        {
          title: t("whatsapp.calls.page.title"),
          url: `/space/${workspaceId}/calls`,
          icon: PhoneCallIcon,
          permission: PERMISSION_NAV.contacts,
          visible: callHistoryNavVisible,
        },
      ],
    },
    {
      id: "funnels",
      label: isRu ? "Воронки и трафик" : "Funnels & Traffic",
      items: [
        {
          title: t("fields.flows.label"),
          url: `/space/${workspaceId}/flows`,
          icon: WorkflowIcon,
          permission: PERMISSION_NAV.flows,
        },
        {
          title: t("miniLandings.navTitle"),
          url: `/space/${workspaceId}/mini-landings`,
          icon: SmartphoneIcon,
          permission: PERMISSION_NAV.flows,
        },
        {
          title: t("leadForms.navTitle"),
          url: `/space/${workspaceId}/lead-forms`,
          icon: FileSpreadsheetIcon,
          permission: PERMISSION_NAV.flows,
        },
        {
          title: t("webinars.navTitle"),
          url: `/space/${workspaceId}/webinars`,
          icon: CalendarClockIcon,
          permission: PERMISSION_NAV.flows,
        },
        {
          title: t("ruIntegrations.navTitle"),
          url: `/space/${workspaceId}/ru-integrations`,
          icon: CreditCardIcon,
          permission: PERMISSION_NAV.flows,
        },
        {
          title: t("broadcasts.title"),
          url: `/space/${workspaceId}/broadcasts`,
          icon: RadioIcon,
          permission: PERMISSION_NAV.broadcasts,
        },
        {
          title: t("sequences.title"),
          url: `/space/${workspaceId}/sequences`,
          icon: ChevronsRight,
          permission: PERMISSION_NAV.sequences,
        },
      ],
    },
    {
      id: "ai-automation",
      label: isRu ? "ИИ и автоматизация" : "AI & Automation",
      items: [
        {
          title: t("aiAgent.title"),
          url: `/space/${workspaceId}/ai-agents`,
          icon: BrainIcon,
          permission: PERMISSION_NAV.flows,
        },
        {
          title: t("keywords.title"),
          url: `/space/${workspaceId}/automated-responses`,
          icon: AtomIcon,
          permission: "superAdmin",
        },
        {
          title: t("triggers.title"),
          url: `/space/${workspaceId}/triggers`,
          icon: LightbulbIcon,
          permission: "superAdmin",
        },
        {
          title: t("webhooks.title"),
          url: `/space/${workspaceId}/webhooks`,
          icon: WebhookIcon,
          permission: "superAdmin",
        },
        {
          title: isRu ? "MCP и API" : "MCP & API",
          url: `/space/${workspaceId}/ai-control`,
          icon: TerminalIcon,
          permission: "superAdmin",
        },
      ],
    },
    {
      id: "system",
      label: isRu ? "Система" : "System",
      items: [
        {
          title: t("tools.title"),
          url: `/space/${workspaceId}/tools`,
          icon: WrenchIcon,
          permission: PERMISSION_NAV.flows,
        },
        {
          title: t("settings.title"),
          url: `/space/${workspaceId}/settings/general`,
          icon: SlidersHorizontalIcon,
          permission: "superAdmin",
          isActive: pathname.startsWith(`/space/${workspaceId}/settings/`),
        },
      ],
    },
  ]

  const isNavItemVisible = (item: SidebarNavItem): boolean => {
    // `visible` overrides the default single-permission gate below for an
    // item whose rule isn't a plain permission flag (Calls, see
    // `callHistoryNavVisible`).
    if (item.visible !== undefined) {
      return item.visible
    }
    // Items gated on the `contacts` flag (Contacts, Inbox) use the shared
    // contacts-access rule, which also admits assigned-only members.
    if (item.permission === PERMISSION_NAV.contacts) {
      return hasContactsAccess(permissions)
    }
    return hasWorkspacePermission(permissions, item.permission)
  }

  const navGroups = rawGroups
    .map((group) => ({
      ...group,
      items: group.items.filter(isNavItemVisible).map((item) => ({
        ...item,
        disabled:
          scheduledForDeletion &&
          !item.url.endsWith(SETTINGS_GENERAL_URL_SEGMENT),
      })),
    }))
    .filter((group) => group.items.length > 0)

  return (
    <Sidebar collapsible="icon" {...props}>
      <SidebarHeader className="gap-0 px-0 py-0">
        <Link
          className="flex h-12 items-center justify-center border-b"
          href="/"
        >
          <BrandIcon alt="Brand" />
        </Link>
        <div className="border-b px-1">
          <WorkspaceSwitcher workspaces={allWorkspaces} />
        </div>
      </SidebarHeader>
      <SidebarContent>
        {navGroups.map((group) => (
          <NavMain
            disabledTooltip={t("workspace.deletion.navDisabledTooltip")}
            items={group.items}
            key={group.id}
            label={group.label}
          />
        ))}
      </SidebarContent>
      <SidebarFooter>
        <NavUsage
          metrics={quota.metrics}
          planStatus={quota.planStatus}
          trialEndsAt={quota.trialEndsAt}
        />
        <NavUser
          isPlatformAdmin={isPlatformAdmin}
          isSuperAdmin={isSuperAdmin}
          planName={quota.planName}
          user={user}
        />
        <NavHelp />
      </SidebarFooter>
    </Sidebar>
  )
}
