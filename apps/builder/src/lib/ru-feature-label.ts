import type { ChannelType } from "@chatbotx.io/database/partials"

/**
 * Exact nominative/plural -> natural lowercase accusative (`винительный падеж`)
 * mapping for Russian feature nouns passed into transitive verb templates
 * (`Создать {feature}`, `Добавить {feature}`, `Изменить {feature}`,
 * `Удалить {feature}`, `Дублировать {feature}`, `Пригласить {feature}`, etc.).
 */
const RU_ACCUSATIVE_BY_LABEL: Readonly<Record<string, string>> = {
  Папка: "папку",
  Сценарий: "сценарий",
  Сценарии: "сценарий",
  Подписчик: "подписчика",
  Подписчики: "подписчика",
  Рассылка: "рассылку",
  Рассылки: "рассылку",
  Цепочка: "цепочку",
  Цепочки: "цепочку",
  Автоответ: "автоответ",
  "Ссылка с меткой": "ссылку с меткой",
  "Ссылка-редирект": "ссылку-редирект",
  "Ссылки-редиректы": "ссылку-редирект",
  "QR-код": "QR-код",
  Триггер: "триггер",
  Тег: "тег",
  Теги: "тег",
  "Доп. поле": "доп. поле",
  "Доп. поля": "доп. поле",
  "Поле бота": "поле бота",
  "Поля бота": "поле бота",
  Участник: "участника",
  Вебхук: "вебхук",
  Канал: "канал",
  Воронка: "воронку",
  Воронки: "воронку",
  Шаблон: "шаблон",
  "Мини-игра": "мини-игру",
  "AI-агент": "AI-агента",
  "Динамическое изображение": "динамическое изображение",
}

const CYRILLIC_RE = /[А-Яа-яЁё]/
const WHITESPACE_SPLIT_RE = /\s+/

export function ruAccusative(label: string, locale?: string): string {
  if (locale && !locale.startsWith("ru")) {
    return label
  }
  const mapped = RU_ACCUSATIVE_BY_LABEL[label]
  if (mapped) {
    return mapped
  }
  return label
}

/**
 * Detects whether a `next-intl` translator `t` is rendering the Russian catalog
 * without calling `useLocale()`, keeping components compatible with unit tests
 * that partially mock `"next-intl"` with only `{ useTranslations }`.
 */
export function isRussianTranslator(
  t: (key: "actions.cancel") => string,
): boolean {
  return CYRILLIC_RE.test(t("actions.cancel"))
}

/**
 * Computes 1- or 2-letter uppercase initials from a person's full name
 * (`"Олег Громов"` -> `"ОГ"`, `"Анна Хромова"` -> `"АХ"`, `"Ada"` -> `"A"`).
 */
const ALNUM_CHAR_RE = /[\p{L}\p{N}]/u

export function getContactInitials(
  name?: string | null,
  fallback = "?",
): string {
  const trimmed = name?.trim()
  if (!trimmed) {
    return fallback
  }
  const letters = trimmed
    .split(WHITESPACE_SPLIT_RE)
    .map((part) => Array.from(part).find((ch) => ALNUM_CHAR_RE.test(ch)))
    .filter((ch): ch is string => Boolean(ch))
  if (letters.length >= 2) {
    return `${letters[0]}${letters[1]}`.toUpperCase()
  }
  if (letters.length === 1) {
    return letters[0].toUpperCase()
  }
  return fallback
}

/**
 * Resolves the channel badge icon type for a contactInbox. Imported or seeded
 * API inboxes whose human-readable name starts with a known messenger prefix
 * (`Telegram`, `MAX`, `WhatsApp`, `Instagram`) display that messenger's brand
 * icon instead of the generic API webhook trefoil.
 */
export function resolveContactInboxDisplayChannel(
  contactInbox:
    | {
        channel?: string | null
        inbox?: { channel?: string | null; name?: string | null } | null
      }
    | null
    | undefined,
): ChannelType | undefined {
  if (!contactInbox) {
    return
  }
  const raw = (contactInbox.inbox?.channel || contactInbox.channel) as
    | ChannelType
    | undefined
  if (!raw || raw !== "api") {
    return raw
  }
  const inboxName = contactInbox.inbox?.name?.trim().toLowerCase() ?? ""
  if (inboxName.startsWith("telegram")) {
    return "telegram"
  }
  if (inboxName.startsWith("max")) {
    return "max"
  }
  if (inboxName.startsWith("whatsapp")) {
    return "whatsapp"
  }
  if (inboxName.startsWith("instagram")) {
    return "instagram"
  }
  return raw
}
