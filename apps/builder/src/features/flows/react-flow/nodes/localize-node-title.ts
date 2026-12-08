const DEFAULT_ENGLISH_NODE_TITLES = new Set([
  "Send Message",
  "Start Flow",
  "Perform Action",
  "Condition",
  "Send Mail",
  "Split Traffic",
  "Wait",
  "Follow Up",
  "Landing Page",
  "Add Notes",
])

const NUMBERED_NODE_PATTERN = /^(.+?)\s+(#\d+)$/

export function resolveLocalizedNodeTitle(
  rawName: string,
  localizedDefaultLabel?: string,
): string {
  if (!localizedDefaultLabel) {
    return rawName
  }
  const trimmed = rawName.trim()
  if (DEFAULT_ENGLISH_NODE_TITLES.has(trimmed)) {
    return localizedDefaultLabel
  }
  const match = trimmed.match(NUMBERED_NODE_PATTERN)
  if (match && DEFAULT_ENGLISH_NODE_TITLES.has(match[1])) {
    return `${localizedDefaultLabel} ${match[2]}`
  }
  return rawName
}
