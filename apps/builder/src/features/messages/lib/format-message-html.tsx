import type { ReactNode } from "react"

// Replacement character (\uFFFD) and BMP Private Use Area (\uE000-\uF8FF) that
// render as missing-glyph tofu boxes when corrupted icon codepoints leak in.
const TOFU_CHARS_RE = /[\uFFFD\uE000-\uF8FF]/g

const KNOWN_PREVIEW_TAG_DETECT_RE =
  /<\/?(?:b|strong|i|em|u|ins|s|strike|del|code|pre|tg-spoiler|a)(?:\s+[^>]*)?>|<br\s*\/?>/i

const KNOWN_PREVIEW_TAG_STRIP_RE =
  /<\/?(?:b|strong|i|em|u|ins|s|strike|del|code|pre|tg-spoiler|a)(?:\s+[^>]*)?>/gi

const BR_TAG_GLOBAL_RE = /<br\s*\/?>/gi

const SAFE_HREF_RE = /^(?:https?:\/\/|mailto:|tel:)/i

const KNOWN_INLINE_DETECT_RE =
  /<(?:b|strong|i|em|u|ins|s|strike|del|code|a\s+href=|br\s*\/?>)/i

const TOKEN_SCAN_RE =
  /<br\s*\/?>|<\/(b|strong|i|em|u|ins|s|strike|del|code|a)>|<(b|strong|i|em|u|ins|s|strike|del|code)>|<a\s+href=(?:"([^"]*)"|'([^']*)')(?:\s+[^>]*)?>/gi

type CanonicalTag = "b" | "i" | "u" | "s" | "code" | "a"

const MAX_NESTING_DEPTH = 8

function normalizeTagKind(raw: string): CanonicalTag {
  switch (raw.toLowerCase()) {
    case "b":
    case "strong":
      return "b"
    case "i":
    case "em":
      return "i"
    case "u":
    case "ins":
      return "u"
    case "s":
    case "strike":
    case "del":
      return "s"
    case "code":
      return "code"
    default:
      return "a"
  }
}

function decodeBasicEntities(value: string): string {
  if (!value.includes("&")) {
    return value
  }
  return value
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
}

export function stripTofuCharacters(input: string): string {
  return input.replace(TOFU_CHARS_RE, "")
}

/**
 * Strips known Telegram/MAX inline HTML formatting tags for single-line plain
 * text conversation previews while leaving non-HTML `<...>` text untouched.
 */
export function stripMessagePreviewHtml(input: string): string {
  const cleaned = stripTofuCharacters(input)
  if (!KNOWN_PREVIEW_TAG_DETECT_RE.test(cleaned)) {
    return cleaned
  }

  const stripped = decodeBasicEntities(
    cleaned
      .replace(BR_TAG_GLOBAL_RE, " ")
      .replace(KNOWN_PREVIEW_TAG_STRIP_RE, ""),
  )
    .replace(/\s+/g, " ")
    .trim()

  return stripped || cleaned
}

type RawSegment =
  | { type: "text"; value: string }
  | { type: "node"; node: ReactNode }

type StackFrame = {
  kind: CanonicalTag
  rawOpen: string
  href?: string
  children: RawSegment[]
}

function createSafeElement(
  kind: CanonicalTag,
  key: string,
  children: ReactNode[],
  href?: string,
): ReactNode {
  switch (kind) {
    case "b":
      return <strong key={key}>{children}</strong>
    case "i":
      return <em key={key}>{children}</em>
    case "u":
      return (
        <span className="underline" key={key}>
          {children}
        </span>
      )
    case "s":
      return <s key={key}>{children}</s>
    case "code":
      return (
        <code
          className="rounded bg-black/10 px-1 py-0.5 font-mono text-xs"
          key={key}
        >
          {children}
        </code>
      )
    default:
      return (
        <a
          className="font-medium underline underline-offset-2"
          href={href}
          key={key}
          rel="noopener noreferrer"
          target="_blank"
        >
          {children}
        </a>
      )
  }
}

function segmentsToReactNodes(
  segments: RawSegment[],
  decodeEntities: boolean,
): ReactNode[] {
  const out: ReactNode[] = []
  for (const seg of segments) {
    if (seg.type === "text") {
      const text = decodeEntities ? decodeBasicEntities(seg.value) : seg.value
      if (!text) {
        continue
      }
      if (typeof out.at(-1) === "string") {
        out[out.length - 1] = `${out.at(-1) as string}${text}`
      } else {
        out.push(text)
      }
    } else {
      out.push(seg.node)
    }
  }
  return out
}

/**
 * Pure, XSS-safe parser turning closed Telegram/MAX inline HTML tags (`<b>`,
 * `<strong>`, `<i>`, `<em>`, `<u>`, `<s>`, `<del>`, `<code>`, `<br>`, and
 * `<a href="https://...|mailto:...|tel:...">`) into real React elements
 * without `dangerouslySetInnerHTML`. Unrecognized or unclosed `<...>` stay
 * plain escaped React text nodes.
 */
export function renderSafeMessageText(
  input: string | null | undefined,
): ReactNode {
  if (!input) {
    return input
  }

  const cleaned = stripTofuCharacters(input)
  if (!KNOWN_INLINE_DETECT_RE.test(cleaned)) {
    return cleaned
  }

  const rootSegments: RawSegment[] = []
  const stack: StackFrame[] = []
  let renderedElementCount = 0
  let cursor = 0

  const currentTarget = () => stack.at(-1)?.children ?? rootSegments

  const pushText = (value: string) => {
    if (!value) {
      return
    }
    currentTarget().push({ type: "text", value })
  }

  TOKEN_SCAN_RE.lastIndex = 0
  for (
    let match = TOKEN_SCAN_RE.exec(cleaned);
    match !== null;
    match = TOKEN_SCAN_RE.exec(cleaned)
  ) {
    if (match.index > cursor) {
      pushText(cleaned.slice(cursor, match.index))
    }
    cursor = match.index + match[0].length

    const rawToken = match[0]
    const closingName = match[1]
    const openingSimpleName = match[2]
    const anchorHrefDouble = match[3]
    const anchorHrefSingle = match[4]

    if (rawToken.toLowerCase().startsWith("<br")) {
      renderedElementCount += 1
      currentTarget().push({
        type: "node",
        node: <br key={`br-${renderedElementCount}`} />,
      })
      continue
    }

    if (openingSimpleName) {
      if (stack.length >= MAX_NESTING_DEPTH) {
        pushText(rawToken)
        continue
      }
      stack.push({
        kind: normalizeTagKind(openingSimpleName),
        rawOpen: rawToken,
        children: [],
      })
      continue
    }

    if (anchorHrefDouble !== undefined || anchorHrefSingle !== undefined) {
      const rawHref = anchorHrefDouble ?? anchorHrefSingle ?? ""
      const decodedHref = decodeBasicEntities(rawHref).trim()
      if (
        !SAFE_HREF_RE.test(decodedHref) ||
        stack.length >= MAX_NESTING_DEPTH
      ) {
        pushText(rawToken)
        continue
      }
      stack.push({
        kind: "a",
        rawOpen: rawToken,
        href: decodedHref,
        children: [],
      })
      continue
    }

    if (closingName) {
      const targetKind = normalizeTagKind(closingName)
      let matchIdx = -1
      for (let i = stack.length - 1; i >= 0; i -= 1) {
        if (stack[i].kind === targetKind) {
          matchIdx = i
          break
        }
      }

      if (matchIdx === -1) {
        pushText(rawToken)
        continue
      }

      // Flatten any unclosed inner frames above `matchIdx` back into literal text
      while (stack.length - 1 > matchIdx) {
        const unclosed = stack.pop()
        if (unclosed) {
          currentTarget().push({ type: "text", value: unclosed.rawOpen })
          currentTarget().push(...unclosed.children)
        }
      }

      const closed = stack.pop()
      if (closed) {
        renderedElementCount += 1
        const elementChildren = segmentsToReactNodes(closed.children, true)
        currentTarget().push({
          type: "node",
          node: createSafeElement(
            closed.kind,
            `el-${renderedElementCount}`,
            elementChildren,
            closed.href,
          ),
        })
      }
    }
  }

  if (cursor < cleaned.length) {
    pushText(cleaned.slice(cursor))
  }

  // Flatten any remaining unclosed frames so `<b>unclosed` stays literal
  while (stack.length > 0) {
    const unclosed = stack.pop()
    if (unclosed) {
      currentTarget().push({ type: "text", value: unclosed.rawOpen })
      currentTarget().push(...unclosed.children)
    }
  }

  if (renderedElementCount === 0) {
    return cleaned
  }

  return segmentsToReactNodes(rootSegments, true)
}
