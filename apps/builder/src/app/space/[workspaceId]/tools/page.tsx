import { notFound } from "next/navigation"
import { getLocale, getTranslations } from "next-intl/server"
import { ToolsList } from "@/features/tools/tools-list"
import { resolveGuardedWorkspaceId } from "@/lib/auth/require-workspace-permission"
import { getCurrentUserAndTargetWorkspace } from "@/lib/auth/utils"
import { canSeePreviewChannels } from "@/lib/workspace/preview-channels"

export default async function ToolsPage({
  params,
}: {
  params: Promise<{ workspaceId: string }>
}) {
  const workspaceId = await resolveGuardedWorkspaceId(params, "flows")

  // `resolveGuardedWorkspaceId` only asserts the "flows" guard; the member's
  // permissions are needed again so permission-gated cards (e.g. Click to
  // Message Ads, superAdmin-only) can hide themselves. The lookup is
  // request-cached (`react.cache` in `lib/auth/utils.ts`), so this is not a
  // second round-trip. The guard above already 404s a non-member, so the
  // null branch is defensive.
  const [userAndWorkspace, t, locale, previewAllowed] = await Promise.all([
    getCurrentUserAndTargetWorkspace(workspaceId),
    getTranslations(),
    getLocale(),
    canSeePreviewChannels(),
  ])
  if (!userAndWorkspace) {
    notFound()
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="space-y-1">
        <h1 className="font-semibold text-2xl tracking-tight">
          {t("tools.title")}
        </h1>
        <p className="max-w-3xl text-muted-foreground text-sm">
          {locale === "ru"
            ? "Точки входа для рекламного трафика, формы с сайта, вебинары, приём оплат и механики вовлечения в мессенджерах."
            : "Traffic entry points, lead forms, webinars, payments, and messenger engagement tools."}
        </p>
      </div>

      <ToolsList
        canSeePreviewTools={previewAllowed}
        permissions={userAndWorkspace.targetWorkspaceMember.permissions}
      />
    </div>
  )
}
