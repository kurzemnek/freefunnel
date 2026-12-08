"use client"

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@chatbotx.io/ui/components/ui/alert-dialog"
import { Badge } from "@chatbotx.io/ui/components/ui/badge"
import { Button } from "@chatbotx.io/ui/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@chatbotx.io/ui/components/ui/card"
import { Checkbox } from "@chatbotx.io/ui/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@chatbotx.io/ui/components/ui/dialog"
import { Input } from "@chatbotx.io/ui/components/ui/input"
import { Label } from "@chatbotx.io/ui/components/ui/label"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@chatbotx.io/ui/components/ui/table"
import {
  Loader2Icon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
  UsersIcon,
} from "lucide-react"
import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"
import { toast } from "sonner"
import {
  createInboxTeamAction,
  deleteInboxTeamAction,
  updateInboxTeamAction,
} from "./actions"

export type WorkspaceMemberOption = {
  userId: string
  name: string | null
  email: string
  role: string
}

export type InboxTeamMemberView = {
  userId: string
  name: string | null
  email: string
}

export type InboxTeamViewItem = {
  id: string
  name: string
  createdAt: string
  members: InboxTeamMemberView[]
}

type InboxTeamsViewProps = {
  workspaceId: string
  teams: InboxTeamViewItem[]
  workspaceMembers: WorkspaceMemberOption[]
}

export function InboxTeamsView({
  workspaceId,
  teams,
  workspaceMembers,
}: InboxTeamsViewProps) {
  const router = useRouter()
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingTeam, setEditingTeam] = useState<InboxTeamViewItem | null>(null)
  const [teamName, setTeamName] = useState("")
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([])
  const [deleteTarget, setDeleteTarget] = useState<InboxTeamViewItem | null>(
    null,
  )
  const [isSaving, startSaveTransition] = useTransition()
  const [isDeleting, startDeleteTransition] = useTransition()

  const openCreateDialog = () => {
    setEditingTeam(null)
    setTeamName("")
    setSelectedUserIds([])
    setDialogOpen(true)
  }

  const openEditDialog = (team: InboxTeamViewItem) => {
    setEditingTeam(team)
    setTeamName(team.name)
    setSelectedUserIds(team.members.map((member) => member.userId))
    setDialogOpen(true)
  }

  const toggleMember = (userId: string, checked: boolean) => {
    setSelectedUserIds((prev) => {
      if (checked) {
        return prev.includes(userId) ? prev : [...prev, userId]
      }
      return prev.filter((id) => id !== userId)
    })
  }

  const handleSave = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const trimmedName = teamName.trim()
    if (!trimmedName) {
      toast.error("Укажите название команды")
      return
    }

    startSaveTransition(async () => {
      const result = editingTeam
        ? await updateInboxTeamAction(workspaceId, {
            inboxTeamId: editingTeam.id,
            name: trimmedName,
            userIds: selectedUserIds,
          })
        : await createInboxTeamAction(workspaceId, {
            name: trimmedName,
            userIds: selectedUserIds,
          })

      if (result?.serverError) {
        toast.error(result.serverError)
        return
      }
      if (result?.validationErrors) {
        toast.error("Проверьте корректность введённых данных")
        return
      }

      toast.success(
        editingTeam ? "Команда диалогов обновлена" : "Команда диалогов создана",
      )
      setDialogOpen(false)
      setEditingTeam(null)
      router.refresh()
    })
  }

  const handleConfirmDelete = () => {
    if (!deleteTarget) {
      return
    }

    startDeleteTransition(async () => {
      const result = await deleteInboxTeamAction(workspaceId, {
        inboxTeamId: deleteTarget.id,
      })

      if (result?.serverError) {
        toast.error(result.serverError)
        return
      }

      toast.success("Команда диалогов удалена")
      setDeleteTarget(null)
      router.refresh()
    })
  }

  return (
    <>
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1">
            <CardTitle className="font-bold text-xl">
              Команды диалогов
            </CardTitle>
            <CardDescription className="max-w-2xl">
              Группируйте операторов по отделам (например, Отдел продаж, Первая
              линия поддержки, Кураторы), чтобы распределять обращения в разделе
              «Диалоги».
            </CardDescription>
          </div>
          {teams.length > 0 && (
            <Button
              className="shrink-0"
              onClick={openCreateDialog}
              type="button"
            >
              <PlusIcon className="size-4" />
              Создать команду
            </Button>
          )}
        </CardHeader>

        <CardContent>
          {teams.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed px-6 py-12 text-center">
              <div className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <UsersIcon className="size-5" />
              </div>
              <div className="max-w-md space-y-1">
                <h3 className="font-medium text-base">
                  Пока нет созданных команд диалогов
                </h3>
                <p className="text-muted-foreground text-sm">
                  Создайте отделы операторов, чтобы назначать диалоги из шагов
                  сценария на нужную группу специалистов и фильтровать очереди
                  обращений в разделе «Диалоги».
                </p>
              </div>
              <Button
                className="mt-1"
                onClick={openCreateDialog}
                type="button"
                variant="default"
              >
                <PlusIcon className="size-4" />
                Создать первую команду
              </Button>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Команда</TableHead>
                    <TableHead>Операторы</TableHead>
                    <TableHead className="w-32">Участников</TableHead>
                    <TableHead className="w-36 text-right">Действия</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {teams.map((team) => (
                    <TableRow key={team.id}>
                      <TableCell className="font-medium">{team.name}</TableCell>
                      <TableCell>
                        {team.members.length === 0 ? (
                          <span className="text-muted-foreground text-xs">
                            Операторы не выбраны
                          </span>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {team.members.map((member) => (
                              <Badge key={member.userId} variant="secondary">
                                {member.name?.trim() || member.email}
                              </Badge>
                            ))}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="tabular-nums">
                        {team.members.length}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            aria-label={`Редактировать команду ${team.name}`}
                            onClick={() => openEditDialog(team)}
                            size="sm"
                            type="button"
                            variant="outline"
                          >
                            <PencilIcon className="size-3.5" />
                            Изменить
                          </Button>
                          <Button
                            aria-label={`Удалить команду ${team.name}`}
                            onClick={() => setDeleteTarget(team)}
                            size="sm"
                            type="button"
                            variant="ghost"
                          >
                            <Trash2Icon className="size-4 text-destructive" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog onOpenChange={setDialogOpen} open={dialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {editingTeam
                ? "Редактировать команду диалогов"
                : "Новая команда диалогов"}
            </DialogTitle>
            <DialogDescription>
              Укажите название отдела и отметьте участников воркспейса, которые
              будут получать обращения этой команды.
            </DialogDescription>
          </DialogHeader>

          <form className="space-y-4" onSubmit={handleSave}>
            <div className="space-y-2">
              <Label htmlFor="inbox-team-name">Название команды</Label>
              <Input
                autoFocus
                disabled={isSaving}
                id="inbox-team-name"
                maxLength={120}
                onChange={(event) => setTeamName(event.target.value)}
                placeholder="Например: Отдел продаж"
                required
                value={teamName}
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Label>Операторы команды ({selectedUserIds.length})</Label>
                {workspaceMembers.length > 0 && (
                  <Button
                    className="h-auto px-2 py-0.5 text-xs"
                    disabled={isSaving}
                    onClick={() => {
                      if (selectedUserIds.length === workspaceMembers.length) {
                        setSelectedUserIds([])
                      } else {
                        setSelectedUserIds(
                          workspaceMembers.map((member) => member.userId),
                        )
                      }
                    }}
                    size="sm"
                    type="button"
                    variant="ghost"
                  >
                    {selectedUserIds.length === workspaceMembers.length
                      ? "Снять отметки"
                      : "Выбрать всех"}
                  </Button>
                )}
              </div>

              {workspaceMembers.length === 0 ? (
                <div className="rounded-md border border-dashed p-3 text-muted-foreground text-xs">
                  В воркспейсе пока нет доступных операторов.
                </div>
              ) : (
                <div className="max-h-60 divide-y overflow-y-auto rounded-md border">
                  {workspaceMembers.map((member) => {
                    const checked = selectedUserIds.includes(member.userId)
                    const checkboxId = `team-member-${member.userId}`
                    return (
                      <label
                        className="flex cursor-pointer items-center gap-3 px-3 py-2.5 transition-colors hover:bg-muted/50"
                        htmlFor={checkboxId}
                        key={member.userId}
                      >
                        <Checkbox
                          checked={checked}
                          disabled={isSaving}
                          id={checkboxId}
                          onCheckedChange={(nextChecked) =>
                            toggleMember(member.userId, Boolean(nextChecked))
                          }
                        />
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-medium text-sm">
                            {member.name?.trim() || member.email}
                          </div>
                          {member.name?.trim() && (
                            <div className="truncate text-muted-foreground text-xs">
                              {member.email}
                            </div>
                          )}
                        </div>
                        {member.role === "owner" && (
                          <Badge className="shrink-0" variant="outline">
                            Владелец
                          </Badge>
                        )}
                      </label>
                    )
                  })}
                </div>
              )}
            </div>

            <DialogFooter>
              <Button
                disabled={isSaving}
                onClick={() => setDialogOpen(false)}
                type="button"
                variant="outline"
              >
                Отмена
              </Button>
              <Button disabled={isSaving || !teamName.trim()} type="submit">
                {isSaving && <Loader2Icon className="size-4 animate-spin" />}
                {editingTeam ? "Сохранить изменения" : "Создать команду"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog
        onOpenChange={(nextOpen) => {
          if (!(nextOpen || isDeleting)) {
            setDeleteTarget(null)
          }
        }}
        open={Boolean(deleteTarget)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить команду диалогов?</AlertDialogTitle>
            <AlertDialogDescription>
              Команда «{deleteTarget?.name}» будет удалена. Сами учётные записи
              операторов и переписки в разделе «Диалоги» сохранятся.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Отмена</AlertDialogCancel>
            <Button
              disabled={isDeleting}
              onClick={handleConfirmDelete}
              type="button"
              variant="destructive"
            >
              {isDeleting && <Loader2Icon className="size-4 animate-spin" />}
              Удалить
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
