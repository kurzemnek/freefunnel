import { getIdFromParams } from "@chatbotx.io/utils"
import { notFound, redirect } from "next/navigation"

export default async function AgentsPage(props: {
  params: Promise<{ workspaceId: string }>
}) {
  const workspaceId = getIdFromParams(await props.params, "workspaceId")
  if (!workspaceId) {
    return notFound()
  }

  redirect(`/space/${workspaceId}/settings/admins`)
}
