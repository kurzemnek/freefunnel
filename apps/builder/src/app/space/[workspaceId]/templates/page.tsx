import { funnelLeadService, templateService } from "@chatbotx.io/business"
import { buttonVariants } from "@chatbotx.io/ui/components/ui/button"
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@chatbotx.io/ui/components/ui/tabs"
import { PlusIcon } from "lucide-react"
import Link from "next/link"
import { getTranslations } from "next-intl/server"
import { AppBreadcrumb } from "@/components/app-breadcrumb"
import { PageHeader } from "@/components/page-header"
import { StarterTemplatesBanner } from "@/features/starter-templates/starter-templates-banner"
import {
  ExportBundleDialog,
  ImportBundleDialog,
} from "@/features/templates/components/community-bundle-dialogs"
import { TemplatesTable } from "@/features/templates/components/templates-table"
import { hasWorkspacePermission } from "@/lib/auth/permission-routes"
import { resolveGuardedWorkspaceId } from "@/lib/auth/require-workspace-permission"
import { getCurrentUserAndTargetWorkspace } from "@/lib/auth/utils"

export default async function TemplatesPage({
  params,
}: {
  params: Promise<{ workspaceId: string }>
}) {
  const workspaceId = await resolveGuardedWorkspaceId(params, "flows")

  const [t, userAndWorkspace, templates, selectableFlows, miniLandingForms] =
    await Promise.all([
      getTranslations(),
      getCurrentUserAndTargetWorkspace(workspaceId),
      templateService.list(workspaceId),
      templateService.listSelectableResources({
        workspaceId,
        category: "flows",
        limit: 200,
      }),
      funnelLeadService.listForms(workspaceId, "mini_landing"),
    ])

  const isSuperAdmin = Boolean(
    userAndWorkspace &&
      hasWorkspacePermission(
        userAndWorkspace.targetWorkspaceMember.permissions,
        "superAdmin",
      ),
  )

  const flowOptions = selectableFlows.items.map((item) => ({
    id: item.id,
    name: item.name,
    folderName: item.folderName,
  }))

  const miniLandingOptions = miniLandingForms.map((form) => ({
    id: form.id,
    name: form.name,
    slug: form.slug,
  }))

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        actions={
          <>
            <ImportBundleDialog workspaceId={workspaceId} />
            <ExportBundleDialog
              defaultAuthorName={userAndWorkspace?.targetWorkspace.name ?? ""}
              flows={flowOptions}
              miniLandings={miniLandingOptions}
              workspaceId={workspaceId}
            />
          </>
        }
        breadcrumb={
          <AppBreadcrumb
            items={[
              { label: t("tools.title"), href: `/space/${workspaceId}/tools` },
              { label: "Шаблоны воронок", href: "" },
            ]}
          />
        }
        description="Выберите готовую связку с предпросмотром шагов, обменивайтесь кодами воронок с другими серверами FreeFunnel или управляйте собственными шаблонами пространства."
        title="Шаблоны воронок"
      />

      <Tabs className="gap-5" defaultValue="starter">
        <TabsList className="w-fit">
          <TabsTrigger value="starter">Готовые связки (10)</TabsTrigger>
          <TabsTrigger value="workspace">
            Мои шаблоны ({templates.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="starter">
          <StarterTemplatesBanner workspaceId={workspaceId} />
        </TabsContent>

        <TabsContent className="space-y-4" value="workspace">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-muted-foreground text-sm">
              {t("templates.description")}
            </p>
            <div className="flex flex-wrap gap-2">
              <Link
                className={buttonVariants({ size: "sm", variant: "outline" })}
                href={`/space/${workspaceId}/templates/installs`}
              >
                {t("templates.installs.title")}
              </Link>
              {isSuperAdmin && (
                <Link
                  className={buttonVariants({ size: "sm", variant: "default" })}
                  href={`/space/${workspaceId}/templates/create`}
                >
                  <PlusIcon className="size-4" />
                  {t("actions.create")}
                </Link>
              )}
            </div>
          </div>

          <TemplatesTable
            isSuperAdmin={isSuperAdmin}
            templates={templates}
            workspaceId={workspaceId}
          />
        </TabsContent>
      </Tabs>
    </div>
  )
}
