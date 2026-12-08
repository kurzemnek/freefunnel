import { notFound } from "next/navigation"
import type { ReactNode } from "react"
import { isCloud } from "@/env"
import { ManageLayout } from "@/features/manage/manage-layout"
import { enforcePasswordCurrent } from "@/lib/auth/require-password-current"
import { getCurrentUser } from "@/lib/auth/utils"

export default async function ManageLayoutPage({
  children,
}: {
  children: ReactNode
}) {
  const user = await getCurrentUser()
  if (!user) {
    return notFound()
  }

  enforcePasswordCurrent(user)

  if (!isCloud()) {
    return notFound()
  }

  return <ManageLayout sidebar={null}>{children}</ManageLayout>
}
