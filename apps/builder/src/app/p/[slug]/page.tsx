import { funnelLeadService } from "@chatbotx.io/business"
import type { Metadata } from "next"
import { cookies, headers } from "next/headers"
import { notFound } from "next/navigation"
import { PublicMiniLanding } from "@/features/mini-landings/public-mini-landing"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const HTTP_URL_RE = /^https?:\/\//i
const BOT_UA_RE =
  /bot|crawler|spider|headless|preview|facebookexternalhit|telegrambot|vkshare|whatsapp|slurp|discordbot|linkedinbot/i

function resolveOgImages(
  coverImageUrl?: string | null,
  avatarUrl?: string | null,
): string[] | undefined {
  const candidate = [coverImageUrl, avatarUrl].find((url): url is string =>
    Boolean(url && HTTP_URL_RE.test(url)),
  )
  return candidate ? [candidate] : undefined
}

function parseAbVariant(raw: unknown): "a" | "b" | undefined {
  const value = Array.isArray(raw) ? raw[0] : raw
  if (value === "a" || value === "b") {
    return value
  }
  return
}

export async function generateMetadata(props: {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ ff_variant?: string | string[] }>
}): Promise<Metadata> {
  const [{ slug }, query, cookieStore] = await Promise.all([
    props.params,
    props.searchParams,
    cookies(),
  ])
  const forcedVariant = parseAbVariant(query.ff_variant)
  const cookieVariant = parseAbVariant(
    cookieStore.get(`ff_ab_${encodeURIComponent(slug)}`)?.value,
  )
  const landing = await funnelLeadService.getPublicMiniLandingBySlug(slug, {
    recordView: false,
    forcedVariant,
    cookieVariant,
  })
  if (!landing) {
    return { title: "Страница не найдена" }
  }

  const title = landing.config.authorName
    ? `${landing.config.headline} — ${landing.config.authorName}`
    : landing.config.headline
  const description =
    landing.config.subtitle ||
    landing.config.badgeText ||
    "Материалы доступны сразу в мессенджере"
  const images = resolveOgImages(
    landing.config.coverImageUrl,
    landing.config.avatarUrl,
  )

  return {
    title,
    description,
    openGraph: {
      type: "website",
      title,
      description,
      ...(images ? { images } : {}),
    },
    twitter: {
      card: images ? "summary_large_image" : "summary",
      title,
      description,
      ...(images ? { images } : {}),
    },
  }
}

export default async function PublicMiniLandingPage(props: {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ ff_variant?: string | string[] }>
}) {
  const [{ slug }, query, reqHeaders, cookieStore] = await Promise.all([
    props.params,
    props.searchParams,
    headers(),
    cookies(),
  ])

  const purpose = reqHeaders.get("purpose") ?? ""
  const secPurpose = reqHeaders.get("sec-purpose") ?? ""
  const isPrefetch =
    purpose === "prefetch" ||
    secPurpose.includes("prefetch") ||
    reqHeaders.get("next-router-prefetch") !== null ||
    reqHeaders.get("x-middleware-prefetch") !== null
  const ua = reqHeaders.get("user-agent") ?? ""
  const isBot = BOT_UA_RE.test(ua)

  const forcedVariant = parseAbVariant(query.ff_variant)
  const cookieVariant = parseAbVariant(
    cookieStore.get(`ff_ab_${encodeURIComponent(slug)}`)?.value,
  )

  const landing = await funnelLeadService.getPublicMiniLandingBySlug(slug, {
    recordView: !(isPrefetch || isBot || Boolean(forcedVariant)),
    forcedVariant,
    cookieVariant,
  })
  if (!landing) {
    return notFound()
  }

  return <PublicMiniLanding landing={landing} />
}
