const ALPHANUMERIC_START_RE = /^[\p{L}\p{N}]/u
const WHITESPACE_SPLIT_RE = /\s+/

export function getInitials(name?: string | null, fallback = "?"): string {
  const trimmed = name?.trim() ?? ""
  if (!trimmed) {
    return fallback
  }

  const words = trimmed
    .split(WHITESPACE_SPLIT_RE)
    .filter((word) => ALPHANUMERIC_START_RE.test(word))

  if (words.length >= 2) {
    const first = Array.from(words[0])[0] ?? ""
    const second = Array.from(words[1])[0] ?? ""
    return `${first}${second}`.toUpperCase()
  }

  return Array.from(trimmed).slice(0, 2).join("").toUpperCase()
}
