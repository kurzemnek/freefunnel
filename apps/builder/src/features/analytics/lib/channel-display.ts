export type EffectiveChannelGroup =
  | "telegram"
  | "max"
  | "webchat"
  | "whatsapp"
  | "instagram"
  | "messenger"
  | "tiktok"
  | "threads"
  | "api"
  | string

const TELEGRAM_NAME_RE = /(^|[^a-zа-яё0-9])telegram([^a-zа-яё0-9]|$)/i
const MAX_NAME_RE = /(^|[^a-zа-яё0-9])max([^a-zа-яё0-9]|$)/i
const TELEGRAM_CALLBACK_RE = /\/telegram(\/|$)/i
const MAX_CALLBACK_RE = /\/max(\/|$)/i

export function resolveEffectiveChannelClient(input: {
  channel: string
  name?: string | null
  callbackUrl?: string | null
}): EffectiveChannelGroup {
  const ch = (input.channel || "").toLowerCase()
  if (ch === "telegram") {
    return "telegram"
  }
  if (ch === "max") {
    return "max"
  }
  if (ch === "api") {
    const name = input.name ?? ""
    const cb = input.callbackUrl ?? ""
    if (TELEGRAM_NAME_RE.test(name) || TELEGRAM_CALLBACK_RE.test(cb)) {
      return "telegram"
    }
    if (MAX_NAME_RE.test(name) || MAX_CALLBACK_RE.test(cb)) {
      return "max"
    }
  }
  return ch || "api"
}

const CHANNEL_LABELS_RU: Record<string, string> = {
  telegram: "Telegram",
  max: "MAX",
  webchat: "Виджет на сайте",
  whatsapp: "WhatsApp",
  instagram: "Instagram",
  messenger: "Messenger",
  tiktok: "TikTok",
  threads: "Threads",
  zalo: "Zalo",
  smtp: "Email (SMTP)",
  api: "API-канал",
  omnichannel: "Омниканал",
}

export function formatEffectiveChannelLabel(channel: string): string {
  const normalized = (channel || "").trim().toLowerCase()
  return CHANNEL_LABELS_RU[normalized] ?? (channel || "Неизвестно")
}
