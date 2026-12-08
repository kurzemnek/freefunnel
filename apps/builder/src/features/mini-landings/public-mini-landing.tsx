"use client"

import {
  type MiniLandingConfig,
  type PublicMiniLandingDto,
  sanitizeMiniLandingCss,
} from "@chatbotx.io/business/funnel-leads/mini-landing-config"
import {
  ArrowRightIcon,
  CheckIcon,
  ChevronDownIcon,
  ExternalLinkIcon,
  Loader2Icon,
  XIcon,
} from "lucide-react"
import Script from "next/script"
import type { RefObject, SVGProps } from "react"
import { useEffect, useMemo, useRef, useState } from "react"
import { MaxMessengerIcon } from "@/icons/max"

const YM_UID_COOKIE_RE = /(?:^|;\s*)_ym_uid=([^;]+)/
const YM_YCLID_COOKIE_RE = /(?:^|;\s*)_ym_yclid=([^;]+)/
const SAFE_HTTP_URL_RE = /^https?:\/\//i
const AUTHOR_SPLIT_RE = /\s*(?:·|—|–|\||,)\s*/
const NON_DIGIT_RE = /\D/g
const UNSAFE_PIXEL_CHAR_RE = /[^a-zA-Z0-9_-]/g
const FULL_HTML_DOC_RE = /<(?:!doctype|html|body)\b/i

export type FreeFunnelLeadFields = {
  name?: string
  phone?: string
  email?: string
  chosenChannel?: "telegram" | "max"
}

export type FreeFunnelWindowSdk = {
  slug: string
  abVariant?: "a" | "b"
  hasTelegram: boolean
  hasMax: boolean
  open: (
    channel?: "telegram" | "max",
    fields?: FreeFunnelLeadFields,
  ) => Promise<void>
  submit: (fields?: FreeFunnelLeadFields) => Promise<void>
}

declare global {
  interface Window {
    FreeFunnel?: FreeFunnelWindowSdk
  }
}

export type MiniLandingAccentColor =
  | "indigo"
  | "emerald"
  | "amber"
  | "obsidian"
  | "terracotta"

function isSafeImageSrc(value?: string | null): value is string {
  if (!value) {
    return false
  }
  const trimmed = value.trim()
  if (!trimmed) {
    return false
  }
  if (trimmed.startsWith("/")) {
    return !trimmed.startsWith("//")
  }
  return SAFE_HTTP_URL_RE.test(trimmed)
}

function parseAuthorLine(raw: string): { name: string; role: string | null } {
  const trimmed = raw.trim()
  if (!trimmed) {
    return { name: "", role: null }
  }
  const match = AUTHOR_SPLIT_RE.exec(trimmed)
  if (!match || match.index <= 0) {
    return { name: trimmed, role: null }
  }
  const name = trimmed.slice(0, match.index).trim()
  const role = trimmed.slice(match.index + match[0].length).trim()
  return {
    name: name || trimmed,
    role: role || null,
  }
}

function TelegramPlaneIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      aria-hidden="true"
      fill="none"
      viewBox="0 0 24 24"
      xmlns="http://www.w3.org/2000/svg"
      {...props}
    >
      <path
        d="M21.2 4.4L2.9 11.5C1.9 11.9 1.9 12.6 2.7 12.9L7.4 14.4L18.2 7.6C18.7 7.3 19.2 7.5 18.8 7.8L10 15.8L9.7 20.6C10.1 20.6 10.3 20.4 10.6 20.1L12.9 17.9L17.6 21.4C18.5 21.9 19.1 21.6 19.3 20.6L22.4 5.8C22.7 4.7 21.9 4.1 21.2 4.4Z"
        fill="currentColor"
      />
    </svg>
  )
}

function readCookieSafe(regex: RegExp): string | undefined {
  if (typeof document === "undefined") {
    return
  }
  const match = document.cookie.match(regex)
  if (!match?.[1]) {
    return
  }
  try {
    return decodeURIComponent(match[1])
  } catch {
    return match[1]
  }
}

function formatCountdown(seconds: number): string {
  const safe = Math.max(0, seconds)
  const hrs = Math.floor(safe / 3600)
  const mins = Math.floor((safe % 3600) / 60)
  const secs = safe % 60
  if (hrs > 0) {
    return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`
}

function generateClientIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID()
  }
  return `ff_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`
}

function createLiveScriptElement(
  sourceScript: HTMLScriptElement,
): HTMLScriptElement {
  const liveScript = document.createElement("script")
  for (const attr of Array.from(sourceScript.attributes)) {
    liveScript.setAttribute(attr.name, attr.value)
  }
  if (sourceScript.hasAttribute("src") && !sourceScript.hasAttribute("async")) {
    liveScript.async = false
  }
  liveScript.setAttribute("data-ff-custom-script", "true")
  if (sourceScript.textContent) {
    liveScript.textContent = sourceScript.textContent
  }
  return liveScript
}

function useInjectHtmlSnippets(
  headHtml: string | undefined,
  bodyHtml: string | undefined,
  bodyContainerRef: RefObject<HTMLDivElement | null>,
): void {
  const injectedSignatureRef = useRef<string | null>(null)

  useEffect(() => {
    const trimmedHead = (headHtml ?? "").trim()
    const trimmedBody = (bodyHtml ?? "").trim()
    if (!(trimmedHead || trimmedBody)) {
      return
    }

    const signature = `${trimmedHead}\u0000${trimmedBody}`
    if (injectedSignatureRef.current === signature) {
      return
    }
    injectedSignatureRef.current = signature

    const cleanupNodes: Node[] = []

    if (trimmedHead) {
      const tpl = document.createElement("template")
      tpl.innerHTML = trimmedHead
      const fragment = document.importNode(tpl.content, true)
      for (const scriptEl of Array.from(fragment.querySelectorAll("script"))) {
        scriptEl.replaceWith(createLiveScriptElement(scriptEl))
      }
      const nodes = Array.from(fragment.childNodes)
      document.head.appendChild(fragment)
      cleanupNodes.push(...nodes)
    }

    if (trimmedBody) {
      const tpl = document.createElement("template")
      tpl.innerHTML = trimmedBody
      const fragment = document.importNode(tpl.content, true)
      const bodyScripts: HTMLScriptElement[] = []
      for (const scriptEl of Array.from(fragment.querySelectorAll("script"))) {
        bodyScripts.push(createLiveScriptElement(scriptEl))
        scriptEl.remove()
      }

      const container = bodyContainerRef.current ?? document.body
      const nonScriptNodes = Array.from(fragment.childNodes)
      container.appendChild(fragment)
      cleanupNodes.push(...nonScriptNodes)

      for (const liveScript of bodyScripts) {
        document.body.appendChild(liveScript)
        cleanupNodes.push(liveScript)
      }
    }

    return () => {
      for (const node of cleanupNodes) {
        node.parentNode?.removeChild(node)
      }
      injectedSignatureRef.current = null
    }
  }, [headHtml, bodyHtml, bodyContainerRef])
}

function mountCustomHtmlIntoContainer(
  rootEl: HTMLDivElement,
  rawHtml: string,
): () => void {
  const cleanupHeadNodes: Node[] = []
  rootEl.innerHTML = ""

  if (FULL_HTML_DOC_RE.test(rawHtml)) {
    const parser = new DOMParser()
    const parsedDoc = parser.parseFromString(rawHtml, "text/html")

    for (const headChild of Array.from(parsedDoc.head.children)) {
      const tag = headChild.tagName.toLowerCase()
      if (tag === "style" || tag === "link") {
        const cloned = document.importNode(headChild, true)
        document.head.appendChild(cloned)
        cleanupHeadNodes.push(cloned)
      } else if (tag === "script") {
        const live = createLiveScriptElement(headChild as HTMLScriptElement)
        document.head.appendChild(live)
        cleanupHeadNodes.push(live)
      }
    }

    const bodyWrapper = document.createElement("div")
    bodyWrapper.className =
      `min-h-[100dvh] w-full ${parsedDoc.body.className || ""}`.trim()
    const inlineBodyStyle = parsedDoc.body.getAttribute("style")
    if (inlineBodyStyle) {
      bodyWrapper.setAttribute("style", inlineBodyStyle)
    }

    const bodyFragment = document.createDocumentFragment()
    for (const child of Array.from(parsedDoc.body.childNodes)) {
      bodyFragment.appendChild(document.importNode(child, true))
    }
    for (const scriptEl of Array.from(
      bodyFragment.querySelectorAll("script"),
    )) {
      scriptEl.replaceWith(createLiveScriptElement(scriptEl))
    }

    bodyWrapper.appendChild(bodyFragment)
    rootEl.appendChild(bodyWrapper)
  } else {
    const tpl = document.createElement("template")
    tpl.innerHTML = rawHtml
    const fragment = document.importNode(tpl.content, true)
    for (const scriptEl of Array.from(fragment.querySelectorAll("script"))) {
      scriptEl.replaceWith(createLiveScriptElement(scriptEl))
    }
    rootEl.appendChild(fragment)
  }

  return () => {
    for (const node of cleanupHeadNodes) {
      node.parentNode?.removeChild(node)
    }
    rootEl.innerHTML = ""
  }
}

function queryInputInScope(
  scope: ParentNode,
  fallbackRoot: ParentNode,
  selector: string,
): HTMLInputElement | null {
  return (
    scope.querySelector<HTMLInputElement>(selector) ??
    fallbackRoot.querySelector<HTMLInputElement>(selector)
  )
}

function extractCustomDomFields(
  scope: ParentNode,
  rootEl: HTMLElement,
): {
  fields: FreeFunnelLeadFields
  invalidRequiredInput: HTMLInputElement | null
} {
  const nameInput = queryInputInScope(
    scope,
    rootEl,
    '[data-ff-input="name"], input[name="name"]',
  )
  const phoneInput = queryInputInScope(
    scope,
    rootEl,
    '[data-ff-input="phone"], input[name="phone"]',
  )
  const emailInput = queryInputInScope(
    scope,
    rootEl,
    '[data-ff-input="email"], input[name="email"]',
  )

  for (const candidate of [nameInput, phoneInput, emailInput]) {
    if (
      candidate &&
      scope.contains(candidate) &&
      candidate.required &&
      !candidate.value.trim()
    ) {
      return { fields: {}, invalidRequiredInput: candidate }
    }
  }

  return {
    fields: {
      name: nameInput?.value.trim() || undefined,
      phone: phoneInput?.value.trim() || undefined,
      email: emailInput?.value.trim() || undefined,
    },
    invalidRequiredInput: null,
  }
}

type AccentTokens = {
  kickerLight: string
  kickerDark: string
  kickerWarm: string
  kickerPillLight: string
  kickerPillDark: string
  kickerPillWarm: string
  markerLight: string
  markerDark: string
  markerBgLight: string
  markerBgDark: string
  markerBarLight: string
  markerBarDark: string
  calloutRuleLight: string
  calloutRuleDark: string
  focusBorder: string
}

const ATTRIBUTION_URL = "https://kurzemnek.ru/method"
const ATTRIBUTION_LABEL =
  "Создано по «Машиночитаемому маркетингу» Валерий Курземнек"

const ACCENT_PALETTES: Record<MiniLandingAccentColor, AccentTokens> = {
  indigo: {
    kickerLight: "text-[#3B43D6]",
    kickerDark: "text-[#93A0FF]",
    kickerWarm: "text-[#353BB8]",
    kickerPillLight: "bg-[#3B43D6]/[0.08] text-[#323AC8]",
    kickerPillDark: "bg-[#93A0FF]/[0.14] text-[#AEB8FF]",
    kickerPillWarm: "bg-[#353BB8]/[0.08] text-[#2F35A8]",
    markerLight: "text-[#3B43D6]",
    markerDark: "text-[#93A0FF]",
    markerBgLight: "bg-[#3B43D6]/[0.09]",
    markerBgDark: "bg-[#93A0FF]/[0.14]",
    markerBarLight: "bg-[#3B43D6]",
    markerBarDark: "bg-[#93A0FF]",
    calloutRuleLight: "border-[#3B43D6]/55 bg-[#3B43D6]/[0.04]",
    calloutRuleDark: "border-[#93A0FF]/55 bg-[#93A0FF]/[0.07]",
    focusBorder: "focus:border-[#4F46E5]",
  },
  emerald: {
    kickerLight: "text-[#0F766E]",
    kickerDark: "text-[#5EEAD4]",
    kickerWarm: "text-[#115E59]",
    kickerPillLight: "bg-[#0F766E]/[0.09] text-[#0D665F]",
    kickerPillDark: "bg-[#5EEAD4]/[0.13] text-[#7CF0DD]",
    kickerPillWarm: "bg-[#115E59]/[0.09] text-[#0F524E]",
    markerLight: "text-[#0F766E]",
    markerDark: "text-[#5EEAD4]",
    markerBgLight: "bg-[#0F766E]/[0.1]",
    markerBgDark: "bg-[#5EEAD4]/[0.14]",
    markerBarLight: "bg-[#0F766E]",
    markerBarDark: "bg-[#5EEAD4]",
    calloutRuleLight: "border-[#0F766E]/55 bg-[#0F766E]/[0.04]",
    calloutRuleDark: "border-[#5EEAD4]/55 bg-[#5EEAD4]/[0.06]",
    focusBorder: "focus:border-[#0D9488]",
  },
  amber: {
    kickerLight: "text-[#9A5B08]",
    kickerDark: "text-[#FCD34D]",
    kickerWarm: "text-[#8C4F07]",
    kickerPillLight: "bg-[#D97706]/[0.1] text-[#8C5206]",
    kickerPillDark: "bg-[#FCD34D]/[0.14] text-[#FDE07A]",
    kickerPillWarm: "bg-[#B45309]/[0.1] text-[#804706]",
    markerLight: "text-[#9A5B08]",
    markerDark: "text-[#FCD34D]",
    markerBgLight: "bg-[#D97706]/[0.1]",
    markerBgDark: "bg-[#FCD34D]/[0.14]",
    markerBarLight: "bg-[#9A5B08]",
    markerBarDark: "bg-[#FCD34D]",
    calloutRuleLight: "border-[#B45309]/55 bg-[#D97706]/[0.05]",
    calloutRuleDark: "border-[#FBBF24]/55 bg-[#FBBF24]/[0.07]",
    focusBorder: "focus:border-[#D97706]",
  },
  obsidian: {
    kickerLight: "text-[#374151]",
    kickerDark: "text-[#D1D5DB]",
    kickerWarm: "text-[#44403C]",
    kickerPillLight: "bg-[#111315]/[0.06] text-[#1F2937]",
    kickerPillDark: "bg-white/[0.1] text-[#E5E7EB]",
    kickerPillWarm: "bg-[#1C1917]/[0.07] text-[#292524]",
    markerLight: "text-[#111315]",
    markerDark: "text-[#E5E7EB]",
    markerBgLight: "bg-[#111315]/[0.07]",
    markerBgDark: "bg-white/[0.11]",
    markerBarLight: "bg-[#1C1917]",
    markerBarDark: "bg-[#E5E7EB]",
    calloutRuleLight: "border-[#111315]/40 bg-black/[0.03]",
    calloutRuleDark: "border-white/35 bg-white/[0.04]",
    focusBorder: "focus:border-[#374151]",
  },
  terracotta: {
    kickerLight: "text-[#B84318]",
    kickerDark: "text-[#FDBA8C]",
    kickerWarm: "text-[#9E3812]",
    kickerPillLight: "bg-[#EA580C]/[0.09] text-[#A83B14]",
    kickerPillDark: "bg-[#FDBA8C]/[0.14] text-[#FDCBAE]",
    kickerPillWarm: "bg-[#B84318]/[0.09] text-[#923310]",
    markerLight: "text-[#B84318]",
    markerDark: "text-[#FDBA8C]",
    markerBgLight: "bg-[#EA580C]/[0.1]",
    markerBgDark: "bg-[#FDBA8C]/[0.14]",
    markerBarLight: "bg-[#B84318]",
    markerBarDark: "bg-[#FDBA8C]",
    calloutRuleLight: "border-[#B84318]/55 bg-[#EA580C]/[0.04]",
    calloutRuleDark: "border-[#FB923C]/55 bg-[#FB923C]/[0.07]",
    focusBorder: "focus:border-[#EA580C]",
  },
}

type ArchetypeTokens = {
  /** Page canvas classes on real public /p/[slug] route (mobile full-bleed sheet, desktop subtle canvas) */
  publicPageBg: string
  /** Surface card classes when rendered as a desktop sheet */
  desktopSheet: string
  /** Surface classes inside Studio mobile preview */
  mobilePreviewSurface: string
  headingClass: string
  bodyText: string
  mutedText: string
  subtleText: string
  hairline: string
  divideHairline: string
  inputField: string
  isDark: boolean
  isWarmEditorial: boolean
}

const ARCHETYPE_THEMES: Record<MiniLandingConfig["theme"], ArchetypeTokens> = {
  editorial_light: {
    publicPageBg: "bg-[#F3F4F6] text-[#111315]",
    desktopSheet:
      "bg-white text-[#111315] border border-black/[0.07] ring-1 ring-black/[0.03] shadow-[0_2px_6px_rgba(15,23,42,0.04),0_24px_56px_-18px_rgba(15,23,42,0.09)]",
    mobilePreviewSurface:
      "bg-white text-[#111315] border border-black/[0.07] shadow-[0_2px_8px_rgba(15,23,42,0.05),0_16px_36px_-14px_rgba(15,23,42,0.08)]",
    headingClass:
      "font-sans font-semibold text-[24px] sm:text-[34px] leading-[1.13] tracking-[-0.025em] text-[#111315] [text-wrap:balance]",
    bodyText: "text-[#1F2328]",
    mutedText: "text-[#525860]",
    subtleText: "text-[#717984]",
    hairline: "border-black/[0.08]",
    divideHairline: "divide-black/[0.08]",
    inputField:
      "bg-white text-[#111315] placeholder:text-[#8C949E] border border-black/[0.13]",
    isDark: false,
    isWarmEditorial: false,
  },
  midnight_contrast: {
    publicPageBg: "bg-[#090B0F] text-[#F3F4F6]",
    desktopSheet:
      "bg-[#12151C] text-[#F3F4F6] border border-white/[0.09] ring-1 ring-white/[0.03] shadow-[0_28px_64px_-16px_rgba(0,0,0,0.75)]",
    mobilePreviewSurface:
      "bg-[#12151C] text-[#F3F4F6] border border-white/[0.09] shadow-[0_20px_48px_-14px_rgba(0,0,0,0.65)]",
    headingClass:
      "font-sans font-semibold text-[24px] sm:text-[34px] leading-[1.13] tracking-[-0.025em] text-[#F9FAFB] [text-wrap:balance]",
    bodyText: "text-[#E5E7EB]",
    mutedText: "text-[#9CA3AF]",
    subtleText: "text-[#7A828E]",
    hairline: "border-white/[0.09]",
    divideHairline: "divide-white/[0.09]",
    inputField:
      "bg-[#0C0E13] text-[#F3F4F6] placeholder:text-[#6B7280] border border-white/[0.13]",
    isDark: true,
    isWarmEditorial: false,
  },
  warm_expert: {
    publicPageBg: "bg-[#EFEAE0] text-[#1B1816]",
    desktopSheet:
      "bg-[#FCF9F4] text-[#1B1816] border border-[#1C1917]/[0.09] shadow-[0_2px_6px_rgba(28,25,23,0.04),0_26px_54px_-18px_rgba(28,25,23,0.09)]",
    mobilePreviewSurface:
      "bg-[#FCF9F4] text-[#1B1816] border border-[#1C1917]/[0.09] shadow-[0_2px_8px_rgba(28,25,23,0.05),0_16px_36px_-14px_rgba(28,25,23,0.08)]",
    headingClass:
      "font-serif font-semibold [font-variant-numeric:lining-nums_proportional-nums] text-[28px] sm:text-[40px] leading-[1.08] tracking-[-0.02em] text-[#181512] [text-wrap:balance]",
    bodyText: "text-[#292524]",
    mutedText: "text-[#57534E]",
    subtleText: "text-[#78716C]",
    hairline: "border-[#1C1917]/[0.09]",
    divideHairline: "divide-[#1C1917]/[0.09]",
    inputField:
      "bg-[#FFFEFB] text-[#1B1816] placeholder:text-[#9A928A] border border-[#1C1917]/[0.14]",
    isDark: false,
    isWarmEditorial: true,
  },
}

function FreeFunnelAttributionBadge() {
  return (
    <div className="mt-5 flex justify-center px-2">
      <a
        className="inline-flex max-w-full items-center justify-center gap-1.5 rounded-full border border-black/[0.08] bg-white px-3.5 py-1.5 text-center font-medium text-[#18181B] text-[11px] leading-snug shadow-[0_2px_10px_rgba(15,23,42,0.07)] transition-all duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] hover:-translate-y-0.5 hover:border-black/[0.15] hover:shadow-[0_6px_18px_rgba(15,23,42,0.1)]"
        href={ATTRIBUTION_URL}
        rel="noopener noreferrer"
        target="_blank"
      >
        <span>{ATTRIBUTION_LABEL}</span>
        <ExternalLinkIcon
          aria-hidden="true"
          className="size-3 shrink-0 text-[#525860]"
          strokeWidth={1.75}
        />
      </a>
    </div>
  )
}

export function MiniLandingCardSurface({
  config,
  hasTelegram,
  hasMax,
  remainingSeconds,
  phone,
  name,
  errorText,
  submittingChannel,
  fallbackRedirectUrl,
  onPhoneChange,
  onNameChange,
  onSelectChannel,
  previewMode = false,
  viewportMode = "responsive",
}: {
  config: MiniLandingConfig
  hasTelegram: boolean
  hasMax: boolean
  remainingSeconds: number | null
  phone: string
  name: string
  errorText: string | null
  submittingChannel: "telegram" | "max" | null
  fallbackRedirectUrl: string | null
  onPhoneChange?: (val: string) => void
  onNameChange?: (val: string) => void
  onSelectChannel?: (channel: "telegram" | "max") => void
  previewMode?: boolean
  viewportMode?: "responsive" | "mobile" | "desktop"
}) {
  const archetype =
    ARCHETYPE_THEMES[config.theme] ?? ARCHETYPE_THEMES.editorial_light
  const accentKey =
    (config.accentColor as MiniLandingAccentColor | undefined) ?? "indigo"
  const accent = ACCENT_PALETTES[accentKey] ?? ACCENT_PALETTES.indigo

  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(null)

  let kickerPillClass = accent.kickerPillLight
  if (archetype.isDark) {
    kickerPillClass = accent.kickerPillDark
  } else if (archetype.isWarmEditorial) {
    kickerPillClass = accent.kickerPillWarm
  }

  const coverUrl = isSafeImageSrc(config.coverImageUrl)
    ? config.coverImageUrl.trim()
    : null
  const avatarUrl = isSafeImageSrc(config.avatarUrl)
    ? config.avatarUrl.trim()
    : null
  const safeFallbackUrl =
    fallbackRedirectUrl && SAFE_HTTP_URL_RE.test(fallbackRedirectUrl)
      ? fallbackRedirectUrl
      : null

  const author = parseAuthorLine(config.authorName || "")
  const hasAuthor = Boolean(author.name || avatarUrl)
  const badgeText = (config.badgeText || "").trim()
  const hasTimer = config.timerMinutes > 0 && remainingSeconds !== null
  const hasMetaLine = Boolean(badgeText || hasTimer)

  const faqItems = (config.faqItems ?? []).filter(
    (item) => item.question.trim() && item.answer.trim(),
  )
  const socialProofText = (config.socialProofText ?? "").trim()
  const showPoweredByBadge = config.showPoweredByBadge !== false

  const enableDesktopSplit = Boolean(coverUrl) && viewportMode !== "mobile"

  let wrapperMaxWidth = "max-w-[580px]"
  if (enableDesktopSplit) {
    wrapperMaxWidth =
      viewportMode === "desktop"
        ? "max-w-[940px]"
        : "max-w-[580px] md:max-w-[940px]"
  }

  let surfaceClass = `${archetype.mobilePreviewSurface} rounded-[22px]`
  if (viewportMode === "desktop") {
    surfaceClass = `${archetype.desktopSheet} rounded-[24px]`
  } else if (viewportMode === "responsive") {
    surfaceClass = `rounded-[22px] sm:rounded-[26px] ${archetype.desktopSheet}`
  }

  let contentPadding = "px-5 py-7"
  if (viewportMode === "desktop") {
    contentPadding = "p-9 lg:p-11"
  } else if (viewportMode === "responsive") {
    contentPadding = enableDesktopSplit
      ? "px-5 py-7 sm:p-9 lg:p-11"
      : "px-6 py-8 sm:p-11"
  }

  let gridLayoutClass = "w-full"
  if (enableDesktopSplit) {
    gridLayoutClass =
      viewportMode === "desktop"
        ? "grid grid-cols-12 items-stretch"
        : "flex flex-col md:grid md:grid-cols-12 md:items-stretch"
  }

  let mobileCoverWrapClass = "block"
  if (enableDesktopSplit) {
    mobileCoverWrapClass =
      viewportMode === "desktop" ? "hidden" : "block md:hidden"
  }

  let copyColClass = contentPadding
  if (enableDesktopSplit) {
    copyColClass =
      viewportMode === "desktop"
        ? `col-span-7 flex flex-col justify-center ${contentPadding}`
        : `w-full md:col-span-7 md:flex md:flex-col md:justify-center ${contentPadding}`
  }

  const showMastheadDivider =
    archetype.isWarmEditorial && (hasAuthor || hasMetaLine)

  return (
    <div className={`mx-auto w-full ${wrapperMaxWidth}`}>
      <article className={`overflow-hidden ${surfaceClass}`}>
        <div className={gridLayoutClass}>
          {/* Mobile / Single-Column Cover Photo */}
          {coverUrl && (
            <div className={mobileCoverWrapClass}>
              {/* biome-ignore lint/performance/noImgElement: arbitrary user-supplied cover URL */}
              <img
                alt={config.headline}
                className="aspect-[16/10] w-full object-cover"
                height={500}
                src={coverUrl}
                width={800}
              />
            </div>
          )}

          {/* Editorial Copy & Actions Column */}
          <div className={copyColClass}>
            {/* Masthead: Author & Quiet Typographic Kicker */}
            {(hasAuthor || hasMetaLine) && (
              <header
                className={
                  showMastheadDivider
                    ? `mb-6 border-b pb-5 ${archetype.hairline}`
                    : "mb-5"
                }
              >
                {hasAuthor && (
                  <div className="flex items-center gap-3">
                    {avatarUrl && (
                      // biome-ignore lint/performance/noImgElement: arbitrary user-supplied avatar URL
                      <img
                        alt={author.name || "Автор"}
                        className="size-10 shrink-0 rounded-full object-cover"
                        height={40}
                        src={avatarUrl}
                        width={40}
                      />
                    )}
                    {author.name && (
                      <div className="min-w-0 leading-snug">
                        <div className="font-medium text-[14px] tracking-[-0.01em]">
                          {author.name}
                        </div>
                        {author.role && (
                          <div
                            className={`text-[13px] ${archetype.subtleText}`}
                          >
                            {author.role}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {hasMetaLine && (
                  <div
                    className={`${
                      hasAuthor ? "mt-3.5" : ""
                    } flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[12.5px] leading-snug`}
                  >
                    {badgeText && (
                      <span
                        className={`inline-flex items-center rounded-full px-3 py-1 font-medium tracking-[-0.01em] ${kickerPillClass}`}
                      >
                        {badgeText}
                      </span>
                    )}
                    {badgeText && hasTimer && (
                      <span aria-hidden="true" className={archetype.subtleText}>
                        ·
                      </span>
                    )}
                    {hasTimer && remainingSeconds !== null && (
                      <span className={`tabular-nums ${archetype.subtleText}`}>
                        Доступ открыт ещё {formatCountdown(remainingSeconds)}
                      </span>
                    )}
                  </div>
                )}
              </header>
            )}

            {/* Headline & Lead Paragraph */}
            <div>
              <h1 className={archetype.headingClass}>{config.headline}</h1>

              {config.subtitle && (
                <p
                  className={`mt-4 text-[16px] leading-[1.58] [text-wrap:pretty] ${archetype.mutedText}`}
                >
                  {config.subtitle}
                </p>
              )}
            </div>

            {/* Crisp Value Points */}
            {config.bullets.length > 0 && (
              <ul className={`mt-6 space-y-3 ${archetype.bodyText}`}>
                {config.bullets.map((bullet) => (
                  <li
                    className="flex items-start gap-3 text-[15px] leading-[1.52]"
                    key={bullet}
                  >
                    {archetype.isWarmEditorial ? (
                      <span
                        aria-hidden="true"
                        className={`mt-[11px] h-[1.5px] w-3.5 shrink-0 ${
                          archetype.isDark
                            ? accent.markerBarDark
                            : accent.markerBarLight
                        }`}
                      />
                    ) : (
                      <span
                        aria-hidden="true"
                        className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full ${
                          archetype.isDark
                            ? accent.markerBgDark
                            : accent.markerBgLight
                        }`}
                      >
                        <CheckIcon
                          className={`size-3.5 ${
                            archetype.isDark
                              ? accent.markerDark
                              : accent.markerLight
                          }`}
                          strokeWidth={2.25}
                        />
                      </span>
                    )}
                    <span>{bullet}</span>
                  </li>
                ))}
              </ul>
            )}

            {/* Editorial Left-Rule Bonus Callout */}
            {config.giftText && (
              <div
                className={`mt-6 rounded-r-xl border-l-2 py-2.5 pr-4 pl-4 ${
                  archetype.isDark
                    ? accent.calloutRuleDark
                    : accent.calloutRuleLight
                }`}
              >
                <p
                  className={`font-medium text-[14px] leading-[1.5] ${archetype.bodyText}`}
                >
                  {config.giftText}
                </p>
              </div>
            )}

            {/* Optional Pre-Redirect Contact Inputs */}
            {config.collectPhoneBeforeRedirect && (
              <div className="mt-7 space-y-2.5">
                <input
                  className={`h-12 w-full rounded-xl px-4 text-[15px] outline-none transition-colors ${archetype.inputField} ${accent.focusBorder}`}
                  disabled={previewMode}
                  onChange={(e) => onNameChange?.(e.target.value)}
                  placeholder="Ваше имя"
                  type="text"
                  value={name}
                />
                <input
                  className={`h-12 w-full rounded-xl px-4 text-[15px] outline-none transition-colors ${archetype.inputField} ${accent.focusBorder}`}
                  disabled={previewMode}
                  onChange={(e) => onPhoneChange?.(e.target.value)}
                  placeholder="+7 (999) 000-00-00"
                  type="tel"
                  value={phone}
                />
              </div>
            )}

            {/* Validation / Submission Error */}
            {errorText && (
              <p
                className="mt-4 text-[#DC2626] text-[13px] leading-snug dark:text-[#F87171]"
                role="alert"
              >
                {errorText}
              </p>
            )}

            {/* Tactile Messenger CTAs */}
            <div className="mt-7 flex flex-col gap-2.5">
              {(hasTelegram || !(hasTelegram || hasMax)) && (
                <button
                  className="group flex min-h-[54px] w-full cursor-pointer items-center justify-between gap-3 rounded-[14px] bg-[#229ED9] px-5 py-3 font-medium text-[15px] text-white shadow-[0_6px_18px_-6px_rgba(34,158,217,0.45)] transition-all duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] hover:-translate-y-0.5 hover:bg-[#1B93CD] hover:shadow-[0_10px_22px_-8px_rgba(34,158,217,0.55)] active:translate-y-0 active:scale-[0.995] disabled:cursor-not-allowed disabled:opacity-60"
                  disabled={Boolean(submittingChannel)}
                  onClick={() => {
                    if (!previewMode) {
                      onSelectChannel?.("telegram")
                    }
                  }}
                  type="button"
                >
                  <span className="flex items-center gap-2.5 tracking-[-0.01em]">
                    <TelegramPlaneIcon className="size-[18px] shrink-0" />
                    <span>
                      {config.telegramButtonLabel || "Забрать в Telegram"}
                    </span>
                  </span>
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-white/15 transition-transform duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:translate-x-0.5">
                    {submittingChannel === "telegram" ? (
                      <Loader2Icon
                        className="size-4 animate-spin"
                        strokeWidth={1.75}
                      />
                    ) : (
                      <ArrowRightIcon className="size-4" strokeWidth={1.75} />
                    )}
                  </span>
                </button>
              )}

              {hasMax && (
                <button
                  className="group flex min-h-[54px] w-full cursor-pointer items-center justify-between gap-3 rounded-[14px] bg-[#5B4BFF] px-5 py-3 font-medium text-[15px] text-white shadow-[0_6px_18px_-6px_rgba(91,75,255,0.45)] transition-all duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] hover:-translate-y-0.5 hover:bg-[#4F3FF2] hover:shadow-[0_10px_22px_-8px_rgba(91,75,255,0.55)] active:translate-y-0 active:scale-[0.995] disabled:cursor-not-allowed disabled:opacity-60"
                  disabled={Boolean(submittingChannel)}
                  onClick={() => {
                    if (!previewMode) {
                      onSelectChannel?.("max")
                    }
                  }}
                  type="button"
                >
                  <span className="flex items-center gap-2.5 tracking-[-0.01em]">
                    <MaxMessengerIcon
                      className="size-[18px] shrink-0"
                      variant="glyph"
                    />
                    <span>{config.maxButtonLabel || "Забрать в MAX"}</span>
                  </span>
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-white/15 transition-transform duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:translate-x-0.5">
                    {submittingChannel === "max" ? (
                      <Loader2Icon
                        className="size-4 animate-spin"
                        strokeWidth={1.75}
                      />
                    ) : (
                      <ArrowRightIcon className="size-4" strokeWidth={1.75} />
                    )}
                  </span>
                </button>
              )}
            </div>

            {/* Quiet Plain-Text Social Proof (No Bordered Pill, No Blinking Dot) */}
            {socialProofText && (
              <p
                className={`mt-3.5 text-[13px] leading-snug ${archetype.mutedText}`}
              >
                {socialProofText}
              </p>
            )}

            {/* Manual Fallback Redirect Link */}
            {safeFallbackUrl && (
              <div className="mt-4">
                <a
                  className={`inline-flex items-center gap-1.5 font-medium text-[13px] underline underline-offset-4 ${archetype.bodyText}`}
                  href={safeFallbackUrl}
                  rel="noopener noreferrer"
                >
                  <span>
                    Открыть мессенджер вручную, если переход не сработал
                  </span>
                  <ExternalLinkIcon
                    className="size-3.5 shrink-0"
                    strokeWidth={1.5}
                  />
                </a>
              </div>
            )}

            {/* Clean Hairline FAQ Accordion (No Boxes, No Outlines) */}
            {faqItems.length > 0 && (
              <div
                className={`mt-8 divide-y border-t ${archetype.hairline} ${archetype.divideHairline}`}
              >
                {faqItems.map((item, idx) => {
                  const isOpen = openFaqIndex === idx
                  return (
                    <div key={item.question}>
                      <button
                        aria-expanded={isOpen}
                        className="flex w-full cursor-pointer items-center justify-between gap-4 py-3.5 text-left font-medium text-[14px] leading-snug"
                        onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                        type="button"
                      >
                        <span>{item.question}</span>
                        <ChevronDownIcon
                          className={`size-4 shrink-0 transition-transform duration-200 ${
                            isOpen ? "rotate-180" : ""
                          } ${archetype.subtleText}`}
                          strokeWidth={1.75}
                        />
                      </button>
                      {isOpen && (
                        <p
                          className={`pb-4 text-[14px] leading-[1.55] ${archetype.mutedText}`}
                        >
                          {item.answer}
                        </p>
                      )}
                    </div>
                  )
                })}
              </div>
            )}

            {/* Legal Consent on Editorial Axis */}
            {config.legalFooterText && (
              <footer className="mt-6">
                <p
                  className={`text-[12px] leading-[1.5] ${archetype.subtleText}`}
                >
                  {config.legalFooterText}
                </p>
              </footer>
            )}
          </div>

          {/* Desktop Right-Hand Edge-to-Edge Cover Photo */}
          {enableDesktopSplit && coverUrl && (
            <div
              className={
                viewportMode === "desktop"
                  ? `col-span-5 border-l ${archetype.hairline}`
                  : `hidden border-l md:col-span-5 md:block ${archetype.hairline}`
              }
            >
              {/* biome-ignore lint/performance/noImgElement: arbitrary user-supplied cover URL */}
              <img
                alt={config.headline}
                className="h-full min-h-[420px] w-full object-cover"
                height={900}
                src={coverUrl}
                width={720}
              />
            </div>
          )}
        </div>
      </article>
      {showPoweredByBadge && <FreeFunnelAttributionBadge />}
    </div>
  )
}

export function PublicMiniLanding({
  landing,
}: {
  landing: PublicMiniLandingDto
}) {
  const { config } = landing
  const archetype = useMemo(
    () => ARCHETYPE_THEMES[config.theme] ?? ARCHETYPE_THEMES.editorial_light,
    [config.theme],
  )

  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(
    config.timerMinutes > 0 ? config.timerMinutes * 60 : null,
  )
  const [phone, setPhone] = useState("")
  const [name, setName] = useState("")
  const [honeypot, setHoneypot] = useState("")
  const [errorText, setErrorText] = useState<string | null>(null)
  const [submittingChannel, setSubmittingChannel] = useState<
    "telegram" | "max" | null
  >(null)
  const [fallbackRedirectUrl, setFallbackRedirectUrl] = useState<string | null>(
    null,
  )
  const idempotencyRef = useRef<string | null>(null)
  const lastFingerprintRef = useRef<string | null>(null)
  const customRootRef = useRef<HTMLDivElement | null>(null)
  const customMountedHtmlRef = useRef<string | null>(null)
  const bodySnippetRef = useRef<HTMLDivElement | null>(null)

  const isCustomHtmlMode =
    config.renderMode === "custom_html" && Boolean(config.customHtml?.trim())

  const defaultChannel: "telegram" | "max" =
    landing.hasTelegram || !landing.hasMax ? "telegram" : "max"

  useEffect(() => {
    if (landing.abVariant !== "a" && landing.abVariant !== "b") {
      return
    }
    try {
      const params = new URLSearchParams(window.location.search)
      if (!params.has("ff_variant")) {
        // biome-ignore lint/suspicious/noDocumentCookie: sticky A/B assignment cookie scoped to /p
        document.cookie = `ff_ab_${encodeURIComponent(landing.slug)}=${landing.abVariant}; Path=/p; Max-Age=2592000; SameSite=Lax`
      }
    } catch {
      // Ignore cookie write errors in restricted webviews
    }
  }, [landing.abVariant, landing.slug])

  useEffect(() => {
    if (config.timerMinutes <= 0) {
      return
    }
    const storageKey = `ff_ml_deadline_${landing.slug}`
    const now = Date.now()
    let deadline = 0
    try {
      deadline = Number(window.sessionStorage.getItem(storageKey) || "0")
      if (!deadline || deadline <= now) {
        deadline = now + config.timerMinutes * 60 * 1000
        window.sessionStorage.setItem(storageKey, String(deadline))
      }
    } catch {
      deadline = now + config.timerMinutes * 60 * 1000
    }

    const tick = () => {
      const diff = Math.max(0, Math.floor((deadline - Date.now()) / 1000))
      setRemainingSeconds(diff)
    }
    tick()
    const id = window.setInterval(tick, 1000)
    return () => window.clearInterval(id)
  }, [config.timerMinutes, landing.slug])

  const handleSelectChannel = async (
    channel: "telegram" | "max",
    overrideFields?: FreeFunnelLeadFields,
  ) => {
    setErrorText(null)
    const resolvedName = (overrideFields?.name ?? name).trim()
    const resolvedPhone = (overrideFields?.phone ?? phone).trim()
    const resolvedEmail = (overrideFields?.email ?? "").trim()

    if (config.collectPhoneBeforeRedirect && resolvedPhone.length < 6) {
      setErrorText("Пожалуйста, укажите телефон для получения материалов")
      return
    }

    const fingerprint = `${channel}:${resolvedName}:${resolvedPhone}:${resolvedEmail}`
    if (!idempotencyRef.current || lastFingerprintRef.current !== fingerprint) {
      idempotencyRef.current = `${generateClientIdempotencyKey()}_${channel}`
      lastFingerprintRef.current = fingerprint
    }

    setSubmittingChannel(channel)
    try {
      const params = new URLSearchParams(window.location.search)
      const res = await fetch(
        `/api/public/funnel-leads/${encodeURIComponent(landing.slug)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chosenChannel: channel,
            abVariant: landing.abVariant,
            name: resolvedName || undefined,
            phone: resolvedPhone || undefined,
            email: resolvedEmail || undefined,
            _hp: honeypot || undefined,
            idempotencyKey: idempotencyRef.current,
            utmSource: params.get("utm_source") || undefined,
            utmMedium: params.get("utm_medium") || undefined,
            utmCampaign: params.get("utm_campaign") || undefined,
            utmContent: params.get("utm_content") || undefined,
            utmTerm: params.get("utm_term") || undefined,
            yclid:
              params.get("yclid") ||
              readCookieSafe(YM_YCLID_COOKIE_RE) ||
              undefined,
            metrikaClientId: readCookieSafe(YM_UID_COOKIE_RE),
            landingUrl: window.location.href,
            referrerUrl: document.referrer || undefined,
          }),
        },
      )

      const data = (await res.json()) as {
        ok?: boolean
        error?: string
        telegramUrl?: string | null
        maxUrl?: string | null
      }

      if (!(res.ok && data.ok)) {
        idempotencyRef.current = null
        throw new Error(data.error || "Не удалось подготовить ссылку в бота")
      }

      const win = window as unknown as {
        ym?: (id: number, action: string, goal: string) => void
        VK?: { Goal?: (goal: string) => void }
      }

      if (landing.metrikaCounterId && typeof win.ym === "function") {
        win.ym(
          Number(landing.metrikaCounterId),
          "reachGoal",
          landing.metrikaGoalLead || "ff_site_lead",
        )
      }
      if (landing.vkPixelId && typeof win.VK?.Goal === "function") {
        win.VK.Goal("lead")
      }

      const targetUrl =
        channel === "max"
          ? (data.maxUrl ?? data.telegramUrl)
          : (data.telegramUrl ?? data.maxUrl)

      if (!(targetUrl && SAFE_HTTP_URL_RE.test(targetUrl))) {
        setErrorText(
          "К этому мини-лендингу ещё не привязан активный бот мессенджера",
        )
        return
      }

      setFallbackRedirectUrl(targetUrl)
      window.location.assign(targetUrl)
    } catch (err) {
      setErrorText(
        err instanceof Error ? err.message : "Ошибка перехода в мессенджер",
      )
    } finally {
      setSubmittingChannel(null)
    }
  }

  const submitHandlerRef = useRef(handleSelectChannel)
  submitHandlerRef.current = handleSelectChannel

  // 1. Expose window.FreeFunnel JS bridge before custom scripts execute
  useEffect(() => {
    window.FreeFunnel = {
      slug: landing.slug,
      abVariant: landing.abVariant,
      hasTelegram: landing.hasTelegram,
      hasMax: landing.hasMax,
      open: async (channel, fields) => {
        const resolved =
          channel === "max" || channel === "telegram" ? channel : defaultChannel
        await submitHandlerRef.current(resolved, fields)
      },
      submit: async (fields) => {
        const resolved =
          fields?.chosenChannel === "max" ||
          fields?.chosenChannel === "telegram"
            ? fields.chosenChannel
            : defaultChannel
        await submitHandlerRef.current(resolved, fields)
      },
    }
    return () => {
      window.FreeFunnel = undefined
    }
  }, [
    landing.slug,
    landing.abVariant,
    landing.hasTelegram,
    landing.hasMax,
    defaultChannel,
  ])

  // 2. Mount custom_html markup, execute inline/external scripts once, and bind delegated handlers
  useEffect(() => {
    if (!isCustomHtmlMode) {
      return
    }
    const rootEl = customRootRef.current
    const rawHtml = (config.customHtml ?? "").trim()
    if (!(rootEl && rawHtml)) {
      return
    }
    if (customMountedHtmlRef.current === rawHtml) {
      return
    }
    customMountedHtmlRef.current = rawHtml

    const unmountHtml = mountCustomHtmlIntoContainer(rootEl, rawHtml)

    const onClick = (event: MouseEvent) => {
      const target = event.target
      if (!(target instanceof Element)) {
        return
      }
      const trigger = target.closest(
        '[data-ff-channel="telegram"], [data-ff-channel="max"], a[href="#ff-telegram"], a[href="#ff-max"]',
      )
      if (!(trigger && rootEl.contains(trigger))) {
        return
      }

      event.preventDefault()
      const attrChannel = trigger.getAttribute("data-ff-channel")
      const hrefVal = trigger.getAttribute("href")
      const channel: "telegram" | "max" =
        attrChannel === "max" || hrefVal === "#ff-max" ? "max" : "telegram"

      const scope = trigger.closest("form") ?? rootEl
      const { fields, invalidRequiredInput } = extractCustomDomFields(
        scope,
        rootEl,
      )
      if (invalidRequiredInput) {
        invalidRequiredInput.reportValidity?.()
        return
      }

      submitHandlerRef.current(channel, fields)
    }

    const onSubmit = (event: SubmitEvent) => {
      const target = event.target
      if (!(target instanceof HTMLFormElement)) {
        return
      }
      if (!(target.matches("form[data-ff-form]") && rootEl.contains(target))) {
        return
      }

      event.preventDefault()
      const fd = new FormData(target)
      const { fields } = extractCustomDomFields(target, rootEl)

      const submitterChannel = event.submitter?.getAttribute("data-ff-channel")
      const formAttrChannel = target.getAttribute("data-ff-channel")
      const fdChannel = fd.get("chosenChannel")

      let channel: "telegram" | "max" = defaultChannel
      if (submitterChannel === "telegram" || submitterChannel === "max") {
        channel = submitterChannel
      } else if (fdChannel === "telegram" || fdChannel === "max") {
        channel = fdChannel
      } else if (formAttrChannel === "telegram" || formAttrChannel === "max") {
        channel = formAttrChannel
      }

      const getFormString = (key: string): string | undefined => {
        const val = fd.get(key)
        return typeof val === "string" && val.trim() ? val.trim() : undefined
      }

      submitHandlerRef.current(channel, {
        name: getFormString("name") ?? fields.name,
        phone: getFormString("phone") ?? fields.phone,
        email: getFormString("email") ?? fields.email,
        chosenChannel: channel,
      })
    }

    rootEl.addEventListener("click", onClick)
    rootEl.addEventListener("submit", onSubmit)

    return () => {
      rootEl.removeEventListener("click", onClick)
      rootEl.removeEventListener("submit", onSubmit)
      unmountHtml()
      customMountedHtmlRef.current = null
    }
  }, [isCustomHtmlMode, config.customHtml, defaultChannel])

  // 3. Inject custom <head> and <body> snippets on public /p/[slug] only
  useInjectHtmlSnippets(
    config.customHeadHtml,
    config.customBodyHtml,
    bodySnippetRef,
  )

  const numericMetrika = landing.metrikaCounterId
    ? Number(landing.metrikaCounterId.replace(NON_DIGIT_RE, ""))
    : 0
  const safeVkPixel = landing.vkPixelId
    ? landing.vkPixelId.replace(UNSAFE_PIXEL_CHAR_RE, "")
    : ""
  const sanitizedCss = config.customCss?.trim()
    ? sanitizeMiniLandingCss(config.customCss)
    : ""
  const safePublicFallbackUrl =
    fallbackRedirectUrl && SAFE_HTTP_URL_RE.test(fallbackRedirectUrl)
      ? fallbackRedirectUrl
      : null

  return (
    <main
      className={
        isCustomHtmlMode
          ? "relative flex min-h-[100dvh] w-full flex-col overflow-x-hidden"
          : `relative flex min-h-[100dvh] flex-col justify-center overflow-x-hidden px-3.5 py-6 sm:px-6 sm:py-14 ${archetype.publicPageBg}`
      }
    >
      {/* Hidden Honeypot Input for Bot Mitigation */}
      <div aria-hidden="true" className="sr-only">
        <label htmlFor="ff-ml-hp">Оставить пустым</label>
        <input
          autoComplete="off"
          id="ff-ml-hp"
          name="_hp"
          onChange={(e) => setHoneypot(e.target.value)}
          tabIndex={-1}
          type="text"
          value={honeypot}
        />
      </div>

      {sanitizedCss && (
        <style
          // biome-ignore lint/security/noDangerouslySetInnerHtml: CSS escaped via sanitizeMiniLandingCss to prevent style tag breakout
          dangerouslySetInnerHTML={{ __html: sanitizedCss }}
        />
      )}

      {numericMetrika > 0 && (
        <Script id="ff-ym-counter" strategy="afterInteractive">
          {`(function(m,e,t,r,i,k,a){m[i]=m[i]||function(){(m[i].a=m[i].a||[]).push(arguments)};m[i].l=1*new Date();for(var j=0;j<document.scripts.length;j++){if(document.scripts[j].src===r){return;}}k=e.createElement(t),a=e.getElementsByTagName(t)[0],k.async=1,k.src=r,a.parentNode.insertBefore(k,a)})(window,document,"script","https://mc.yandex.ru/metrika/tag.js","ym");ym(${numericMetrika},"init",{clickmap:true,trackLinks:true,accurateTrackBounce:true});`}
        </Script>
      )}
      {safeVkPixel && (
        <Script id="ff-vk-pixel" strategy="afterInteractive">
          {`!function(){var t=document.createElement("script");t.type="text/javascript",t.async=!0,t.src="https://vk.com/js/api/openapi.js?169",t.onload=function(){window.VK&&window.VK.Retargeting&&(window.VK.Retargeting.Init("${safeVkPixel}"),window.VK.Retargeting.Hit())},document.head.appendChild(t)}();`}
        </Script>
      )}

      {isCustomHtmlMode ? (
        <>
          <div className="min-h-[100dvh] w-full flex-1" ref={customRootRef} />
          {config.showPoweredByBadge !== false && (
            <div className="w-full px-4 pb-6">
              <FreeFunnelAttributionBadge />
            </div>
          )}
          {(errorText || safePublicFallbackUrl) && (
            <div className="fixed inset-x-0 bottom-4 z-50 mx-auto max-w-md px-4">
              <div className="flex items-start justify-between gap-3 rounded-2xl border border-white/10 bg-[#181A1F]/95 px-4 py-3 text-[13px] text-white shadow-lg backdrop-blur-md">
                <div className="min-w-0 space-y-1.5 leading-snug">
                  {errorText && (
                    <p className="text-[#FCA5A5]" role="alert">
                      {errorText}
                    </p>
                  )}
                  {safePublicFallbackUrl && (
                    <a
                      className="inline-flex items-center gap-1.5 font-medium text-white underline underline-offset-4"
                      href={safePublicFallbackUrl}
                      rel="noopener noreferrer"
                    >
                      <span>
                        Открыть мессенджер вручную, если переход не сработал
                      </span>
                      <ExternalLinkIcon
                        className="size-3.5 shrink-0"
                        strokeWidth={1.5}
                      />
                    </a>
                  )}
                </div>
                <button
                  aria-label="Закрыть уведомление"
                  className="shrink-0 cursor-pointer rounded-md p-0.5 text-white/65 transition-colors hover:text-white"
                  onClick={() => {
                    setErrorText(null)
                    setFallbackRedirectUrl(null)
                  }}
                  type="button"
                >
                  <XIcon className="size-4" />
                </button>
              </div>
            </div>
          )}
        </>
      ) : (
        <div className="relative z-10 w-full">
          <MiniLandingCardSurface
            config={config}
            errorText={errorText}
            fallbackRedirectUrl={fallbackRedirectUrl}
            hasMax={landing.hasMax}
            hasTelegram={landing.hasTelegram}
            name={name}
            onNameChange={setName}
            onPhoneChange={setPhone}
            onSelectChannel={handleSelectChannel}
            phone={phone}
            remainingSeconds={remainingSeconds}
            submittingChannel={submittingChannel}
          />
        </div>
      )}

      <div ref={bodySnippetRef} />
    </main>
  )
}
