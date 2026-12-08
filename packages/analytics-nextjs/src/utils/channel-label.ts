const CHANNEL_DISPLAY_MAP: Record<string, string> = {
  telegram: "Telegram",
  max: "MAX",
  webchat: "Webchat",
  whatsapp: "WhatsApp",
  instagram: "Instagram",
  messenger: "Messenger",
  tiktok: "TikTok",
  threads: "Threads",
  zalo: "Zalo",
  smtp: "Email",
  api: "API",
}

export function formatAnalyticsChannelName(
  raw: string | null | undefined,
  unknownFallback: string,
): string {
  const key = (raw ?? "").trim().toLowerCase()
  if (!key) {
    return unknownFallback
  }
  return CHANNEL_DISPLAY_MAP[key] ?? raw ?? unknownFallback
}
