import { getIdFromParams } from "@chatbotx.io/utils"
import { notFound } from "next/navigation"
import { getTranslations } from "next-intl/server"
import type { SearchParams } from "nuqs/server"
import { Suspense } from "react"
import { PageHeader } from "@/components/page-header"
import { EMPTY_CONTACT_FILTER } from "@/features/contact-filter"
import { ContactsTable } from "@/features/contacts/contacts-table"
import { CreateContactDialog } from "@/features/contacts/create-contact-dialog"
import { requireContactPermissionScope } from "@/features/contacts/permissions"
import { listContactsRSC } from "@/features/contacts/queries/list-contacts.queries"
import { listContactsRequest } from "@/features/contacts/schema/query"

import { requireContactsAccess } from "@/lib/auth/require-workspace-permission"

export default async function ContactsPage(props: {
  params: Promise<{ workspaceId: string }>
  searchParams: Promise<SearchParams>
}) {
  const workspaceId = getIdFromParams(await props.params, "workspaceId")
  if (!workspaceId) {
    return notFound()
  }
  await requireContactsAccess(workspaceId)
  const contactPermissionScope =
    await requireContactPermissionScope(workspaceId)

  const t = await getTranslations()
  const searchParams = await props.searchParams
  const { data: search } = listContactsRequest
    .omit({ workspaceId: true })
    .safeParse(searchParams)
  const initialContactFilter = search?.contactFilter ?? EMPTY_CONTACT_FILTER

  const promises = Promise.all([
    listContactsRSC({
      ...search,
      workspaceId,
    }),
  ])

  return (
    <div className="flex w-full flex-col gap-6">
      <PageHeader
        actions={<CreateContactDialog workspaceId={workspaceId} />}
        title={t("contacts.title")}
      />

      <Suspense>
        <ContactsTable
          canViewEmailAndPhone={contactPermissionScope.canViewEmailAndPhone}
          initialContactFilter={initialContactFilter}
          promises={promises}
          workspaceId={workspaceId}
        />
      </Suspense>
    </div>
  )
}
