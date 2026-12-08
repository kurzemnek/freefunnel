"use client"

import {
  DEFAULT_MINI_LANDING_CONFIG,
  type MiniLandingConfig,
  type MiniLandingRenderMode,
  type MiniLandingTheme,
  miniLandingConfigSchema,
  resolveMiniLandingVariantConfig,
  sanitizeMiniLandingCss,
} from "@chatbotx.io/business/funnel-leads/mini-landing-config"
import type { FunnelLeadSubmissionModel } from "@chatbotx.io/database/types"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@chatbotx.io/ui/components/ui/alert-dialog"
import { Badge } from "@chatbotx.io/ui/components/ui/badge"
import { Button, buttonVariants } from "@chatbotx.io/ui/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@chatbotx.io/ui/components/ui/card"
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@chatbotx.io/ui/components/ui/select"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@chatbotx.io/ui/components/ui/sheet"
import { Switch } from "@chatbotx.io/ui/components/ui/switch"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@chatbotx.io/ui/components/ui/table"
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@chatbotx.io/ui/components/ui/tabs"
import { Textarea } from "@chatbotx.io/ui/components/ui/textarea"
import {
  BarChart3Icon,
  CheckCircle2Icon,
  CopyIcon,
  DownloadIcon,
  ExternalLinkIcon,
  FilesIcon,
  Loader2Icon,
  MonitorIcon,
  PencilIcon,
  PlayIcon,
  PlusIcon,
  QrCodeIcon,
  RotateCcwIcon,
  SearchIcon,
  SmartphoneIcon,
  SplitIcon,
  Trash2Icon,
  UploadIcon,
  XIcon,
} from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useAction } from "next-safe-action/hooks"
import { useRef, useState } from "react"
import QRCode from "react-qr-code"
import { toast } from "sonner"
import { PageHeader } from "@/components/page-header"
import {
  createFunnelLeadFormAction,
  deleteFunnelLeadFormAction,
  duplicateFunnelLeadFormAction,
  listFunnelSubmissionsAction,
  listWorkspaceTestContactsAction,
  promoteAbWinnerAction,
  resetContactAndTestFunnelAction,
  updateFunnelLeadFormAction,
} from "@/features/funnel-leads/actions"
import {
  type MiniLandingAccentColor,
  MiniLandingCardSurface,
} from "./public-mini-landing"

const NONE_VALUE = "__none__"
const LEADING_AT_RE = /^@/

type MiniLandingAbStats = {
  viewsA: number
  viewsB: number
  submissionsA: number
  submissionsB: number
  claimedA: number
  claimedB: number
}

type SelfTestContactItem = {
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

type MiniLandingRow = {
  id: string
  name: string
  slug: string
  active: boolean
  viewsVariantB?: number
  telegramInboxId: string | null
  maxInboxId: string | null
  welcomeFlowTelegramId: string | null
  welcomeFlowMaxId: string | null
  webinarEventId: string | null
  metrikaCounterId: string | null
  metrikaGoalLead: string
  metrikaGoalBot: string
  hasMetrikaToken: boolean
  vkPixelId: string | null
  miniLandingConfig: Record<string, unknown> | null
  abStats?: MiniLandingAbStats
  stats: {
    viewsCount: number
    totalSubmissions: number
    claimedInBot: number
    metrikaUploaded: number
    abStats?: MiniLandingAbStats
  }
}

type InboxOption = {
  id: string
  name: string
  channel: string
}

type FlowOption = {
  id: string
  name: string
}

type WebinarOption = {
  id: string
  name: string
}

type MiniLandingsViewProps = {
  workspaceId: string
  publicBaseUrl: string
  landings: MiniLandingRow[]
  submissions: FunnelLeadSubmissionModel[]
  inboxes: InboxOption[]
  flows: FlowOption[]
  webinars: WebinarOption[]
  canEditCustomCode?: boolean
}

type FaqItemDraft = {
  question: string
  answer: string
}

const THEME_OPTIONS: Array<{
  key: MiniLandingTheme
  title: string
  subtitle: string
  previewClass: string
}> = [
  {
    key: "editorial_light",
    title: "Чистый лист",
    subtitle: "Светлый минимализм и плотный гротеск",
    previewClass: "bg-white text-[#111315] border-black/10 font-sans",
  },
  {
    key: "midnight_contrast",
    title: "Тёмный графит",
    subtitle: "Спокойная тёмная поверхность без свечения",
    previewClass: "bg-[#131519] text-[#F3F4F6] border-white/10 font-sans",
  },
  {
    key: "warm_expert",
    title: "Журнальная классика",
    subtitle: "Тёплая бумага и антиква в заголовке",
    previewClass: "bg-[#FCF9F4] text-[#181512] border-[#1C1917]/12 font-serif",
  },
]

const ACCENT_OPTIONS: Array<{
  key: MiniLandingAccentColor
  label: string
  swatch: string
}> = [
  { key: "indigo", label: "Индиго", swatch: "#6366F1" },
  { key: "emerald", label: "Изумруд", swatch: "#10B981" },
  { key: "amber", label: "Янтарь", swatch: "#F59E0B" },
  { key: "obsidian", label: "Обсидиан", swatch: "#1E293B" },
  { key: "terracotta", label: "Терракота", swatch: "#EA580C" },
]

const UTM_PRESETS = [
  {
    id: "yandex",
    label: "Яндекс Директ",
    query:
      "?utm_source=yandex&utm_medium=cpc&utm_campaign={campaign_id}&utm_content={ad_id}&utm_term={keyword}&yclid={yclid}",
  },
  {
    id: "vk",
    label: "VK Реклама",
    query:
      "?utm_source=vk&utm_medium=cpc&utm_campaign={{campaign_id}}&utm_content={{banner_id}}",
  },
  {
    id: "reels",
    label: "Reels / Shorts",
    query: "?utm_source=reels&utm_medium=organic&utm_campaign=profile_link",
  },
  {
    id: "tg_ads",
    label: "Telegram Ads",
    query: "?utm_source=telegram&utm_medium=cpm&utm_campaign=tg_ads",
  },
] as const

const RENDER_MODE_OPTIONS: Array<{
  key: MiniLandingRenderMode
  title: string
  description: string
}> = [
  {
    key: "blocks",
    title: "Готовая редакционная вёрстка",
    description:
      "Конструктор заголовков, буллетов и тем + возможность подключить свои пиксели и CSS.",
  },
  {
    key: "custom_html",
    title: "Свой HTML-код",
    description:
      "Полностью собственная HTML-разметка страницы со сквозной передачей меток в Telegram и MAX.",
  },
]

function escapeHtmlText(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
}

function buildStarterCustomHtml(
  headlineText: string,
  subtitleText: string,
): string {
  const safeHeadline = escapeHtmlText(
    headlineText.trim() || "Заберите пошаговый материал в удобном мессенджере",
  )
  const safeSubtitle = escapeHtmlText(
    subtitleText.trim() ||
      "Оставьте контакт и выберите мессенджер — бот сразу отправит материалы в личный диалог.",
  )

  return `<style>
  .ff-starter-shell {
    min-height: 100dvh;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 32px 16px;
    background: #f5f5f3;
    color: #111315;
    font-family: "Onest", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  }
  .ff-starter-card {
    width: 100%;
    max-width: 540px;
    background: #ffffff;
    border: 1px solid rgba(17, 19, 21, 0.08);
    border-radius: 24px;
    padding: 40px 32px;
    box-shadow: 0 20px 48px -20px rgba(15, 23, 42, 0.08);
  }
  .ff-starter-kicker {
    margin: 0 0 12px;
    font-size: 13px;
    font-weight: 500;
    color: #3b43d6;
  }
  .ff-starter-title {
    margin: 0;
    font-size: clamp(26px, 4vw, 34px);
    line-height: 1.1;
    letter-spacing: -0.03em;
    font-weight: 600;
  }
  .ff-starter-lead {
    margin: 14px 0 0;
    font-size: 16px;
    line-height: 1.55;
    color: #525860;
  }
  .ff-starter-field {
    margin-top: 24px;
  }
  .ff-starter-input {
    width: 100%;
    height: 48px;
    padding: 0 16px;
    border-radius: 12px;
    border: 1px solid rgba(17, 19, 21, 0.14);
    font-family: inherit;
    font-size: 15px;
    color: #111315;
    background: #ffffff;
    outline: none;
  }
  .ff-starter-input:focus {
    border-color: #3b43d6;
  }
  .ff-starter-actions {
    margin-top: 14px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .ff-starter-btn {
    width: 100%;
    min-height: 50px;
    padding: 12px 20px;
    border: 0;
    border-radius: 14px;
    font-family: inherit;
    font-size: 15px;
    font-weight: 500;
    color: #ffffff;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: space-between;
    transition: opacity 0.15s ease, transform 0.15s ease;
  }
  .ff-starter-btn:hover {
    opacity: 0.94;
  }
  .ff-starter-btn:active {
    transform: scale(0.995);
  }
  .ff-starter-btn-tg {
    background: #229ed9;
  }
  .ff-starter-btn-max {
    background: #5b4bff;
  }
  .ff-starter-note {
    margin: 18px 0 0;
    font-size: 12px;
    line-height: 1.5;
    color: #7a828c;
  }
  @media (max-width: 520px) {
    .ff-starter-shell {
      padding: 0;
      background: #ffffff;
      align-items: stretch;
    }
    .ff-starter-card {
      border: 0;
      border-radius: 0;
      box-shadow: none;
      padding: 32px 20px;
    }
  }
</style>

<section class="ff-starter-shell">
  <div class="ff-starter-card">
    <p class="ff-starter-kicker">Доступ сразу в мессенджере</p>
    <h1 class="ff-starter-title">${safeHeadline}</h1>
    <p class="ff-starter-lead">${safeSubtitle}</p>

    <div class="ff-starter-field">
      <input
        class="ff-starter-input"
        type="tel"
        data-ff-input="phone"
        placeholder="+7 (999) 000-00-00 (необязательно)"
      />
    </div>

    <div class="ff-starter-actions">
      <button type="button" class="ff-starter-btn ff-starter-btn-tg" data-ff-channel="telegram">
        <span>Забрать в Telegram</span>
        <span aria-hidden="true">&rarr;</span>
      </button>
      <button type="button" class="ff-starter-btn ff-starter-btn-max" data-ff-channel="max">
        <span>Забрать в MAX</span>
        <span aria-hidden="true">&rarr;</span>
      </button>
    </div>

    <p class="ff-starter-note">
      Нажимая кнопку перехода в мессенджер, вы соглашаетесь на получение материалов. Отписаться можно в один клик.
    </p>
  </div>
</section>`
}

function buildAiLandingPromptRu(headlineText: string): string {
  const offerHint = headlineText.trim()
    ? `Текущий ориентир заголовка: «${headlineText.trim()}».`
    : "Опиши конкретный оффер, результат и пользу для аудитории."

  return `Сверстай адаптивную посадочную мини-страницу на русском языке (чистый HTML + встроенный блок <style>, без внешних фреймворков) для публикации на платформе FreeFunnel.

Контекст оффера:
[Опишите здесь продукт, целевую аудиторию и главный лид-магнит / вебинар. ${offerHint}]

Требования к вёрстке и дизайну:
1. Шрифт страницы уже подключён на платформе: font-family: "Onest", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif.
2. Спокойная редакционная эстетика без визуального шума: чистая типографика, выверенные отступы, адаптивность от 360px (смартфон) до 1280px (десктоп), высота первого экрана min-height: 100dvh.
3. Не используй шаблонные клише: никаких декоративных неоновых пятен, фальшивых окон терминала и перегруженных рамок.

Техническая интеграция с ботами FreeFunnel (обязательно сохрани атрибуты):
- Для кнопки перехода в Telegram добавь атрибут: data-ff-channel="telegram" (например: <button type="button" data-ff-channel="telegram">Забрать в Telegram</button>).
- Для кнопки перехода в мессенджер MAX добавь атрибут: data-ff-channel="max" (например: <button type="button" data-ff-channel="max">Забрать в MAX</button>).
- Если на странице нужны поля ввода контактов до редиректа, разметь их атрибутами data-ff-input="name" и data-ff-input="phone" (или оберни в <form data-ff-form>).
- Если внутри страницы есть квиз или интерактивный расчёт на JavaScript, вызывай программный переход: window.FreeFunnel.open("telegram", { name, phone }) или window.FreeFunnel.open("max", { name, phone }).

Платформа автоматически считает все UTM-метки, yclid и _ym_uid, отправит цели аналитики и переведёт посетителя по персональной deep-link ссылке в выбранного бота. Верни готовый HTML-код для вставки в поле «Свой HTML-код».`
}

function buildCustomHtmlPreviewSrcDoc(params: {
  publicBaseUrl: string
  slug: string
  hasTelegram: boolean
  hasMax: boolean
  customCss: string
  customHtml: string
}): string {
  const safeBase = params.publicBaseUrl.replace(/["<>\\]/g, "")
  const safeCss = params.customCss.trim()
    ? sanitizeMiniLandingCss(params.customCss)
    : ""
  const trimmedHtml = params.customHtml.trim()

  const bodyMarkup = trimmedHtml
    ? trimmedHtml
    : `<div style="min-height:100dvh;display:flex;align-items:center;justify-content:center;padding:32px;text-align:center;color:#7a828c;font-size:14px;line-height:1.5;">
        Вставьте HTML-разметку слева или нажмите «Заполнить стартовым HTML»
      </div>`

  const safeSlugJson = JSON.stringify(params.slug).replace(/</g, "\\u003c")

  return `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <style>
    @font-face {
      font-family: "Onest";
      font-style: normal;
      font-weight: 100 900;
      font-display: swap;
      src: url("${safeBase}/fonts/onest-cyrillic-wght-normal.woff2") format("woff2");
    }
    @font-face {
      font-family: "Onest";
      font-style: normal;
      font-weight: 100 900;
      font-display: swap;
      src: url("${safeBase}/fonts/onest-latin-wght-normal.woff2") format("woff2");
    }
    *, *::before, *::after { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      font-family: "Onest", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      -webkit-font-smoothing: antialiased;
    }
  </style>
  ${safeCss ? `<style>${safeCss}</style>` : ""}
  <script>
    (function () {
      var toastTimer = null;
      function notifyPreview(channel) {
        var label = channel === "max" ? "MAX" : "Telegram";
        var el = document.getElementById("__ff_preview_notice");
        if (!el) {
          el = document.createElement("div");
          el.id = "__ff_preview_notice";
          el.style.cssText = "position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:2147483647;background:rgba(24,26,31,0.94);color:#fff;padding:10px 16px;border-radius:12px;font-size:12px;line-height:1.4;box-shadow:0 10px 24px rgba(0,0,0,0.2);pointer-events:none;transition:opacity 0.2s ease;";
          document.body.appendChild(el);
        }
        el.textContent = "Предпросмотр: переход в бота " + label + " (сработает на публичной странице)";
        el.style.opacity = "1";
        if (toastTimer) clearTimeout(toastTimer);
        toastTimer = setTimeout(function () {
          if (el) el.style.opacity = "0";
        }, 2200);
      }
      window.FreeFunnel = {
        slug: ${safeSlugJson},
        hasTelegram: ${Boolean(params.hasTelegram)},
        hasMax: ${Boolean(params.hasMax)},
        open: function (ch) {
          notifyPreview(ch || "telegram");
          return Promise.resolve();
        },
        submit: function (fields) {
          notifyPreview((fields && fields.chosenChannel) || "telegram");
          return Promise.resolve();
        }
      };
      document.addEventListener("click", function (e) {
        var t = e.target && e.target.closest ? e.target.closest('[data-ff-channel="telegram"],[data-ff-channel="max"],a[href="#ff-telegram"],a[href="#ff-max"]') : null;
        if (!t) return;
        e.preventDefault();
        var ch = t.getAttribute("data-ff-channel") === "max" || t.getAttribute("href") === "#ff-max" ? "max" : "telegram";
        notifyPreview(ch);
      });
      document.addEventListener("submit", function (e) {
        var f = e.target;
        if (f && f.matches && f.matches("form[data-ff-form]")) {
          e.preventDefault();
          var sub = e.submitter && e.submitter.getAttribute("data-ff-channel");
          notifyPreview(sub === "max" ? "max" : "telegram");
        }
      });
    })();
  </script>
</head>
<body>
${bodyMarkup}
</body>
</html>`
}

function narrowSelect(val: unknown): string {
  if (typeof val !== "string" || val === NONE_VALUE) {
    return ""
  }
  return val
}

function toSelectValue(val: string, options: Array<{ value: string }>): string {
  if (!val) {
    return NONE_VALUE
  }
  return options.some((o) => o.value === val) ? val : NONE_VALUE
}

function formatDateTimeRu(date: Date | string): string {
  try {
    return new Intl.DateTimeFormat("ru-RU", {
      dateStyle: "short",
      timeStyle: "short",
    }).format(new Date(date))
  } catch {
    return String(date)
  }
}

export function MiniLandingsView({
  workspaceId,
  publicBaseUrl,
  landings,
  submissions,
  inboxes,
  flows,
  webinars,
  canEditCustomCode = false,
}: MiniLandingsViewProps) {
  const router = useRouter()

  const telegramInboxes = inboxes.filter((i) => i.channel === "telegram")
  const maxInboxes = inboxes.filter((i) => i.channel === "max")

  // Studio Dialog State (Create + Edit)
  const [studioOpen, setStudioOpen] = useState(false)
  const [editingRow, setEditingRow] = useState<MiniLandingRow | null>(null)
  const [studioTab, setStudioTab] = useState<string>("content")
  const [previewViewport, setPreviewViewport] = useState<"mobile" | "desktop">(
    "mobile",
  )
  const [previewVariant, setPreviewVariant] = useState<"a" | "b">("a")

  // Form fields
  const [name, setName] = useState("")
  const [slug, setSlug] = useState("")
  const [active, setActive] = useState(true)
  const [telegramInboxId, setTelegramInboxId] = useState(
    telegramInboxes[0]?.id ?? "",
  )
  const [maxInboxId, setMaxInboxId] = useState(maxInboxes[0]?.id ?? "")
  const [welcomeFlowTelegramId, setWelcomeFlowTelegramId] = useState("")
  const [welcomeFlowMaxId, setWelcomeFlowMaxId] = useState("")
  const [webinarEventId, setWebinarEventId] = useState("")
  const [metrikaCounterId, setMetrikaCounterId] = useState("")
  const [metrikaOauthToken, setMetrikaOauthToken] = useState("")
  const [clearMetrikaToken, setClearMetrikaToken] = useState(false)
  const [metrikaGoalLead, setMetrikaGoalLead] = useState("ff_site_lead")
  const [metrikaGoalBot, setMetrikaGoalBot] = useState("ff_bot_registered")
  const [vkPixelId, setVkPixelId] = useState("")

  // MiniLandingConfig fields
  const [theme, setTheme] = useState<MiniLandingTheme>("editorial_light")
  const [accentColor, setAccentColor] =
    useState<MiniLandingAccentColor>("indigo")
  const [badgeText, setBadgeText] = useState(
    DEFAULT_MINI_LANDING_CONFIG.badgeText,
  )
  const [authorName, setAuthorName] = useState("")
  const [avatarUrl, setAvatarUrl] = useState("")
  const [coverImageUrl, setCoverImageUrl] = useState("")
  const [headline, setHeadline] = useState(DEFAULT_MINI_LANDING_CONFIG.headline)
  const [subtitle, setSubtitle] = useState(DEFAULT_MINI_LANDING_CONFIG.subtitle)
  const [bulletsText, setBulletsText] = useState(
    DEFAULT_MINI_LANDING_CONFIG.bullets.join("\n"),
  )
  const [giftText, setGiftText] = useState(
    "Бонус внутри бота: готовый чек-лист внедрения",
  )
  const [socialProofText, setSocialProofText] = useState("")
  const [faqItems, setFaqItems] = useState<FaqItemDraft[]>([])
  const [timerMinutes, setTimerMinutes] = useState("0")
  const [collectPhone, setCollectPhone] = useState(false)
  const [telegramButtonLabel, setTelegramButtonLabel] =
    useState("Забрать в Telegram")
  const [maxButtonLabel, setMaxButtonLabel] = useState("Забрать в MAX")
  const [legalFooterText, setLegalFooterText] = useState(
    DEFAULT_MINI_LANDING_CONFIG.legalFooterText,
  )
  const [showPoweredByBadge, setShowPoweredByBadge] = useState(true)
  const [renderMode, setRenderMode] = useState<MiniLandingRenderMode>("blocks")
  const [customHtml, setCustomHtml] = useState("")
  const [customCss, setCustomCss] = useState("")
  const [customHeadHtml, setCustomHeadHtml] = useState("")
  const [customBodyHtml, setCustomBodyHtml] = useState("")
  const [confirmStarterOverwrite, setConfirmStarterOverwrite] = useState(false)

  // A/B split test state
  const [abTestEnabled, setAbTestEnabled] = useState(false)
  const [trafficSplitPercentB, setTrafficSplitPercentB] = useState(50)
  const [variantBHeadline, setVariantBHeadline] = useState("")
  const [variantBSubtitle, setVariantBSubtitle] = useState("")
  const [variantBBadgeText, setVariantBBadgeText] = useState("")
  const [variantBTelegramButtonLabel, setVariantBTelegramButtonLabel] =
    useState("")
  const [variantBMaxButtonLabel, setVariantBMaxButtonLabel] = useState("")
  const [variantBTheme, setVariantBTheme] = useState<MiniLandingTheme | "">("")
  const [variantBCustomHtmlEnabled, setVariantBCustomHtmlEnabled] =
    useState(false)
  const [variantBCustomHtml, setVariantBCustomHtml] = useState("")

  // Uploads state
  const [uploadingField, setUploadingField] = useState<
    "avatar" | "cover" | null
  >(null)
  const avatarInputRef = useRef<HTMLInputElement | null>(null)
  const coverInputRef = useRef<HTMLInputElement | null>(null)

  // Secondary modals / sheets
  const [utmRow, setUtmRow] = useState<MiniLandingRow | null>(null)
  const [utmQuery, setUtmQuery] = useState<string>(UTM_PRESETS[0].query)
  const qrContainerRef = useRef<HTMLDivElement | null>(null)

  const [funnelRow, setFunnelRow] = useState<MiniLandingRow | null>(null)
  const [funnelSubmissions, setFunnelSubmissions] = useState<
    FunnelLeadSubmissionModel[] | null
  >(null)

  const [deleteTarget, setDeleteTarget] = useState<MiniLandingRow | null>(null)

  // Self-test ("Тест на себе") modal state
  const [selfTestRow, setSelfTestRow] = useState<MiniLandingRow | null>(null)
  const [selfTestSearch, setSelfTestSearch] = useState("")
  const [selfTestContacts, setSelfTestContacts] = useState<
    SelfTestContactItem[]
  >([])
  const [selectedTestContactId, setSelectedTestContactId] = useState("")
  const [selfTestClearTags, setSelfTestClearTags] = useState(true)
  const [selfTestResult, setSelfTestResult] = useState<{
    telegramUrl: string | null
    maxUrl: string | null
  } | null>(null)

  // Bound server actions
  const { executeAsync: executeCreate, isPending: isCreating } = useAction(
    createFunnelLeadFormAction.bind(null, workspaceId),
  )
  const { executeAsync: executeUpdate, isPending: isUpdating } = useAction(
    updateFunnelLeadFormAction.bind(null, workspaceId),
  )
  const { executeAsync: executeDuplicate, isPending: isDuplicating } =
    useAction(duplicateFunnelLeadFormAction.bind(null, workspaceId))
  const { executeAsync: executeDelete, isPending: isDeleting } = useAction(
    deleteFunnelLeadFormAction.bind(null, workspaceId),
  )
  const { executeAsync: executeListSubmissions, isPending: isLoadingLeads } =
    useAction(listFunnelSubmissionsAction.bind(null, workspaceId))
  const { executeAsync: executePromoteAbWinner, isPending: isPromotingWinner } =
    useAction(promoteAbWinnerAction.bind(null, workspaceId))
  const {
    executeAsync: executeListTestContacts,
    isPending: isLoadingTestContacts,
  } = useAction(listWorkspaceTestContactsAction.bind(null, workspaceId))
  const { executeAsync: executeResetSelfTest, isPending: isRunningSelfTest } =
    useAction(resetContactAndTestFunnelAction.bind(null, workspaceId))

  const isSaving = isCreating || isUpdating

  // Select options
  const tgSelectOptions = [
    { value: NONE_VALUE, label: "Не показывать кнопку Telegram" },
    ...telegramInboxes.map((i) => ({
      value: i.id,
      label: `@${i.name.replace(LEADING_AT_RE, "")}`,
    })),
  ]
  const maxSelectOptions = [
    { value: NONE_VALUE, label: "Не показывать кнопку MAX" },
    ...maxInboxes.map((i) => ({ value: i.id, label: i.name })),
  ]
  const flowSelectOptions = [
    { value: NONE_VALUE, label: "Стандартный сценарий бота" },
    ...flows.map((f) => ({ value: f.id, label: f.name })),
  ]
  const webinarSelectOptions = [
    { value: NONE_VALUE, label: "Без привязки к вебинару" },
    ...webinars.map((w) => ({ value: w.id, label: w.name })),
  ]

  const resetForCreate = () => {
    setEditingRow(null)
    setStudioTab("content")
    setName("")
    setSlug("")
    setActive(true)
    setTelegramInboxId(telegramInboxes[0]?.id ?? "")
    setMaxInboxId(maxInboxes[0]?.id ?? "")
    setWelcomeFlowTelegramId("")
    setWelcomeFlowMaxId("")
    setWebinarEventId("")
    setMetrikaCounterId("")
    setMetrikaOauthToken("")
    setClearMetrikaToken(false)
    setMetrikaGoalLead("ff_site_lead")
    setMetrikaGoalBot("ff_bot_registered")
    setVkPixelId("")

    setTheme("editorial_light")
    setAccentColor("indigo")
    setBadgeText(DEFAULT_MINI_LANDING_CONFIG.badgeText)
    setAuthorName("")
    setAvatarUrl("")
    setCoverImageUrl("")
    setHeadline(DEFAULT_MINI_LANDING_CONFIG.headline)
    setSubtitle(DEFAULT_MINI_LANDING_CONFIG.subtitle)
    setBulletsText(DEFAULT_MINI_LANDING_CONFIG.bullets.join("\n"))
    setGiftText("Бонус внутри бота: готовый чек-лист внедрения")
    setSocialProofText("")
    setFaqItems([])
    setTimerMinutes("0")
    setCollectPhone(false)
    setTelegramButtonLabel("Забрать в Telegram")
    setMaxButtonLabel("Забрать в MAX")
    setLegalFooterText(DEFAULT_MINI_LANDING_CONFIG.legalFooterText)
    setShowPoweredByBadge(true)
    setRenderMode("blocks")
    setCustomHtml("")
    setCustomCss("")
    setCustomHeadHtml("")
    setCustomBodyHtml("")
    setConfirmStarterOverwrite(false)
    setPreviewVariant("a")
    setAbTestEnabled(false)
    setTrafficSplitPercentB(50)
    setVariantBHeadline("")
    setVariantBSubtitle("")
    setVariantBBadgeText("")
    setVariantBTelegramButtonLabel("")
    setVariantBMaxButtonLabel("")
    setVariantBTheme("")
    setVariantBCustomHtmlEnabled(false)
    setVariantBCustomHtml("")
    setStudioOpen(true)
  }

  const openForEdit = (row: MiniLandingRow) => {
    const parsed = miniLandingConfigSchema.safeParse(
      row.miniLandingConfig ?? {},
    )
    const cfg = parsed.success ? parsed.data : DEFAULT_MINI_LANDING_CONFIG

    setEditingRow(row)
    setStudioTab("content")
    setName(row.name)
    setSlug(row.slug)
    setActive(row.active)
    setTelegramInboxId(row.telegramInboxId ?? "")
    setMaxInboxId(row.maxInboxId ?? "")
    setWelcomeFlowTelegramId(row.welcomeFlowTelegramId ?? "")
    setWelcomeFlowMaxId(row.welcomeFlowMaxId ?? "")
    setWebinarEventId(row.webinarEventId ?? "")
    setMetrikaCounterId(row.metrikaCounterId ?? "")
    setMetrikaOauthToken("")
    setClearMetrikaToken(false)
    setMetrikaGoalLead(row.metrikaGoalLead || "ff_site_lead")
    setMetrikaGoalBot(row.metrikaGoalBot || "ff_bot_registered")
    setVkPixelId(row.vkPixelId ?? "")

    setTheme(cfg.theme)
    setAccentColor(
      (cfg.accentColor as MiniLandingAccentColor | undefined) ?? "indigo",
    )
    setBadgeText(cfg.badgeText)
    setAuthorName(cfg.authorName)
    setAvatarUrl(cfg.avatarUrl ?? "")
    setCoverImageUrl(cfg.coverImageUrl ?? "")
    setHeadline(cfg.headline)
    setSubtitle(cfg.subtitle)
    setBulletsText(cfg.bullets.join("\n"))
    setGiftText(cfg.giftText)
    setSocialProofText(cfg.socialProofText ?? "")
    setFaqItems(cfg.faqItems ?? [])
    setTimerMinutes(String(cfg.timerMinutes))
    setCollectPhone(cfg.collectPhoneBeforeRedirect)
    setTelegramButtonLabel(cfg.telegramButtonLabel)
    setMaxButtonLabel(cfg.maxButtonLabel)
    setLegalFooterText(cfg.legalFooterText)
    setShowPoweredByBadge(cfg.showPoweredByBadge !== false)
    setRenderMode(cfg.renderMode ?? "blocks")
    setCustomHtml(cfg.customHtml ?? "")
    setCustomCss(cfg.customCss ?? "")
    setCustomHeadHtml(cfg.customHeadHtml ?? "")
    setCustomBodyHtml(cfg.customBodyHtml ?? "")
    setConfirmStarterOverwrite(false)
    setPreviewVariant("a")
    setAbTestEnabled(Boolean(cfg.abTest?.enabled))
    setTrafficSplitPercentB(cfg.abTest?.trafficSplitPercentB ?? 50)
    setVariantBHeadline(cfg.abTest?.variantB?.headline ?? "")
    setVariantBSubtitle(cfg.abTest?.variantB?.subtitle ?? "")
    setVariantBBadgeText(cfg.abTest?.variantB?.badgeText ?? "")
    setVariantBTelegramButtonLabel(
      cfg.abTest?.variantB?.telegramButtonLabel ?? "",
    )
    setVariantBMaxButtonLabel(cfg.abTest?.variantB?.maxButtonLabel ?? "")
    setVariantBTheme(cfg.abTest?.variantB?.theme ?? "")
    setVariantBCustomHtmlEnabled(
      cfg.abTest?.variantB?.renderMode === "custom_html",
    )
    setVariantBCustomHtml(cfg.abTest?.variantB?.customHtml ?? "")
    setStudioOpen(true)
  }

  const handleUploadImage = async (
    file: File,
    target: "avatar" | "cover",
  ): Promise<void> => {
    if (!file.type.startsWith("image/")) {
      toast.error("Выберите файл изображения (PNG, JPG, WebP)")
      return
    }
    setUploadingField(target)
    try {
      const safeName =
        file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-80) || "image.png"
      const token = Math.random().toString(36).slice(2, 10)
      const path = `public/space/${workspaceId}/mini-landings/${Date.now()}-${token}-${safeName}`

      const presignRes = await fetch("/api/presigned-upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "generic",
          subType: "generic",
          workspaceId,
          path,
          fileName: safeName,
          mimeType: file.type,
        }),
      })

      if (!presignRes.ok) {
        throw new Error("Не удалось подготовить загрузку изображения")
      }

      const { presignedPostUrl, publicUrl } = (await presignRes.json()) as {
        presignedPostUrl: string
        publicUrl: string
      }

      const putRes = await fetch(presignedPostUrl, {
        method: "PUT",
        headers: { "Content-Type": file.type },
        body: file,
      })

      if (!putRes.ok) {
        throw new Error("Не удалось сохранить изображение в хранилище")
      }

      if (target === "avatar") {
        setAvatarUrl(publicUrl)
      } else {
        setCoverImageUrl(publicUrl)
      }
      toast.success("Изображение загружено")
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Ошибка загрузки изображения",
      )
    } finally {
      setUploadingField(null)
    }
  }

  const existingParsedForEdit = editingRow
    ? miniLandingConfigSchema.safeParse(editingRow.miniLandingConfig ?? {})
    : null
  const preservedVariantB = existingParsedForEdit?.success
    ? existingParsedForEdit.data.abTest.variantB
    : undefined

  const resolvedVariantBOverrides: MiniLandingConfig["abTest"]["variantB"] = {
    ...(preservedVariantB?.accentColor
      ? { accentColor: preservedVariantB.accentColor }
      : {}),
    ...(preservedVariantB?.bullets && preservedVariantB.bullets.length > 0
      ? { bullets: preservedVariantB.bullets }
      : {}),
    ...(preservedVariantB?.giftText
      ? { giftText: preservedVariantB.giftText }
      : {}),
    ...(variantBTheme ? { theme: variantBTheme } : {}),
    ...(variantBBadgeText.trim()
      ? { badgeText: variantBBadgeText.trim() }
      : {}),
    ...(variantBHeadline.trim() ? { headline: variantBHeadline.trim() } : {}),
    ...(variantBSubtitle.trim() ? { subtitle: variantBSubtitle.trim() } : {}),
    ...(variantBTelegramButtonLabel.trim()
      ? { telegramButtonLabel: variantBTelegramButtonLabel.trim() }
      : {}),
    ...(variantBMaxButtonLabel.trim()
      ? { maxButtonLabel: variantBMaxButtonLabel.trim() }
      : {}),
    ...(canEditCustomCode
      ? {
          ...(variantBCustomHtmlEnabled ? { renderMode: "custom_html" } : {}),
          ...(variantBCustomHtml.trim()
            ? { customHtml: variantBCustomHtml }
            : {}),
        }
      : {
          ...(preservedVariantB?.renderMode
            ? { renderMode: preservedVariantB.renderMode }
            : {}),
          ...(preservedVariantB?.customHtml === undefined
            ? {}
            : { customHtml: preservedVariantB.customHtml }),
        }),
  }

  const previewConfig: MiniLandingConfig = {
    theme,
    accentColor,
    badgeText,
    authorName,
    avatarUrl: avatarUrl.trim() || null,
    coverImageUrl: coverImageUrl.trim() || null,
    headline: headline || "Заголовок вашего оффера",
    subtitle,
    bullets: bulletsText
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 6),
    giftText,
    socialProofText,
    faqItems: faqItems
      .map((item) => ({
        question: item.question.trim(),
        answer: item.answer.trim(),
      }))
      .filter((item) => item.question && item.answer)
      .slice(0, 4),
    timerMinutes: Math.max(0, Math.min(1440, Number(timerMinutes) || 0)),
    collectPhoneBeforeRedirect: collectPhone,
    telegramButtonLabel: telegramButtonLabel || "Забрать в Telegram",
    maxButtonLabel: maxButtonLabel || "Забрать в MAX",
    legalFooterText,
    showPoweredByBadge,
    renderMode,
    customCss,
    customHeadHtml,
    customBodyHtml,
    customHtml,
    abTest: {
      enabled: abTestEnabled,
      trafficSplitPercentB: Math.min(
        90,
        Math.max(10, Math.round(Number(trafficSplitPercentB) || 50)),
      ),
      variantBLabel: "Вариант Б",
      variantB: resolvedVariantBOverrides,
    },
  }

  const activePreviewVariant: "a" | "b" = abTestEnabled ? previewVariant : "a"
  const activePreviewConfig = resolveMiniLandingVariantConfig(
    previewConfig,
    activePreviewVariant,
  )

  const handleSaveStudio = async () => {
    const cleanSlug = slug
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/^-+|-+$/g, "")

    if (!(name.trim() && cleanSlug.length >= 2)) {
      toast.error(
        "Укажите название и латинский адрес (slug, минимум 2 символа)",
      )
      return
    }

    const commonPayload = {
      name: name.trim(),
      slug: cleanSlug,
      kind: "mini_landing" as const,
      allowedOrigins: [] as string[],
      miniLandingConfig: previewConfig,
      vkPixelId: vkPixelId.trim() || null,
      telegramInboxId: telegramInboxId || null,
      maxInboxId: maxInboxId || null,
      welcomeFlowTelegramId: welcomeFlowTelegramId || null,
      welcomeFlowMaxId: welcomeFlowMaxId || null,
      webinarEventId: webinarEventId || null,
      metrikaCounterId: metrikaCounterId.trim() || null,
      metrikaGoalLead: metrikaGoalLead.trim() || "ff_site_lead",
      metrikaGoalBot: metrikaGoalBot.trim() || "ff_bot_registered",
      googleSheetTab: "Лиды",
    }

    if (editingRow) {
      const res = await executeUpdate({
        id: editingRow.id,
        active,
        ...commonPayload,
        ...(metrikaOauthToken.trim()
          ? { metrikaOauthToken: metrikaOauthToken.trim() }
          : {}),
        ...(clearMetrikaToken ? { clearMetrikaToken: true } : {}),
      })
      if (res?.serverError || res?.validationErrors) {
        toast.error(res.serverError ?? "Проверьте корректность настроек")
        return
      }
      toast.success(`Мини-лендинг /p/${cleanSlug} обновлён`)
    } else {
      const res = await executeCreate({
        ...commonPayload,
        metrikaOauthToken: metrikaOauthToken.trim() || null,
      })
      if (res?.serverError || res?.validationErrors) {
        toast.error(res.serverError ?? "Проверьте корректность настроек")
        return
      }
      toast.success(`Мини-лендинг /p/${cleanSlug} опубликован`)
    }

    setStudioOpen(false)
    setEditingRow(null)
    router.refresh()
  }

  const handleCopyUrl = async (fullUrl: string) => {
    await navigator.clipboard.writeText(fullUrl)
    toast.success("Ссылка скопирована в буфер обмена")
  }

  const handleInsertStarterHtml = () => {
    if (!canEditCustomCode) {
      return
    }
    if (customHtml.trim().length > 0 && !confirmStarterOverwrite) {
      setConfirmStarterOverwrite(true)
      return
    }
    setCustomHtml(buildStarterCustomHtml(headline, subtitle))
    setConfirmStarterOverwrite(false)
    toast.success("Стартовый HTML-шаблон подставлен")
  }

  const handleCopyAiPrompt = async () => {
    await navigator.clipboard.writeText(buildAiLandingPromptRu(headline))
    toast.success("Промпт скопирован — вставьте его в чат с нейросетью")
  }

  const handleDuplicate = async (row: MiniLandingRow) => {
    const res = await executeDuplicate({ id: row.id })
    if (res?.serverError) {
      toast.error(res.serverError)
      return
    }
    toast.success(`Создана копия «${row.name}»`)
    router.refresh()
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget) {
      return
    }
    const res = await executeDelete({ id: deleteTarget.id })
    if (res?.serverError) {
      toast.error(res.serverError)
      return
    }
    toast.success("Мини-лендинг удалён")
    setDeleteTarget(null)
    router.refresh()
  }

  const openFunnelSheet = async (row: MiniLandingRow) => {
    setFunnelRow(row)
    setFunnelSubmissions(null)
    const res = await executeListSubmissions({
      workspaceId,
      formId: row.id,
      limit: 100,
    })
    if (res?.data) {
      setFunnelSubmissions(res.data)
    }
  }

  const handlePromoteWinner = async (winner: "a" | "b") => {
    if (!funnelRow) {
      return
    }
    const res = await executePromoteAbWinner({
      id: funnelRow.id,
      winner,
    })
    if (res?.serverError || res?.validationErrors) {
      toast.error(res.serverError ?? "Не удалось сохранить выбранный вариант")
      return
    }
    if (res?.data) {
      setFunnelRow((prev) =>
        prev
          ? {
              ...prev,
              miniLandingConfig: res.data?.miniLandingConfig ?? null,
              viewsVariantB: res.data?.viewsVariantB ?? prev.viewsVariantB,
            }
          : null,
      )
    }
    toast.success(
      winner === "b"
        ? "Вариант Б назначен основным, сплит-тест завершён"
        : "Вариант А оставлен основным, сплит-тест завершён",
    )
    router.refresh()
  }

  const loadSelfTestContacts = async (searchQuery?: string) => {
    const res = await executeListTestContacts({
      search: searchQuery?.trim() || undefined,
      limit: 25,
    })
    if (res?.data) {
      setSelfTestContacts(res.data)
      if (res.data.length > 0) {
        setSelectedTestContactId((prev) =>
          res.data?.some((c) => c.id === prev)
            ? prev
            : (res.data?.[0]?.id ?? ""),
        )
      }
    }
  }

  const openSelfTestDialog = (row: MiniLandingRow) => {
    setSelfTestRow(row)
    setSelfTestSearch("")
    setSelfTestClearTags(true)
    setSelfTestResult(null)
    loadSelfTestContacts("")
  }

  const handleRunSelfTest = async () => {
    if (!(selfTestRow && selectedTestContactId)) {
      toast.error("Выберите свой контакт из списка")
      return
    }
    const res = await executeResetSelfTest({
      contactId: selectedTestContactId,
      formId: selfTestRow.id,
      clearTags: selfTestClearTags,
    })
    if (res?.serverError || res?.validationErrors) {
      toast.error(res.serverError ?? "Не удалось подготовить тестовый запуск")
      return
    }
    if (res?.data) {
      setSelfTestResult({
        telegramUrl: res.data.telegramUrl,
        maxUrl: res.data.maxUrl,
      })
      toast.success(
        "Воронка контакта сброшена — переходите по тестовой ссылке в бот",
      )
      router.refresh()
    }
  }

  const downloadQrSvg = (rowSlug: string) => {
    const svgEl = qrContainerRef.current?.querySelector("svg")
    if (!svgEl) {
      toast.error("Не удалось сформировать SVG")
      return
    }
    const serializer = new XMLSerializer()
    const svgMarkup = serializer.serializeToString(svgEl)
    const blob = new Blob([svgMarkup], {
      type: "image/svg+xml;charset=utf-8",
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `qr-mini-landing-${rowSlug}.svg`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  }

  const previewSlug =
    slug
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/^-+|-+$/g, "") || "audit-checklist"
  const livePreviewUrl = `${publicBaseUrl}/p/${previewSlug}`

  let previewFrameBg = "bg-[#F3F4F6]"
  if (activePreviewConfig.theme === "midnight_contrast") {
    previewFrameBg = "bg-[#090B0F]"
  } else if (activePreviewConfig.theme === "warm_expert") {
    previewFrameBg = "bg-[#EFEAE0]"
  }

  const hasCustomScriptsConfigured = Boolean(
    customHeadHtml.trim() || customBodyHtml.trim(),
  )

  const customHtmlPreviewSrcDoc =
    activePreviewConfig.renderMode === "custom_html"
      ? buildCustomHtmlPreviewSrcDoc({
          publicBaseUrl,
          slug: previewSlug,
          hasTelegram: Boolean(telegramInboxId) || !maxInboxId,
          hasMax: Boolean(maxInboxId),
          customCss: activePreviewConfig.customCss,
          customHtml: activePreviewConfig.customHtml,
        })
      : ""

  const activeFunnelLeads = funnelRow
    ? (funnelSubmissions ??
      submissions.filter((s) => s.formId === funnelRow.id))
    : []

  return (
    <div className="flex w-full flex-col gap-6">
      <PageHeader
        actions={
          <Button onClick={resetForCreate} size="sm" type="button">
            <PlusIcon className="mr-1.5 size-4" />
            Создать мини-лендинг
          </Button>
        }
        description="Отдельные посадочные страницы под рекламу в Telegram и MAX с прямой передачей UTM-меток и кликовых идентификаторов в карточку контакта, офлайн-целями Яндекс Метрики и Пикселя ВК."
        title="Мини-лендинги для трафика"
      />

      {/* Split-Screen Studio Dialog */}
      <Dialog onOpenChange={setStudioOpen} open={studioOpen}>
        <DialogContent className="flex max-h-[92vh] flex-col overflow-hidden p-0 sm:max-w-[96vw] xl:max-w-7xl">
          <DialogHeader className="border-b px-6 py-4">
            <DialogTitle>
              {editingRow
                ? `Редактирование «${editingRow.name}»`
                : "Студия мини-лендинга"}
            </DialogTitle>
            <DialogDescription>
              Настройте контент, визуальную архитектуру, связку с ботами и
              сквозную аналитику — справа отображается интерактивный макет.
            </DialogDescription>
          </DialogHeader>

          <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-12 lg:overflow-hidden">
            {/* Left Editor Column */}
            <div className="flex flex-col overflow-y-auto border-b p-6 lg:col-span-6 lg:border-r lg:border-b-0">
              <Tabs
                className="w-full"
                onValueChange={(val) => setStudioTab(String(val))}
                value={studioTab}
              >
                <TabsList className="mb-4 w-full justify-start overflow-x-auto">
                  <TabsTrigger
                    className="px-2.5 py-1.5 text-xs"
                    value="content"
                  >
                    Контент
                  </TabsTrigger>
                  <TabsTrigger className="px-2.5 py-1.5 text-xs" value="design">
                    Дизайн
                  </TabsTrigger>
                  <TabsTrigger className="px-2.5 py-1.5 text-xs" value="ab">
                    A/B-тест
                  </TabsTrigger>
                  <TabsTrigger className="px-2.5 py-1.5 text-xs" value="bots">
                    Боты и воронка
                  </TabsTrigger>
                  <TabsTrigger
                    className="px-2.5 py-1.5 text-xs"
                    value="analytics"
                  >
                    Аналитика
                  </TabsTrigger>
                  <TabsTrigger className="px-2.5 py-1.5 text-xs" value="code">
                    HTML и скрипты
                  </TabsTrigger>
                </TabsList>

                {/* TAB 1: CONTENT */}
                <TabsContent className="space-y-4" value="content">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label>Внутреннее название</Label>
                      <Input
                        onChange={(e) => {
                          setName(e.target.value)
                          if (!(editingRow || slug)) {
                            setSlug(
                              e.target.value
                                .toLowerCase()
                                .replace(/[^a-z0-9]+/g, "-")
                                .replace(/^-|-$/g, ""),
                            )
                          }
                        }}
                        placeholder="Лид-магнит с Директа"
                        value={name}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Публичный адрес (/p/slug)</Label>
                      <Input
                        onChange={(e) => setSlug(e.target.value)}
                        placeholder="audit-checklist"
                        value={slug}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label>Надзаголовок (плашка)</Label>
                      <Input
                        onChange={(e) => setBadgeText(e.target.value)}
                        placeholder="Доступ сразу в мессенджере"
                        value={badgeText}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Имя автора или бренда</Label>
                      <Input
                        onChange={(e) => setAuthorName(e.target.value)}
                        placeholder="Анна Смирнова, маркетолог"
                        value={authorName}
                      />
                    </div>
                  </div>

                  {/* Avatar + Cover Image URLs & Presigned Upload */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label>Аватар автора (URL или файл)</Label>
                      <div className="flex gap-1.5">
                        <Input
                          onChange={(e) => setAvatarUrl(e.target.value)}
                          placeholder="https://..."
                          value={avatarUrl}
                        />
                        <input
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0]
                            if (f) {
                              handleUploadImage(f, "avatar")
                            }
                            e.target.value = ""
                          }}
                          ref={avatarInputRef}
                          type="file"
                        />
                        <Button
                          disabled={uploadingField === "avatar"}
                          onClick={() => avatarInputRef.current?.click()}
                          size="icon"
                          title="Загрузить аватар"
                          type="button"
                          variant="outline"
                        >
                          {uploadingField === "avatar" ? (
                            <Loader2Icon className="size-4 animate-spin" />
                          ) : (
                            <UploadIcon className="size-4" />
                          )}
                        </Button>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <Label>Обложка / портрет (URL или файл)</Label>
                      <div className="flex gap-1.5">
                        <Input
                          onChange={(e) => setCoverImageUrl(e.target.value)}
                          placeholder="https://..."
                          value={coverImageUrl}
                        />
                        <input
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0]
                            if (f) {
                              handleUploadImage(f, "cover")
                            }
                            e.target.value = ""
                          }}
                          ref={coverInputRef}
                          type="file"
                        />
                        <Button
                          disabled={uploadingField === "cover"}
                          onClick={() => coverInputRef.current?.click()}
                          size="icon"
                          title="Загрузить обложку"
                          type="button"
                          variant="outline"
                        >
                          {uploadingField === "cover" ? (
                            <Loader2Icon className="size-4 animate-spin" />
                          ) : (
                            <UploadIcon className="size-4" />
                          )}
                        </Button>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label>Главный заголовок оффера</Label>
                    <Input
                      onChange={(e) => setHeadline(e.target.value)}
                      value={headline}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label>Подзаголовок</Label>
                    <Textarea
                      className="min-h-16 text-xs"
                      onChange={(e) => setSubtitle(e.target.value)}
                      value={subtitle}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label>Буллеты выгоды (по одному на строку, до 6)</Label>
                    <Textarea
                      className="min-h-20 text-xs"
                      onChange={(e) => setBulletsText(e.target.value)}
                      value={bulletsText}
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label>Плашка бонуса / подарка</Label>
                      <Input
                        onChange={(e) => setGiftText(e.target.value)}
                        placeholder="Бонус внутри бота: чек-лист"
                        value={giftText}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Социальное доказательство</Label>
                      <Input
                        onChange={(e) => setSocialProofText(e.target.value)}
                        placeholder="Уже забрали материал 1 240+ участников"
                        value={socialProofText}
                      />
                    </div>
                  </div>

                  {/* FAQ Editor (up to 4 items) */}
                  <div className="space-y-2 rounded-lg border bg-muted/20 p-3">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs">
                        Частые вопросы на странице (до 4 пунктов)
                      </Label>
                      <Button
                        disabled={faqItems.length >= 4}
                        onClick={() =>
                          setFaqItems((prev) => [
                            ...prev,
                            { question: "", answer: "" },
                          ])
                        }
                        size="sm"
                        type="button"
                        variant="outline"
                      >
                        <PlusIcon className="mr-1 size-3.5" />
                        Добавить вопрос
                      </Button>
                    </div>
                    {faqItems.length === 0 ? (
                      <p className="text-muted-foreground text-xs">
                        Добавьте ответы на возражения (например, про стоимость
                        или формат материалов).
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {faqItems.map((item, idx) => (
                          <div
                            className="space-y-2 rounded-md border bg-background p-2.5"
                            key={`faq-draft-${String(idx)}`}
                          >
                            <div className="flex items-center gap-2">
                              <Input
                                className="h-8 text-xs"
                                onChange={(e) => {
                                  const next = [...faqItems]
                                  next[idx] = {
                                    ...item,
                                    question: e.target.value,
                                  }
                                  setFaqItems(next)
                                }}
                                placeholder="Вопрос (например: Когда придут материалы?)"
                                value={item.question}
                              />
                              <Button
                                onClick={() =>
                                  setFaqItems((prev) =>
                                    prev.filter((_, i) => i !== idx),
                                  )
                                }
                                size="icon"
                                type="button"
                                variant="ghost"
                              >
                                <XIcon className="size-3.5" />
                              </Button>
                            </div>
                            <Textarea
                              className="min-h-14 text-xs"
                              onChange={(e) => {
                                const next = [...faqItems]
                                next[idx] = {
                                  ...item,
                                  answer: e.target.value,
                                }
                                setFaqItems(next)
                              }}
                              placeholder="Короткий понятный ответ"
                              value={item.answer}
                            />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label>Текст кнопки Telegram</Label>
                      <Input
                        onChange={(e) => setTelegramButtonLabel(e.target.value)}
                        value={telegramButtonLabel}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Текст кнопки MAX</Label>
                      <Input
                        onChange={(e) => setMaxButtonLabel(e.target.value)}
                        value={maxButtonLabel}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label>Подпись согласия внизу карточки</Label>
                    <Textarea
                      className="min-h-14 text-xs"
                      onChange={(e) => setLegalFooterText(e.target.value)}
                      value={legalFooterText}
                    />
                  </div>
                </TabsContent>

                {/* TAB 2: DESIGN */}
                <TabsContent className="space-y-5" value="design">
                  <div className="space-y-2">
                    <Label>Визуальный архетип оформления</Label>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                      {THEME_OPTIONS.map((opt) => {
                        const selected = theme === opt.key
                        return (
                          <button
                            className={`flex cursor-pointer flex-col items-start rounded-xl border p-3 text-left transition ${
                              selected
                                ? "border-primary ring-2 ring-primary/25"
                                : "hover:border-foreground/30"
                            }`}
                            key={opt.key}
                            onClick={() => setTheme(opt.key)}
                            type="button"
                          >
                            <span
                              className={`mb-2.5 inline-flex h-8 w-full items-center rounded-lg border px-2.5 font-semibold text-xs ${opt.previewClass}`}
                            >
                              Заголовок оффера
                            </span>
                            <span className="font-semibold text-xs">
                              {opt.title}
                            </span>
                            <span className="mt-0.5 text-[11px] text-muted-foreground">
                              {opt.subtitle}
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label>
                      Цветовой акцент (надзаголовок, маркеры, врезка)
                    </Label>
                    <div className="flex flex-wrap gap-2">
                      {ACCENT_OPTIONS.map((acc) => {
                        const selected = accentColor === acc.key
                        return (
                          <button
                            className={`inline-flex cursor-pointer items-center gap-2 rounded-lg px-3 py-1.5 font-medium text-xs transition ${
                              selected
                                ? "bg-foreground text-background"
                                : "bg-muted/70 text-foreground hover:bg-muted"
                            }`}
                            key={acc.key}
                            onClick={() => setAccentColor(acc.key)}
                            type="button"
                          >
                            <span
                              className="size-3 rounded-full"
                              style={{ backgroundColor: acc.swatch }}
                            />
                            {acc.label}
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label>
                      Персональный таймер обратного отсчёта (минут, 0 = выкл)
                    </Label>
                    <Input
                      max={1440}
                      min={0}
                      onChange={(e) => setTimerMinutes(e.target.value)}
                      type="number"
                      value={timerMinutes}
                    />
                    <p className="text-[11px] text-muted-foreground">
                      По умолчанию выключен. Если задать минуты, отсчёт
                      сохраняется в сессии посетителя и спокойно показывается в
                      верхней строке страницы.
                    </p>
                  </div>

                  <div className="flex items-center justify-between rounded-xl border p-4">
                    <div className="space-y-0.5 pr-4">
                      <div className="font-medium text-sm">
                        Подпись «Создано по «Машиночитаемому маркетингу» Валерий
                        Курземнек»
                      </div>
                      <p className="text-muted-foreground text-xs">
                        Компактный белый кликабельный лейбл под карточкой оффера
                      </p>
                    </div>
                    <Switch
                      checked={showPoweredByBadge}
                      onCheckedChange={setShowPoweredByBadge}
                    />
                  </div>
                </TabsContent>

                {/* TAB 2.5: A/B SPLIT TEST */}
                <TabsContent className="space-y-4" value="ab">
                  <div className="flex items-center justify-between rounded-lg border p-3.5">
                    <div className="space-y-0.5 pr-4">
                      <div className="font-medium text-sm">
                        Включить A/B-сплит на одном адресе
                      </div>
                      <p className="text-muted-foreground text-xs">
                        Трафик на /p/{previewSlug} делится между Вариантом А и
                        Вариантом Б без смены ссылки и перемодерации объявлений
                        в Яндекс Директе.
                      </p>
                    </div>
                    <Switch
                      checked={abTestEnabled}
                      onCheckedChange={(checked) => {
                        setAbTestEnabled(checked)
                        setPreviewVariant(checked ? "b" : "a")
                      }}
                    />
                  </div>

                  <div className="space-y-2 rounded-lg border bg-muted/20 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <Label className="text-xs">
                        Доля трафика на Вариант Б (%)
                      </Label>
                      <div className="flex items-center gap-2">
                        <span className="text-muted-foreground text-xs tabular-nums">
                          А: {100 - trafficSplitPercentB}% · Б:{" "}
                          {trafficSplitPercentB}%
                        </span>
                        {trafficSplitPercentB !== 50 && (
                          <Button
                            className="h-6 px-2 text-[11px]"
                            onClick={() => setTrafficSplitPercentB(50)}
                            size="sm"
                            type="button"
                            variant="outline"
                          >
                            50 / 50
                          </Button>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <input
                        aria-label="Доля трафика на Вариант Б"
                        className="h-2 flex-1 cursor-pointer accent-primary"
                        max={90}
                        min={10}
                        onChange={(e) =>
                          setTrafficSplitPercentB(
                            Math.min(
                              90,
                              Math.max(10, Number(e.target.value) || 50),
                            ),
                          )
                        }
                        step={5}
                        type="range"
                        value={trafficSplitPercentB}
                      />
                      <Input
                        className="h-8 w-20 text-center text-xs tabular-nums"
                        max={90}
                        min={10}
                        onChange={(e) => {
                          const n = Number(e.target.value)
                          if (!Number.isNaN(n)) {
                            setTrafficSplitPercentB(
                              Math.min(90, Math.max(10, Math.round(n))),
                            )
                          }
                        }}
                        type="number"
                        value={trafficSplitPercentB}
                      />
                    </div>
                  </div>

                  <div className="space-y-3.5 rounded-lg border p-3.5">
                    <div className="space-y-0.5">
                      <div className="font-medium text-sm">
                        Отличия Варианта Б
                      </div>
                      <p className="text-muted-foreground text-xs">
                        Оставьте любое поле пустым — значение автоматически
                        подтянется из Варианта А.
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <Label>Заголовок Варианта Б</Label>
                      <Input
                        onChange={(e) => setVariantBHeadline(e.target.value)}
                        placeholder={headline || "Как в Варианте А"}
                        value={variantBHeadline}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label>Подзаголовок Варианта Б</Label>
                      <Textarea
                        className="min-h-16 text-xs"
                        onChange={(e) => setVariantBSubtitle(e.target.value)}
                        placeholder={subtitle || "Как в Варианте А"}
                        value={variantBSubtitle}
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label>Надзаголовок</Label>
                        <Input
                          onChange={(e) => setVariantBBadgeText(e.target.value)}
                          placeholder={badgeText || "Как в Варианте А"}
                          value={variantBBadgeText}
                        />
                      </div>

                      <div className="space-y-1.5">
                        <Label>Визуальный архетип</Label>
                        <Select
                          items={[
                            {
                              value: NONE_VALUE,
                              label: "Как в Варианте А",
                            },
                            ...THEME_OPTIONS.map((opt) => ({
                              value: opt.key,
                              label: opt.title,
                            })),
                          ]}
                          onValueChange={(val) =>
                            setVariantBTheme(
                              narrowSelect(val) as MiniLandingTheme | "",
                            )
                          }
                          value={variantBTheme || NONE_VALUE}
                        >
                          <SelectTrigger className="w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value={NONE_VALUE}>
                              Как в Варианте А
                            </SelectItem>
                            {THEME_OPTIONS.map((opt) => (
                              <SelectItem key={opt.key} value={opt.key}>
                                {opt.title}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label>Текст кнопки Telegram</Label>
                        <Input
                          onChange={(e) =>
                            setVariantBTelegramButtonLabel(e.target.value)
                          }
                          placeholder={
                            telegramButtonLabel || "Как в Варианте А"
                          }
                          value={variantBTelegramButtonLabel}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label>Текст кнопки MAX</Label>
                        <Input
                          onChange={(e) =>
                            setVariantBMaxButtonLabel(e.target.value)
                          }
                          placeholder={maxButtonLabel || "Как в Варианте А"}
                          value={variantBMaxButtonLabel}
                        />
                      </div>
                    </div>

                    <div className="space-y-3 border-t pt-3">
                      <div className="flex items-center justify-between">
                        <div className="space-y-0.5 pr-4">
                          <div className="font-medium text-xs">
                            Свой HTML для Варианта Б
                          </div>
                          <p className="text-[11px] text-muted-foreground">
                            {canEditCustomCode
                              ? "Позволяет протестировать полностью другой HTML-макет против Варианта А"
                              : "Доступно только владельцу или администратору воркспейса"}
                          </p>
                        </div>
                        <Switch
                          checked={variantBCustomHtmlEnabled}
                          disabled={!canEditCustomCode}
                          onCheckedChange={setVariantBCustomHtmlEnabled}
                        />
                      </div>

                      {variantBCustomHtmlEnabled && (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <Label className="text-xs">
                              HTML-разметка Варианта Б
                            </Label>
                            {canEditCustomCode && (
                              <Button
                                className="h-7 px-2.5 text-xs"
                                onClick={() =>
                                  setVariantBCustomHtml(
                                    customHtml.trim() ||
                                      buildStarterCustomHtml(
                                        variantBHeadline || headline,
                                        variantBSubtitle || subtitle,
                                      ),
                                  )
                                }
                                size="sm"
                                type="button"
                                variant="outline"
                              >
                                {customHtml.trim()
                                  ? "Скопировать HTML Варианта А"
                                  : "Заполнить стартовым HTML"}
                              </Button>
                            )}
                          </div>
                          <Textarea
                            className="field-sizing-fixed min-h-[180px] font-mono text-xs"
                            disabled={!canEditCustomCode}
                            onChange={(e) =>
                              setVariantBCustomHtml(e.target.value)
                            }
                            placeholder={
                              '<section class="offer-b">\n  <h1>Альтернативный оффер</h1>\n  <button type="button" data-ff-channel="telegram">Забрать в Telegram</button>\n</section>'
                            }
                            readOnly={!canEditCustomCode}
                            spellCheck={false}
                            value={variantBCustomHtml}
                          />
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="rounded-lg border bg-muted/20 px-3.5 py-2.5 text-muted-foreground text-xs leading-relaxed">
                    Ссылки для проверки автором (не учитываются в счётчике
                    просмотров):{" "}
                    <span className="font-mono text-foreground">
                      ?ff_variant=a
                    </span>{" "}
                    и{" "}
                    <span className="font-mono text-foreground">
                      ?ff_variant=b
                    </span>
                    .
                  </div>
                </TabsContent>

                {/* TAB 3: BOTS & FUNNEL */}
                <TabsContent className="space-y-4" value="bots">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label>Канал Telegram</Label>
                      <Select
                        items={tgSelectOptions}
                        onValueChange={(val) =>
                          setTelegramInboxId(narrowSelect(val))
                        }
                        value={toSelectValue(telegramInboxId, tgSelectOptions)}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {tgSelectOptions.map((o) => (
                            <SelectItem key={o.value} value={o.value}>
                              {o.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <Label>Сценарий при старте в Telegram</Label>
                      <Select
                        items={flowSelectOptions}
                        onValueChange={(val) =>
                          setWelcomeFlowTelegramId(narrowSelect(val))
                        }
                        value={toSelectValue(
                          welcomeFlowTelegramId,
                          flowSelectOptions,
                        )}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {flowSelectOptions.map((o) => (
                            <SelectItem key={o.value} value={o.value}>
                              {o.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label>Канал MAX</Label>
                      <Select
                        items={maxSelectOptions}
                        onValueChange={(val) =>
                          setMaxInboxId(narrowSelect(val))
                        }
                        value={toSelectValue(maxInboxId, maxSelectOptions)}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {maxSelectOptions.map((o) => (
                            <SelectItem key={o.value} value={o.value}>
                              {o.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <Label>Сценарий при старте в MAX</Label>
                      <Select
                        items={flowSelectOptions}
                        onValueChange={(val) =>
                          setWelcomeFlowMaxId(narrowSelect(val))
                        }
                        value={toSelectValue(
                          welcomeFlowMaxId,
                          flowSelectOptions,
                        )}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {flowSelectOptions.map((o) => (
                            <SelectItem key={o.value} value={o.value}>
                              {o.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label>Автоматическая запись на вебинар</Label>
                    <Select
                      items={webinarSelectOptions}
                      onValueChange={(val) =>
                        setWebinarEventId(narrowSelect(val))
                      }
                      value={toSelectValue(
                        webinarEventId,
                        webinarSelectOptions,
                      )}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {webinarSelectOptions.map((o) => (
                          <SelectItem key={o.value} value={o.value}>
                            {o.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="flex items-center justify-between rounded-lg border p-3.5">
                    <div className="space-y-0.5 pr-4">
                      <div className="font-medium text-sm">
                        Запрашивать имя и телефон до перехода в бота
                      </div>
                      <p className="text-muted-foreground text-xs">
                        Контакт сохранится в CRM сразу при клике, даже если
                        посетитель не нажал Start в мессенджере
                      </p>
                    </div>
                    <Switch
                      checked={collectPhone}
                      onCheckedChange={setCollectPhone}
                    />
                  </div>

                  {editingRow && (
                    <div className="flex items-center justify-between rounded-lg border p-3.5">
                      <div className="space-y-0.5 pr-4">
                        <div className="font-medium text-sm">
                          Страница активна и принимает трафик
                        </div>
                        <p className="text-muted-foreground text-xs">
                          Если выключить, адрес /p/{previewSlug} вернёт 404
                        </p>
                      </div>
                      <Switch checked={active} onCheckedChange={setActive} />
                    </div>
                  )}
                </TabsContent>

                {/* TAB 4: ANALYTICS */}
                <TabsContent className="space-y-4" value="analytics">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label>ID счётчика Яндекс Метрики</Label>
                      <Input
                        onChange={(e) => setMetrikaCounterId(e.target.value)}
                        placeholder="98765432"
                        value={metrikaCounterId}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>ID Пикселя ВК</Label>
                      <Input
                        onChange={(e) => setVkPixelId(e.target.value)}
                        placeholder="VK-RTRG-123456-abc"
                        value={vkPixelId}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Label>
                        OAuth-токен Яндекс Метрики (офлайн-конверсии)
                      </Label>
                      {editingRow?.hasMetrikaToken && !clearMetrikaToken && (
                        <div className="flex items-center gap-2">
                          <Badge variant="secondary">
                            <CheckCircle2Icon className="mr-1 size-3 text-emerald-600 dark:text-emerald-400" />
                            ✓ Токен сохранён
                          </Badge>
                          <Button
                            className="h-6 px-2 text-xs"
                            onClick={() => setClearMetrikaToken(true)}
                            size="sm"
                            type="button"
                            variant="ghost"
                          >
                            Удалить токен
                          </Button>
                        </div>
                      )}
                      {clearMetrikaToken && (
                        <Badge variant="outline">
                          Токен будет удалён при сохранении
                        </Badge>
                      )}
                    </div>
                    <Input
                      onChange={(e) => {
                        setMetrikaOauthToken(e.target.value)
                        if (e.target.value.trim()) {
                          setClearMetrikaToken(false)
                        }
                      }}
                      placeholder={
                        editingRow?.hasMetrikaToken && !clearMetrikaToken
                          ? "Оставьте пустым, чтобы сохранить текущий токен"
                          : "y0_AgAAAA..."
                      }
                      type="password"
                      value={metrikaOauthToken}
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label>Цель клика на мини-лендинге</Label>
                      <Input
                        onChange={(e) => setMetrikaGoalLead(e.target.value)}
                        placeholder="ff_site_lead"
                        value={metrikaGoalLead}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Цель подтверждённого старта в боте</Label>
                      <Input
                        onChange={(e) => setMetrikaGoalBot(e.target.value)}
                        placeholder="ff_bot_registered"
                        value={metrikaGoalBot}
                      />
                    </div>
                  </div>
                </TabsContent>

                {/* TAB 5: HTML & SCRIPTS */}
                <TabsContent className="space-y-5" value="code">
                  {!canEditCustomCode && (
                    <div className="rounded-lg border bg-muted/30 px-3.5 py-3 text-muted-foreground text-xs leading-relaxed">
                      Редактирование произвольного HTML-кода и пользовательских
                      скриптов доступно только владельцу или администратору
                      воркспейса. Текущие настройки открыты только для
                      просмотра.
                    </div>
                  )}

                  <div className="space-y-2">
                    <Label>Режим вёрстки страницы</Label>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {RENDER_MODE_OPTIONS.map((modeOpt) => {
                        const selected = renderMode === modeOpt.key
                        return (
                          <button
                            className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition ${
                              selected
                                ? "border-primary ring-2 ring-primary/25"
                                : "hover:border-foreground/30"
                            } ${
                              canEditCustomCode
                                ? "cursor-pointer"
                                : "cursor-not-allowed opacity-65"
                            }`}
                            disabled={!canEditCustomCode}
                            key={modeOpt.key}
                            onClick={() => {
                              if (canEditCustomCode) {
                                setRenderMode(modeOpt.key)
                                setConfirmStarterOverwrite(false)
                              }
                            }}
                            type="button"
                          >
                            <span className="font-semibold text-xs">
                              {modeOpt.title}
                            </span>
                            <span className="mt-1 text-[11px] text-muted-foreground leading-relaxed">
                              {modeOpt.description}
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  {renderMode === "custom_html" && (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Label>HTML-разметка страницы</Label>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {confirmStarterOverwrite ? (
                            <>
                              <Button
                                className="h-7 px-2.5 text-xs"
                                disabled={!canEditCustomCode}
                                onClick={handleInsertStarterHtml}
                                size="sm"
                                type="button"
                                variant="default"
                              >
                                Заменить текущий HTML?
                              </Button>
                              <Button
                                className="h-7 px-2 text-xs"
                                onClick={() =>
                                  setConfirmStarterOverwrite(false)
                                }
                                size="sm"
                                type="button"
                                variant="ghost"
                              >
                                Отмена
                              </Button>
                            </>
                          ) : (
                            <Button
                              className="h-7 px-2.5 text-xs"
                              disabled={!canEditCustomCode}
                              onClick={handleInsertStarterHtml}
                              size="sm"
                              type="button"
                              variant="outline"
                            >
                              Заполнить стартовым HTML
                            </Button>
                          )}
                          <Button
                            className="h-7 px-2.5 text-xs"
                            onClick={handleCopyAiPrompt}
                            size="sm"
                            type="button"
                            variant="outline"
                          >
                            <CopyIcon className="mr-1 size-3" />
                            Промпт для ИИ
                          </Button>
                        </div>
                      </div>

                      <Textarea
                        className="field-sizing-fixed min-h-[280px] font-mono text-xs"
                        disabled={!canEditCustomCode}
                        onChange={(e) => {
                          setCustomHtml(e.target.value)
                          if (confirmStarterOverwrite) {
                            setConfirmStarterOverwrite(false)
                          }
                        }}
                        placeholder={
                          '<section class="offer">\n  <h1>Заголовок страницы</h1>\n  <button type="button" data-ff-channel="telegram">Забрать в Telegram</button>\n</section>'
                        }
                        readOnly={!canEditCustomCode}
                        spellCheck={false}
                        value={customHtml}
                      />

                      <div className="space-y-1 rounded-lg border bg-muted/20 px-3 py-2.5 text-muted-foreground text-xs leading-relaxed">
                        <div>
                          <code className="font-mono text-[11px] text-foreground">
                            data-ff-channel=&quot;telegram&quot;
                          </code>{" "}
                          — клик открывает Telegram-бота со сквозной передачей
                          UTM, yclid и _ym_uid
                        </div>
                        <div>
                          <code className="font-mono text-[11px] text-foreground">
                            data-ff-channel=&quot;max&quot;
                          </code>{" "}
                          — клик открывает бота в MAX с сохранением всех меток
                          трафика
                        </div>
                        <div>
                          <code className="font-mono text-[11px] text-foreground">
                            data-ff-input=&quot;phone&quot;
                          </code>{" "}
                          — поле телефона (и{" "}
                          <code className="font-mono text-[11px] text-foreground">
                            data-ff-input=&quot;name&quot;
                          </code>{" "}
                          для имени) для записи контакта в CRM до перехода
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="space-y-4 border-t pt-4">
                    <div className="space-y-1.5">
                      <Label>Код внутри &lt;head&gt;</Label>
                      <Textarea
                        className="field-sizing-fixed min-h-20 font-mono text-xs"
                        disabled={!canEditCustomCode}
                        onChange={(e) => setCustomHeadHtml(e.target.value)}
                        placeholder="<script>/* Roistat, Top.Mail.Ru, GTM, пиксели */</script>"
                        readOnly={!canEditCustomCode}
                        spellCheck={false}
                        value={customHeadHtml}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label>Код перед &lt;/body&gt;</Label>
                      <Textarea
                        className="field-sizing-fixed min-h-20 font-mono text-xs"
                        disabled={!canEditCustomCode}
                        onChange={(e) => setCustomBodyHtml(e.target.value)}
                        placeholder="<script>/* Calltouch, виджеты, колбэки */</script>"
                        readOnly={!canEditCustomCode}
                        spellCheck={false}
                        value={customBodyHtml}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label>Свой CSS</Label>
                      <Textarea
                        className="field-sizing-fixed min-h-20 font-mono text-xs"
                        disabled={!canEditCustomCode}
                        onChange={(e) => setCustomCss(e.target.value)}
                        placeholder="/* Дополнительные стили страницы */"
                        readOnly={!canEditCustomCode}
                        spellCheck={false}
                        value={customCss}
                      />
                    </div>
                  </div>
                </TabsContent>
              </Tabs>
            </div>

            {/* Right Live Interactive Preview Column */}
            <div className="flex flex-col bg-muted/30 p-4 sm:p-6 lg:col-span-6 lg:overflow-y-auto">
              {/* Viewport Switcher Bar */}
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-background px-3.5 py-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate text-muted-foreground text-xs">
                    /p/{previewSlug}
                  </span>
                  <Button
                    className="size-7"
                    onClick={() => handleCopyUrl(livePreviewUrl)}
                    size="icon"
                    title="Скопировать ссылку"
                    type="button"
                    variant="ghost"
                  >
                    <CopyIcon className="size-3.5" />
                  </Button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {abTestEnabled && (
                    <div className="flex items-center gap-0.5 rounded-lg bg-muted p-0.5">
                      <Button
                        className="h-7 px-2.5 text-xs"
                        onClick={() => setPreviewVariant("a")}
                        size="sm"
                        type="button"
                        variant={previewVariant === "a" ? "default" : "ghost"}
                      >
                        Макет А
                      </Button>
                      <Button
                        className="h-7 px-2.5 text-xs"
                        onClick={() => setPreviewVariant("b")}
                        size="sm"
                        type="button"
                        variant={previewVariant === "b" ? "default" : "ghost"}
                      >
                        Макет Б
                      </Button>
                    </div>
                  )}

                  <div className="flex items-center gap-1 rounded-lg bg-muted p-0.5">
                    <Button
                      className="h-7 px-2.5 text-xs"
                      onClick={() => setPreviewViewport("mobile")}
                      size="sm"
                      type="button"
                      variant={
                        previewViewport === "mobile" ? "default" : "ghost"
                      }
                    >
                      <SmartphoneIcon className="mr-1 size-3.5" />
                      Смартфон
                    </Button>
                    <Button
                      className="h-7 px-2.5 text-xs"
                      onClick={() => setPreviewViewport("desktop")}
                      size="sm"
                      type="button"
                      variant={
                        previewViewport === "desktop" ? "default" : "ghost"
                      }
                    >
                      <MonitorIcon className="mr-1 size-3.5" />
                      Десктоп
                    </Button>
                  </div>
                </div>
              </div>

              {activePreviewConfig.renderMode === "blocks" &&
                hasCustomScriptsConfigured && (
                  <p className="-mt-2 mb-3 px-1 text-muted-foreground text-xs">
                    Подключены пользовательские скрипты (выполняются только на
                    публичной странице)
                  </p>
                )}

              {/* Viewport Canvas */}
              <div className="flex flex-1 items-start justify-center overflow-y-auto py-2">
                {activePreviewConfig.renderMode === "custom_html" ? (
                  <div
                    className={`relative overflow-hidden bg-white transition-all duration-200 ${
                      previewViewport === "mobile"
                        ? "w-full max-w-[390px] rounded-[26px] border shadow-xs"
                        : "w-full rounded-2xl border shadow-xs"
                    }`}
                  >
                    <iframe
                      className="h-[640px] w-full border-0 bg-white"
                      sandbox="allow-scripts"
                      srcDoc={customHtmlPreviewSrcDoc}
                      title="Предпросмотр HTML"
                    />
                  </div>
                ) : (
                  <div
                    className={`relative overflow-hidden transition-all duration-200 ${
                      previewViewport === "mobile"
                        ? `w-full max-w-[390px] rounded-[26px] border px-3.5 py-5 shadow-xs ${previewFrameBg}`
                        : `w-full rounded-2xl border px-6 py-8 ${previewFrameBg}`
                    }`}
                  >
                    <MiniLandingCardSurface
                      config={activePreviewConfig}
                      errorText={null}
                      fallbackRedirectUrl={null}
                      hasMax={Boolean(maxInboxId)}
                      hasTelegram={Boolean(telegramInboxId) || !maxInboxId}
                      name=""
                      phone=""
                      previewMode
                      remainingSeconds={
                        activePreviewConfig.timerMinutes > 0
                          ? activePreviewConfig.timerMinutes * 60
                          : null
                      }
                      submittingChannel={null}
                      viewportMode={previewViewport}
                    />
                  </div>
                )}
              </div>
            </div>
          </div>

          <DialogFooter className="border-t px-6 py-3.5">
            <Button
              onClick={() => setStudioOpen(false)}
              size="sm"
              type="button"
              variant="outline"
            >
              Отмена
            </Button>
            <Button
              disabled={isSaving}
              onClick={handleSaveStudio}
              size="sm"
              type="button"
            >
              {isSaving && (
                <Loader2Icon className="mr-1.5 size-4 animate-spin" />
              )}
              {editingRow ? "Сохранить изменения" : "Опубликовать мини-лендинг"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Published Landings Table */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">
            Опубликованные посадочные страницы
          </CardTitle>
          <CardDescription>
            {landings.length === 0
              ? "Создайте первую посадочную страницу — здесь появятся ссылки для рекламы, QR-коды и сквозная воронка переходов в бота."
              : "Кликайте «UTM и QR-код» для генерации размеченных ссылок под рекламные кабинеты или открывайте «Воронка и лиды» для детальной конверсии по этапам."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {landings.length === 0 ? (
            <div className="rounded-xl border border-border/80 border-dashed bg-muted/30 px-6 py-8 text-center text-muted-foreground text-sm">
              Пока нет ни одного мини-лендинга. Нажмите «Создать мини-лендинг»,
              чтобы запустить первую посадочную страницу для трафика.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Страница и оффер</TableHead>
                    <TableHead>Адрес</TableHead>
                    <TableHead>Просмотры</TableHead>
                    <TableHead>Клики</TableHead>
                    <TableHead>Старт в боте</TableHead>
                    <TableHead>Аналитика</TableHead>
                    <TableHead className="text-right">Действия</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {landings.map((row) => {
                    const parsedCfg = miniLandingConfigSchema.safeParse(
                      row.miniLandingConfig ?? {},
                    )
                    const headlineText = parsedCfg.success
                      ? parsedCfg.data.headline
                      : row.name
                    const convRate =
                      row.stats.viewsCount > 0
                        ? Math.round(
                            (row.stats.claimedInBot / row.stats.viewsCount) *
                              100,
                          )
                        : 0

                    return (
                      <TableRow key={row.id}>
                        <TableCell>
                          <div className="flex flex-wrap items-center gap-2 font-medium text-sm">
                            <span>{row.name}</span>
                            {parsedCfg.success &&
                              parsedCfg.data.abTest.enabled && (
                                <Badge variant="secondary">
                                  <SplitIcon className="mr-1 size-3" />
                                  A/B{" "}
                                  {100 -
                                    parsedCfg.data.abTest.trafficSplitPercentB}
                                  /{parsedCfg.data.abTest.trafficSplitPercentB}
                                </Badge>
                              )}
                            {parsedCfg.success &&
                              parsedCfg.data.renderMode === "custom_html" && (
                                <Badge variant="outline">Свой HTML</Badge>
                              )}
                            {!row.active && (
                              <Badge variant="secondary">Черновик</Badge>
                            )}
                          </div>
                          <div className="line-clamp-1 max-w-[240px] text-muted-foreground text-xs">
                            {headlineText}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1">
                            <span className="text-muted-foreground text-xs">
                              /p/{row.slug}
                            </span>
                            <Button
                              className="size-7"
                              nativeButton={false}
                              render={
                                <Link href={`/p/${row.slug}`} target="_blank" />
                              }
                              size="icon"
                              title="Открыть страницу"
                              variant="ghost"
                            >
                              <ExternalLinkIcon className="size-3.5" />
                            </Button>
                          </div>
                        </TableCell>
                        <TableCell className="text-sm tabular-nums">
                          {row.stats.viewsCount}
                        </TableCell>
                        <TableCell className="text-sm tabular-nums">
                          {row.stats.totalSubmissions}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-sm tabular-nums">
                              {row.stats.claimedInBot}
                            </span>
                            {row.stats.viewsCount > 0 && (
                              <span className="text-muted-foreground text-xs tabular-nums">
                                ({convRate}%)
                              </span>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="text-muted-foreground text-xs">
                            {[
                              row.metrikaCounterId
                                ? `Метрика #${row.metrikaCounterId}${
                                    row.hasMetrikaToken ? " (офлайн)" : ""
                                  }`
                                : null,
                              row.vkPixelId ? "Пиксель ВК" : null,
                            ]
                              .filter(Boolean)
                              .join(" · ") || "UTM-склейка"}
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex flex-wrap justify-end gap-1">
                            <Button
                              onClick={() => openForEdit(row)}
                              size="sm"
                              type="button"
                              variant="outline"
                            >
                              <PencilIcon className="mr-1 size-3.5" />
                              Редактировать
                            </Button>
                            <Button
                              onClick={() => openSelfTestDialog(row)}
                              size="sm"
                              type="button"
                              variant="outline"
                            >
                              <RotateCcwIcon className="mr-1 size-3.5" />
                              Тест на себе
                            </Button>
                            <Button
                              onClick={() => {
                                setUtmRow(row)
                                setUtmQuery(UTM_PRESETS[0].query)
                              }}
                              size="sm"
                              type="button"
                              variant="outline"
                            >
                              <QrCodeIcon className="mr-1 size-3.5" />
                              UTM и QR-код
                            </Button>
                            <Button
                              onClick={() => openFunnelSheet(row)}
                              size="sm"
                              type="button"
                              variant="secondary"
                            >
                              <BarChart3Icon className="mr-1 size-3.5" />
                              Воронка и лиды
                            </Button>
                            <Button
                              disabled={isDuplicating}
                              onClick={() => handleDuplicate(row)}
                              size="sm"
                              title="Дублировать"
                              type="button"
                              variant="ghost"
                            >
                              <FilesIcon className="size-3.5" />
                            </Button>
                            <Button
                              onClick={() => setDeleteTarget(row)}
                              size="sm"
                              title="Удалить"
                              type="button"
                              variant="ghost"
                            >
                              <Trash2Icon className="size-3.5 text-destructive" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* UTM & QR Code Dialog */}
      <Dialog
        onOpenChange={(isOpen) => {
          if (!isOpen) {
            setUtmRow(null)
          }
        }}
        open={Boolean(utmRow)}
      >
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>UTM-разметка и QR-код — {utmRow?.name}</DialogTitle>
            <DialogDescription>
              Выберите готовый шаблон рекламной площадки или отредактируйте
              параметры вручную. Все метки автоматически сохранятся в карточку
              подписчика.
            </DialogDescription>
          </DialogHeader>

          {utmRow && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-1.5">
                {UTM_PRESETS.map((preset) => (
                  <Button
                    key={preset.id}
                    onClick={() => setUtmQuery(preset.query)}
                    size="sm"
                    type="button"
                    variant={utmQuery === preset.query ? "default" : "outline"}
                  >
                    {preset.label}
                  </Button>
                ))}
                <Button
                  onClick={() => setUtmQuery("")}
                  size="sm"
                  type="button"
                  variant={utmQuery === "" ? "default" : "outline"}
                >
                  Чистая ссылка
                </Button>
              </div>

              <div className="space-y-1.5">
                <Label>Итоговая ссылка для рекламы</Label>
                <div className="flex gap-2">
                  <Input
                    className="font-mono text-xs"
                    onChange={(e) => {
                      const prefix = `${publicBaseUrl}/p/${utmRow.slug}`
                      if (e.target.value.startsWith(prefix)) {
                        setUtmQuery(e.target.value.slice(prefix.length))
                      } else {
                        setUtmQuery(e.target.value)
                      }
                    }}
                    value={`${publicBaseUrl}/p/${utmRow.slug}${utmQuery}`}
                  />
                  <Button
                    onClick={() =>
                      handleCopyUrl(
                        `${publicBaseUrl}/p/${utmRow.slug}${utmQuery}`,
                      )
                    }
                    size="sm"
                    type="button"
                  >
                    <CopyIcon className="mr-1.5 size-3.5" />
                    Копировать
                  </Button>
                </div>
              </div>

              <div className="flex flex-col items-center gap-3 rounded-xl border bg-muted/30 p-5 sm:flex-row sm:justify-between">
                <div
                  className="rounded-xl bg-white p-3 shadow-xs"
                  ref={qrContainerRef}
                >
                  <QRCode
                    size={148}
                    value={`${publicBaseUrl}/p/${utmRow.slug}${utmQuery}`}
                  />
                </div>
                <div className="flex flex-col items-center gap-2 sm:items-start">
                  <div className="font-medium text-sm">
                    Векторный QR-код для презентаций и офлайна
                  </div>
                  <p className="text-center text-muted-foreground text-xs sm:text-left">
                    Подходит для слайдов выступления, раздаточных материалов и
                    печатных носителей без потери качества.
                  </p>
                  <Button
                    onClick={() => downloadQrSvg(utmRow.slug)}
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    <DownloadIcon className="mr-1.5 size-3.5" />
                    Скачать SVG
                  </Button>
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Funnel & Leads Sheet */}
      <Sheet
        onOpenChange={(isOpen) => {
          if (!isOpen) {
            setFunnelRow(null)
          }
        }}
        open={Boolean(funnelRow)}
      >
        <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
          <SheetHeader>
            <SheetTitle>
              Воронка конверсий и лиды — {funnelRow?.name}
            </SheetTitle>
            <SheetDescription>
              Сквозная статистика от открытия страницы /p/{funnelRow?.slug} до
              подтверждённого старта в мессенджере и выгрузки цели в Метрику.
            </SheetDescription>
          </SheetHeader>

          {funnelRow && (
            <div className="space-y-6 px-4 pb-6">
              {/* Conversion Bars */}
              <div className="space-y-3 rounded-xl border bg-muted/20 p-4">
                {[
                  {
                    label: "1. Просмотры страницы",
                    count: funnelRow.stats.viewsCount,
                    base: Math.max(1, funnelRow.stats.viewsCount),
                    color: "bg-slate-500",
                  },
                  {
                    label: "2. Клики по кнопке мессенджера",
                    count: funnelRow.stats.totalSubmissions,
                    base: Math.max(
                      1,
                      funnelRow.stats.viewsCount ||
                        funnelRow.stats.totalSubmissions,
                    ),
                    color: "bg-blue-500",
                  },
                  {
                    label: "3. Подтверждённый старт в боте",
                    count: funnelRow.stats.claimedInBot,
                    base: Math.max(
                      1,
                      funnelRow.stats.viewsCount ||
                        funnelRow.stats.totalSubmissions,
                    ),
                    color: "bg-emerald-500",
                  },
                  {
                    label: "4. Выгружено офлайн-целей в Метрику",
                    count: funnelRow.stats.metrikaUploaded,
                    base: Math.max(
                      1,
                      funnelRow.stats.viewsCount ||
                        funnelRow.stats.totalSubmissions,
                    ),
                    color: "bg-indigo-500",
                  },
                ].map((step) => {
                  const pct = Math.min(
                    100,
                    Math.round((step.count / step.base) * 100),
                  )
                  return (
                    <div className="space-y-1" key={step.label}>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium">{step.label}</span>
                        <span className="tabular-nums">
                          {step.count}{" "}
                          <span className="text-muted-foreground">
                            ({pct}%)
                          </span>
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className={`h-full rounded-full transition-all ${step.color}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>

              {/* A/B Split Comparison Card */}
              {(() => {
                const parsedFunnelCfg = miniLandingConfigSchema.safeParse(
                  funnelRow.miniLandingConfig ?? {},
                )
                const isAbActive = parsedFunnelCfg.success
                  ? parsedFunnelCfg.data.abTest.enabled
                  : false
                const rowAbStats = funnelRow.abStats ??
                  funnelRow.stats.abStats ?? {
                    viewsA: Math.max(
                      0,
                      funnelRow.stats.viewsCount -
                        (funnelRow.viewsVariantB ?? 0),
                    ),
                    viewsB: funnelRow.viewsVariantB ?? 0,
                    submissionsA: funnelRow.stats.totalSubmissions,
                    submissionsB: 0,
                    claimedA: funnelRow.stats.claimedInBot,
                    claimedB: 0,
                  }

                if (!(isAbActive || rowAbStats.viewsB > 0)) {
                  return null
                }

                const convA =
                  rowAbStats.viewsA > 0
                    ? Math.round(
                        (rowAbStats.claimedA / rowAbStats.viewsA) * 100,
                      )
                    : 0
                const convB =
                  rowAbStats.viewsB > 0
                    ? Math.round(
                        (rowAbStats.claimedB / rowAbStats.viewsB) * 100,
                      )
                    : 0

                return (
                  <div className="space-y-3.5 rounded-xl border p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 font-semibold text-sm">
                          <SplitIcon className="size-4 text-muted-foreground" />
                          <span>Сравнение вариантов A/B</span>
                        </div>
                        <p className="mt-0.5 text-muted-foreground text-xs">
                          Конверсия считается от открытия варианта до старта в
                          боте
                        </p>
                      </div>
                      <Badge variant={isAbActive ? "default" : "secondary"}>
                        {isAbActive ? "Сплит активен" : "Сплит остановлен"}
                      </Badge>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {[
                        {
                          key: "a" as const,
                          title: "Вариант А (базовый)",
                          views: rowAbStats.viewsA,
                          clicks: rowAbStats.submissionsA,
                          claimed: rowAbStats.claimedA,
                          conv: convA,
                          actionLabel: "Оставить Вариант А",
                        },
                        {
                          key: "b" as const,
                          title: "Вариант Б",
                          views: rowAbStats.viewsB,
                          clicks: rowAbStats.submissionsB,
                          claimed: rowAbStats.claimedB,
                          conv: convB,
                          actionLabel: "Применить Вариант Б",
                        },
                      ].map((variantCard) => (
                        <div
                          className="flex flex-col justify-between space-y-3 rounded-lg border bg-muted/20 p-3.5"
                          key={variantCard.key}
                        >
                          <div className="space-y-2.5">
                            <div className="flex items-center justify-between">
                              <span className="font-semibold text-xs">
                                {variantCard.title}
                              </span>
                              <span className="font-semibold text-xs tabular-nums">
                                {variantCard.conv}% в бота
                              </span>
                            </div>
                            <div className="grid grid-cols-3 gap-2 text-xs">
                              <div>
                                <div className="text-[11px] text-muted-foreground">
                                  Просмотры
                                </div>
                                <div className="font-medium tabular-nums">
                                  {variantCard.views}
                                </div>
                              </div>
                              <div>
                                <div className="text-[11px] text-muted-foreground">
                                  Клики
                                </div>
                                <div className="font-medium tabular-nums">
                                  {variantCard.clicks}
                                </div>
                              </div>
                              <div>
                                <div className="text-[11px] text-muted-foreground">
                                  Старт в боте
                                </div>
                                <div className="font-semibold tabular-nums">
                                  {variantCard.claimed}
                                </div>
                              </div>
                            </div>
                          </div>

                          <Button
                            className="w-full text-xs"
                            disabled={
                              isPromotingWinner ||
                              (!isAbActive && variantCard.key === "a")
                            }
                            onClick={() => handlePromoteWinner(variantCard.key)}
                            size="sm"
                            type="button"
                            variant={
                              variantCard.key === "b" ? "default" : "outline"
                            }
                          >
                            {isPromotingWinner && (
                              <Loader2Icon className="mr-1.5 size-3.5 animate-spin" />
                            )}
                            {variantCard.actionLabel}
                          </Button>
                        </div>
                      ))}
                    </div>
                  </div>
                )
              })()}

              {/* Filtered Submissions Table */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-sm">
                    Последние переходы и подписчики ({activeFunnelLeads.length})
                  </h3>
                  {isLoadingLeads && (
                    <Loader2Icon className="size-4 animate-spin text-muted-foreground" />
                  )}
                </div>

                {activeFunnelLeads.length === 0 ? (
                  <div className="rounded-lg border border-dashed p-6 text-center text-muted-foreground text-xs">
                    По этому мини-лендингу ещё не было кликов в мессенджер.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-md border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Дата</TableHead>
                          <TableHead>Контакт</TableHead>
                          <TableHead>UTM / yclid</TableHead>
                          <TableHead>Статус</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {activeFunnelLeads.map((sub) => (
                          <TableRow key={sub.id}>
                            <TableCell className="whitespace-nowrap text-muted-foreground text-xs">
                              {formatDateTimeRu(sub.createdAt)}
                            </TableCell>
                            <TableCell className="text-xs">
                              <div className="font-medium">
                                {sub.name || "Посетитель"}
                              </div>
                              {sub.phone && (
                                <div className="text-muted-foreground">
                                  {sub.phone}
                                </div>
                              )}
                              {sub.contactId && (
                                <Link
                                  className="mt-0.5 inline-flex items-center gap-1 font-medium text-primary underline underline-offset-2"
                                  href={`/space/${workspaceId}/contacts/${sub.contactId}`}
                                >
                                  Карточка CRM
                                  <ExternalLinkIcon className="size-3" />
                                </Link>
                              )}
                            </TableCell>
                            <TableCell className="text-xs">
                              <div>
                                {[sub.utmSource, sub.utmMedium, sub.utmCampaign]
                                  .filter(Boolean)
                                  .join(" / ") || "Прямой переход"}
                              </div>
                              {sub.yclid && (
                                <div className="text-[11px] text-muted-foreground tabular-nums">
                                  yclid: {sub.yclid}
                                </div>
                              )}
                              {(sub.abVariant === "a" ||
                                sub.abVariant === "b") && (
                                <div className="mt-0.5 text-[11px] text-muted-foreground">
                                  Вариант {sub.abVariant === "b" ? "Б" : "А"}
                                </div>
                              )}
                            </TableCell>
                            <TableCell>
                              <div className="text-xs">
                                {sub.claimedAt ? (
                                  <span className="font-medium text-emerald-700 dark:text-emerald-400">
                                    В боте (
                                    {(
                                      sub.claimedChannel ??
                                      sub.chosenChannel ??
                                      "bot"
                                    ).toUpperCase()}
                                    )
                                  </span>
                                ) : (
                                  <span className="text-muted-foreground">
                                    Ожидает /start
                                  </span>
                                )}
                                {(sub.metrikaLeadUploadedAt ||
                                  sub.metrikaBotUploadedAt) && (
                                  <span className="ml-1.5 text-muted-foreground">
                                    · Метрика
                                  </span>
                                )}
                              </div>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>

      {/* Self-Test ("Тест на себе") Dialog */}
      <Dialog
        onOpenChange={(isOpen) => {
          if (!isOpen) {
            setSelfTestRow(null)
            setSelfTestResult(null)
          }
        }}
        open={Boolean(selfTestRow)}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              Протестировать на себе — {selfTestRow?.name}
            </DialogTitle>
            <DialogDescription>
              Выберите свой контакт в Telegram или MAX, чтобы сбросить старые
              теги, активные таймеры и прошлые регистрации, а затем пройти
              воронку с чистого листа.
            </DialogDescription>
          </DialogHeader>

          {selfTestRow && (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label>Поиск своего контакта (имя, @username, телефон)</Label>
                <div className="flex gap-2">
                  <Input
                    onChange={(e) => setSelfTestSearch(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault()
                        loadSelfTestContacts(selfTestSearch)
                      }
                    }}
                    placeholder="Например: @ivanov или +7 999..."
                    value={selfTestSearch}
                  />
                  <Button
                    disabled={isLoadingTestContacts}
                    onClick={() => loadSelfTestContacts(selfTestSearch)}
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    {isLoadingTestContacts ? (
                      <Loader2Icon className="size-4 animate-spin" />
                    ) : (
                      <SearchIcon className="size-4" />
                    )}
                  </Button>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label>Контакт для сброса состояния</Label>
                {selfTestContacts.length === 0 ? (
                  <div className="rounded-lg border border-dashed p-3.5 text-muted-foreground text-xs leading-relaxed">
                    {isLoadingTestContacts
                      ? "Загружаем контакты Telegram и MAX..."
                      : "Контакты в Telegram или MAX не найдены. Напишите боту /start со своего аккаунта один раз, чтобы он появился в списке."}
                  </div>
                ) : (
                  <Select
                    items={selfTestContacts.map((c) => ({
                      value: c.id,
                      label: `${c.name} (${c.channels
                        .map((ch) =>
                          ch.channel === "max"
                            ? `MAX · ${ch.inboxName}`
                            : `TG · @${ch.inboxName.replace(LEADING_AT_RE, "")}`,
                        )
                        .join(", ")})`,
                    }))}
                    onValueChange={(val) => {
                      if (typeof val === "string") {
                        setSelectedTestContactId(val)
                        setSelfTestResult(null)
                      }
                    }}
                    value={selectedTestContactId}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {selfTestContacts.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name} (
                          {c.channels
                            .map((ch) =>
                              ch.channel === "max"
                                ? `MAX · ${ch.inboxName}`
                                : `TG · @${ch.inboxName.replace(LEADING_AT_RE, "")}`,
                            )
                            .join(", ")}
                          )
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>

              <div className="flex items-center justify-between rounded-lg border p-3">
                <div className="space-y-0.5 pr-4">
                  <div className="font-medium text-xs">
                    Очистить мои теги и таймеры перед тестом
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Снимает теги контакта, отменяет ожидающие задержки и прошлую
                    запись на вебинар
                  </p>
                </div>
                <Switch
                  checked={selfTestClearTags}
                  onCheckedChange={setSelfTestClearTags}
                />
              </div>

              {selfTestResult &&
                (selfTestResult.telegramUrl || selfTestResult.maxUrl) && (
                  <div className="space-y-2.5 rounded-xl border bg-muted/25 p-3.5">
                    <div className="font-medium text-xs">
                      Состояние сброшено — откройте свежую тестовую ссылку:
                    </div>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      {selfTestResult.telegramUrl && (
                        <a
                          className={buttonVariants({
                            size: "sm",
                            className: "flex-1",
                          })}
                          href={selfTestResult.telegramUrl}
                          rel="noopener noreferrer"
                          target="_blank"
                        >
                          <PlayIcon className="mr-1.5 size-3.5" />
                          Открыть тест в Telegram
                        </a>
                      )}
                      {selfTestResult.maxUrl && (
                        <a
                          className={buttonVariants({
                            size: "sm",
                            variant: selfTestResult.telegramUrl
                              ? "outline"
                              : "default",
                            className: "flex-1",
                          })}
                          href={selfTestResult.maxUrl}
                          rel="noopener noreferrer"
                          target="_blank"
                        >
                          <PlayIcon className="mr-1.5 size-3.5" />
                          Открыть тест в MAX
                        </a>
                      )}
                    </div>
                  </div>
                )}
            </div>
          )}

          <DialogFooter>
            <Button
              onClick={() => {
                setSelfTestRow(null)
                setSelfTestResult(null)
              }}
              size="sm"
              type="button"
              variant="outline"
            >
              Закрыть
            </Button>
            <Button
              disabled={isRunningSelfTest || !selectedTestContactId}
              onClick={handleRunSelfTest}
              size="sm"
              type="button"
            >
              {isRunningSelfTest ? (
                <Loader2Icon className="mr-1.5 size-4 animate-spin" />
              ) : (
                <RotateCcwIcon className="mr-1.5 size-4" />
              )}
              Сбросить и создать тестовую ссылку
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation AlertDialog */}
      <AlertDialog
        onOpenChange={(isOpen) => {
          if (!isOpen) {
            setDeleteTarget(null)
          }
        }}
        open={Boolean(deleteTarget)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Удалить мини-лендинг «{deleteTarget?.name}»?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Публичная ссылка /p/{deleteTarget?.slug} перестанет открываться, а
              накопленная статистика переходов по этой странице будет удалена
              без возможности восстановления.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              disabled={isDeleting}
              onClick={handleConfirmDelete}
            >
              {isDeleting && (
                <Loader2Icon className="mr-1.5 size-4 animate-spin" />
              )}
              Удалить страницу
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
