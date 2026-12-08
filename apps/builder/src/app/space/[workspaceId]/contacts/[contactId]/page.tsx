import { db } from "@chatbotx.io/database/client"
import { Badge } from "@chatbotx.io/ui/components/ui/badge"
import { buttonVariants } from "@chatbotx.io/ui/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@chatbotx.io/ui/components/ui/card"
import { getIdFromParams } from "@chatbotx.io/utils"
import {
  ArrowLeftIcon,
  CalendarIcon,
  MailIcon,
  PhoneIcon,
  StickyNoteIcon,
  TagIcon,
  UserIcon,
} from "lucide-react"
import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { AppBreadcrumb } from "@/components/app-breadcrumb"
import {
  maskContactEmailAndPhone,
  requireContactPermissionScope,
} from "@/features/contacts/permissions"
import { requireContactsAccess } from "@/lib/auth/require-workspace-permission"

export default async function ContactDetailPage(props: {
  params: Promise<{ workspaceId: string; contactId: string }>
}) {
  const resolvedParams = await props.params
  const workspaceId = getIdFromParams(resolvedParams, "workspaceId")
  const contactId = getIdFromParams(resolvedParams, "contactId")

  if (!(workspaceId && contactId)) {
    return notFound()
  }

  await requireContactsAccess(workspaceId)
  const contactPermissionScope =
    await requireContactPermissionScope(workspaceId)

  const contact = await db.query.contactModel.findFirst({
    where: {
      id: contactId,
      workspaceId,
    },
    with: {
      tags: true,
      contactNotes: true,
    },
  })

  if (!contact) {
    return notFound()
  }

  const latestConversation = await db.query.conversationModel.findFirst({
    where: {
      contactId,
      workspaceId,
      ...(contactPermissionScope.restrictToAssignedUserId
        ? { assignedUserId: contactPermissionScope.restrictToAssignedUserId }
        : {}),
    },
    orderBy: {
      updatedAt: "desc",
    },
  })

  if (contactPermissionScope.restrictToAssignedUserId && !latestConversation) {
    return notFound()
  }

  if (latestConversation) {
    redirect(
      `/space/${workspaceId}/inbox?conversationId=${latestConversation.id}`,
    )
  }

  const safeContact = contactPermissionScope.canViewEmailAndPhone
    ? contact
    : maskContactEmailAndPhone(contact)

  const displayName =
    safeContact.fullName?.trim() ||
    [safeContact.firstName, safeContact.lastName]
      .filter(Boolean)
      .join(" ")
      .trim() ||
    safeContact.phoneNumber ||
    safeContact.email ||
    `Контакт #${safeContact.id}`

  const activeTags = contact.tags.filter((tag) => !tag.deletedAt)
  const notes = [...contact.contactNotes].sort(
    (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
  )

  const formattedCreatedAt = new Intl.DateTimeFormat("ru-RU", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(contact.createdAt)

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <AppBreadcrumb
          items={[
            { label: "Контакты", href: `/space/${workspaceId}/contacts` },
            { label: displayName },
          ]}
        />
        <Link
          className={buttonVariants({ size: "sm", variant: "outline" })}
          href={`/space/${workspaceId}/contacts`}
        >
          <ArrowLeftIcon className="size-4" />
          Ко всем контактам
        </Link>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-start gap-3">
            <div className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
              <UserIcon className="size-5" />
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <CardTitle className="truncate font-bold text-xl">
                {displayName}
              </CardTitle>
              <CardDescription>
                Контакт создан до старта диалога в мессенджере. Как только
                подписчик напишет боту, карточка автоматически откроется во
                Входящих.
              </CardDescription>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="space-y-1 rounded-lg border p-3.5">
              <div className="flex items-center gap-1.5 text-muted-foreground text-xs">
                <PhoneIcon className="size-3.5" />
                Телефон
              </div>
              <div className="font-medium text-sm">
                {safeContact.phoneNumber || "Не указан"}
              </div>
            </div>

            <div className="space-y-1 rounded-lg border p-3.5">
              <div className="flex items-center gap-1.5 text-muted-foreground text-xs">
                <MailIcon className="size-3.5" />
                Email
              </div>
              <div className="truncate font-medium text-sm">
                {safeContact.email || "Не указан"}
              </div>
            </div>

            <div className="space-y-1 rounded-lg border p-3.5">
              <div className="flex items-center gap-1.5 text-muted-foreground text-xs">
                <CalendarIcon className="size-3.5" />
                Дата добавления
              </div>
              <div className="font-medium text-sm">{formattedCreatedAt}</div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-1.5 font-medium text-sm">
              <TagIcon className="size-4 text-muted-foreground" />
              Теги
            </div>
            {activeTags.length === 0 ? (
              <p className="text-muted-foreground text-sm">Теги не назначены</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {activeTags.map((tag) => (
                  <Badge key={tag.id} variant="secondary">
                    {tag.name}
                  </Badge>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-1.5 font-medium text-sm">
              <StickyNoteIcon className="size-4 text-muted-foreground" />
              Заметки CRM
            </div>
            {notes.length === 0 ? (
              <p className="text-muted-foreground text-sm">
                Заметок по контакту пока нет
              </p>
            ) : (
              <div className="space-y-2">
                {notes.map((note) => (
                  <div
                    className="rounded-lg border bg-muted/30 p-3 text-sm"
                    key={note.id}
                  >
                    <p className="whitespace-pre-wrap">{note.text}</p>
                    <div className="mt-1.5 text-muted-foreground text-xs">
                      {new Intl.DateTimeFormat("ru-RU", {
                        dateStyle: "short",
                        timeStyle: "short",
                      }).format(note.createdAt)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
