"use client"

import { Button, buttonVariants } from "@chatbotx.io/ui/components/ui/button"
import { Checkbox } from "@chatbotx.io/ui/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@chatbotx.io/ui/components/ui/dialog"
import { Input } from "@chatbotx.io/ui/components/ui/input"
import { Label } from "@chatbotx.io/ui/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@chatbotx.io/ui/components/ui/select"
import {
  ExternalLinkIcon,
  Loader2Icon,
  PlayIcon,
  RefreshCwIcon,
  SearchIcon,
} from "lucide-react"
import { useAction } from "next-safe-action/hooks"
import { useState } from "react"
import { toast } from "sonner"
import {
  listFlowSelfTestTargetsAction,
  runSelfTestFlowAction,
} from "../actions/self-test-flow.action"

const LEADING_AT_RE = /^@/

type FlowOptionItem = {
  id: string
  name: string
  active: boolean
  isPublished: boolean
}

type TestContactItem = {
  id: string
  name: string
  phone: string | null
  channels: Array<{
    contactInboxId: string
    inboxId: string
    inboxName: string
    channel: "telegram" | "max"
    username: string | null
  }>
}

function formatChannelLabel(ch: TestContactItem["channels"][number]): string {
  if (ch.channel === "max") {
    return `MAX · ${ch.inboxName}`
  }
  return `Telegram · @${ch.inboxName.replace(LEADING_AT_RE, "")}`
}

type ConnectedBotLink = {
  id: string
  channel: "telegram" | "max"
  label: string
  url: string
}

export function SelfTestFlowDialog({ workspaceId }: { workspaceId: string }) {
  const [open, setOpen] = useState(false)
  const [flows, setFlows] = useState<FlowOptionItem[]>([])
  const [contacts, setContacts] = useState<TestContactItem[]>([])
  const [bots, setBots] = useState<ConnectedBotLink[]>([])
  const [search, setSearch] = useState("")
  const [selectedFlowId, setSelectedFlowId] = useState("")
  const [selectedContactId, setSelectedContactId] = useState("")
  const [selectedContactInboxId, setSelectedContactInboxId] = useState("")
  const [clearTags, setClearTags] = useState(true)

  const { executeAsync: executeLoadTargets, isPending: isLoadingTargets } =
    useAction(listFlowSelfTestTargetsAction.bind(null, workspaceId))

  const { executeAsync: executeRunTest, isPending: isSending } = useAction(
    runSelfTestFlowAction.bind(null, workspaceId),
  )

  const loadTargets = async (searchQuery?: string) => {
    const res = await executeLoadTargets({
      search: searchQuery?.trim() || undefined,
    })
    if (!res?.data) {
      return
    }
    const nextFlows = res.data.flows
    const nextContacts = res.data.contacts
    setFlows(nextFlows)
    setContacts(nextContacts)
    setBots(res.data.bots ?? [])

    setSelectedFlowId((prev) => {
      if (prev && nextFlows.some((f) => f.id === prev)) {
        return prev
      }
      return nextFlows.find((f) => f.isPublished)?.id ?? nextFlows[0]?.id ?? ""
    })

    setSelectedContactId((prev) => {
      const targetContact =
        nextContacts.find((c) => c.id === prev) ?? nextContacts[0]
      if (!targetContact) {
        setSelectedContactInboxId("")
        return ""
      }
      setSelectedContactInboxId((prevInbox) =>
        targetContact.channels.some((ch) => ch.contactInboxId === prevInbox)
          ? prevInbox
          : (targetContact.channels[0]?.contactInboxId ?? ""),
      )
      return targetContact.id
    })
  }

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen)
    if (nextOpen) {
      setSearch("")
      loadTargets("")
    }
  }

  const activeContact = contacts.find((c) => c.id === selectedContactId) ?? null
  const activeFlow = flows.find((f) => f.id === selectedFlowId) ?? null

  const handleSubmit = async () => {
    if (!selectedFlowId) {
      toast.error("Выберите сценарий для отправки")
      return
    }
    if (!selectedContactId) {
      toast.error("Выберите свой контакт в Telegram или MAX")
      return
    }

    const res = await executeRunTest({
      flowId: selectedFlowId,
      contactId: selectedContactId,
      contactInboxId: selectedContactInboxId || undefined,
      clearTags,
    })

    if (res?.serverError || res?.validationErrors) {
      toast.error(res.serverError ?? "Не удалось отправить сценарий в бот")
      return
    }

    const channelTitle = res?.data?.channel === "max" ? "MAX" : "Telegram"
    toast.success(
      `Сценарий отправлен вам в ${channelTitle} — откройте мессенджер`,
    )
    setOpen(false)
  }

  const flowSelectItems = flows.map((f) => ({
    value: f.id,
    label: f.isPublished ? f.name : `${f.name} (черновик — не опубликован)`,
  }))

  const contactSelectItems = contacts.map((c) => ({
    value: c.id,
    label: `${c.name} (${c.channels.map(formatChannelLabel).join(", ")})`,
  }))

  return (
    <Dialog onOpenChange={handleOpenChange} open={open}>
      <DialogTrigger
        render={
          <Button size="sm" type="button" variant="outline">
            <PlayIcon className="size-4" />
            Тест на себе
          </Button>
        }
      />
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Протестировать сценарий на себе</DialogTitle>
          <DialogDescription>
            Мгновенная отправка выбранного сценария в ваш личный диалог с ботом
            в Telegram или MAX с предварительным сбросом состояния воронки.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Сценарий для запуска</Label>
            {flows.length === 0 ? (
              <div className="rounded-lg border border-dashed p-3 text-muted-foreground text-xs">
                {isLoadingTargets
                  ? "Загружаем список сценариев..."
                  : "В этом воркспейсе пока нет созданных сценариев."}
              </div>
            ) : (
              <Select
                items={flowSelectItems}
                onValueChange={(val) => {
                  if (typeof val === "string") {
                    setSelectedFlowId(val)
                  }
                }}
                value={selectedFlowId}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {flowSelectItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            {activeFlow && !activeFlow.isPublished && (
              <p className="text-amber-600 text-xs dark:text-amber-400">
                Этот сценарий ещё не опубликован — откройте его в редакторе и
                нажмите «Опубликовать» перед отправкой.
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label>Поиск контакта (имя, @username, телефон)</Label>
            <div className="flex gap-2">
              <Input
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault()
                    loadTargets(search)
                  }
                }}
                placeholder="Найти свой аккаунт..."
                value={search}
              />
              <Button
                disabled={isLoadingTargets}
                onClick={() => loadTargets(search)}
                size="sm"
                type="button"
                variant="outline"
              >
                {isLoadingTargets ? (
                  <Loader2Icon className="size-4 animate-spin" />
                ) : (
                  <SearchIcon className="size-4" />
                )}
              </Button>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Ваш контакт в Telegram или MAX</Label>
            {contacts.length === 0 ? (
              <div className="space-y-3 rounded-lg border border-dashed p-3.5 text-muted-foreground text-xs leading-relaxed">
                <div>
                  {isLoadingTargets
                    ? "Загружаем подключённые контакты..."
                    : "Откройте своего бота в 1 клик и нажмите Start один раз — после этого ваш профиль появится здесь для мгновенной отправки любых сценариев:"}
                </div>
                {!isLoadingTargets && bots.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    {bots.map((bot) => (
                      <a
                        className={buttonVariants({
                          size: "sm",
                          variant: "outline",
                        })}
                        href={bot.url}
                        key={bot.id}
                        rel="noopener noreferrer"
                        target="_blank"
                      >
                        <span>Открыть {bot.label}</span>
                        <ExternalLinkIcon className="ml-1 size-3.5" />
                      </a>
                    ))}
                    <Button
                      onClick={() => loadTargets(search)}
                      size="sm"
                      type="button"
                      variant="ghost"
                    >
                      <RefreshCwIcon className="mr-1 size-3.5" />
                      Обновить
                    </Button>
                  </div>
                )}
              </div>
            ) : (
              <Select
                items={contactSelectItems}
                onValueChange={(val) => {
                  if (typeof val === "string") {
                    setSelectedContactId(val)
                    const found = contacts.find((c) => c.id === val)
                    setSelectedContactInboxId(
                      found?.channels[0]?.contactInboxId ?? "",
                    )
                  }
                }}
                value={selectedContactId}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {contactSelectItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>

          {activeContact && activeContact.channels.length > 1 && (
            <div className="space-y-1.5">
              <Label>Канал доставки</Label>
              <Select
                items={activeContact.channels.map((ch) => ({
                  value: ch.contactInboxId,
                  label: formatChannelLabel(ch),
                }))}
                onValueChange={(val) => {
                  if (typeof val === "string") {
                    setSelectedContactInboxId(val)
                  }
                }}
                value={selectedContactInboxId}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {activeContact.channels.map((ch) => (
                    <SelectItem
                      key={ch.contactInboxId}
                      value={ch.contactInboxId}
                    >
                      {formatChannelLabel(ch)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <label
            className="flex cursor-pointer items-start gap-3 rounded-lg border p-3"
            htmlFor="self-test-flow-clear-tags"
          >
            <Checkbox
              checked={clearTags}
              className="mt-0.5"
              id="self-test-flow-clear-tags"
              onCheckedChange={(checked) => setClearTags(Boolean(checked))}
            />
            <div className="space-y-0.5 leading-snug">
              <div className="font-medium text-xs">
                Очистить мои теги и таймеры перед запуском
              </div>
              <div className="text-[11px] text-muted-foreground">
                Удаляет ранее выданные теги, отменяет отложенные шаги и
                разблокирует бота в диалоге
              </div>
            </div>
          </label>
        </div>

        <DialogFooter>
          <Button
            onClick={() => setOpen(false)}
            size="sm"
            type="button"
            variant="ghost"
          >
            Отмена
          </Button>
          <Button
            disabled={
              isSending ||
              !selectedFlowId ||
              !selectedContactId ||
              Boolean(activeFlow && !activeFlow.isPublished)
            }
            onClick={handleSubmit}
            size="sm"
            type="button"
          >
            {isSending ? (
              <Loader2Icon className="mr-1.5 size-4 animate-spin" />
            ) : (
              <PlayIcon className="mr-1.5 size-4" />
            )}
            Отправить сценарий мне в бот
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
