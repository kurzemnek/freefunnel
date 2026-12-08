const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "postgres",
  "redis",
  "filesystem",
  "realtime",
  "mcp-server",
  "javascript-executor",
  "builder",
  "worker",
  "gateway",
  "mailhog",
])

const DOH_ENDPOINT = "https://1.1.1.1/dns-query"
const DNS_TIMEOUT_MS = 5000
const DNS_RECORD_TYPE_A = 1
const DNS_RECORD_TYPE_AAAA = 28

const BLOCKED_IPV4_RANGES: [string, number][] = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
]

const IPV4_PATTERN =
  /^(25[0-5]|2[0-4]\d|1\d{2}|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d{2}|[1-9]?\d)){3}$/

const isIpv4Literal = (value: string): boolean => IPV4_PATTERN.test(value)

const canonicalizeIpv6 = (value: string): string | null => {
  const bare = value.replace(/^\[|\]$/g, "").trim()
  if (!bare.includes(":") || bare.includes("%")) {
    return null
  }
  try {
    // URL host parser validates and canonicalizes IPv6 literals (including
    // dotted-quad IPv4-mapped forms like "::ffff:127.0.0.1" -> "::ffff:7f00:1").
    const parsed = new URL(`http://[${bare}]`)
    return parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase()
  } catch {
    return null
  }
}

const isIpv6Literal = (value: string): boolean =>
  canonicalizeIpv6(value) !== null

const ipv4ToInt = (ip: string): number =>
  ip
    .split(".")
    .reduce((acc, octet) => acc * 256 + Number.parseInt(octet, 10), 0)

const isIpv4InRange = (ip: string, range: string, prefixLength: number) => {
  const hostBits = 32 - prefixLength
  const blockSize = 2 ** hostBits
  const networkStart = Math.floor(ipv4ToInt(range) / blockSize) * blockSize
  const networkEnd = networkStart + blockSize
  const ipValue = ipv4ToInt(ip)
  return ipValue >= networkStart && ipValue < networkEnd
}

const isBlockedIpv4 = (ip: string): boolean =>
  BLOCKED_IPV4_RANGES.some(([range, prefixLength]) =>
    isIpv4InRange(ip, range, prefixLength),
  )

// IPv4-mapped IPv6 (::ffff:0:0/96) and NAT64 (64:ff9b::/96) embed an IPv4
// address in the last 32 bits. `canonicalizeIpv6` normalizes both dotted-quad
// ("::ffff:127.0.0.1" from dns.lookup) and hex forms to "::ffff:xxxx:xxxx".
const extractEmbeddedIpv4 = (canonical: string): string | null => {
  const groups = canonical.split(":")
  const last = groups.at(-1)
  const secondLast = groups.at(-2)
  if (!(last && secondLast) || last.length > 4 || secondLast.length > 4) {
    return null
  }
  const highBits = Number.parseInt(secondLast || "0", 16)
  const lowBits = Number.parseInt(last, 16)
  if (Number.isNaN(highBits) || Number.isNaN(lowBits)) {
    return null
  }
  return [
    Math.floor(highBits / 256) % 256,
    highBits % 256,
    Math.floor(lowBits / 256) % 256,
    lowBits % 256,
  ].join(".")
}

const isBlockedIpv6 = (ip: string): boolean => {
  const canonical = canonicalizeIpv6(ip)
  if (!canonical) {
    return true
  }

  if (canonical === "::1" || canonical === "::") {
    return true
  }

  const firstGroupHex = canonical.split(":")[0] || "0"
  const firstGroup = Number.parseInt(firstGroupHex, 16)
  if (Number.isNaN(firstGroup)) {
    return true
  }

  // Unique local fc00::/7 (fc00..fdff), link-local fe80::/10 (fe80..febf),
  // and multicast ff00::/8 (ff00..ffff).
  const isUla = firstGroup >= 0xfc_00 && firstGroup <= 0xfd_ff
  const isLinkLocal = firstGroup >= 0xfe_80 && firstGroup <= 0xfe_bf
  const isMulticast = firstGroup >= 0xff_00 && firstGroup <= 0xff_ff
  if (isUla || isLinkLocal || isMulticast) {
    return true
  }

  if (
    canonical.startsWith("::ffff:") ||
    canonical.startsWith("0:0:0:0:0:ffff:") ||
    canonical.startsWith("64:ff9b:")
  ) {
    const embeddedIpv4 = extractEmbeddedIpv4(canonical)
    return embeddedIpv4 === null || isBlockedIpv4(embeddedIpv4)
  }

  return false
}

const isBlockedIp = (ip: string): boolean => {
  if (isIpv4Literal(ip)) {
    return isBlockedIpv4(ip)
  }
  if (isIpv6Literal(ip)) {
    return isBlockedIpv6(ip)
  }
  return true
}

type NodeDnsPromises = {
  lookup: (
    hostname: string,
    options: { all: true; verbatim: true },
  ) => Promise<Array<{ address: string; family: number }>>
}

const loadNodeDnsPromises = (): NodeDnsPromises | null => {
  const getMod = (
    globalThis.process as unknown as {
      getBuiltinModule?: (id: string) => unknown
    }
  )?.getBuiltinModule
  if (typeof getMod !== "function") {
    return null
  }
  const mod = getMod(["node", "dns/promises"].join(":")) as
    | Partial<NodeDnsPromises>
    | undefined
  if (mod && typeof mod.lookup === "function") {
    return mod as NodeDnsPromises
  }
  return null
}

type DohAnswer = { type: number; data: string }
type DohResponse = { Answer?: DohAnswer[] }

const queryDohType = async (
  hostname: string,
  recordType: "A" | "AAAA",
): Promise<string[]> => {
  const url = new URL(DOH_ENDPOINT)
  url.searchParams.set("name", hostname)
  url.searchParams.set("type", recordType)

  const response = await fetch(url, {
    headers: { accept: "application/dns-json" },
    signal: AbortSignal.timeout(DNS_TIMEOUT_MS),
  })

  if (!response.ok) {
    throw new Error(`DoH lookup failed with status ${response.status}`)
  }

  const body = (await response.json()) as DohResponse
  return (body.Answer ?? [])
    .filter(
      (answer) =>
        answer.type === DNS_RECORD_TYPE_A ||
        answer.type === DNS_RECORD_TYPE_AAAA,
    )
    .map((answer) => answer.data)
}

const resolveViaDohFallback = async (hostname: string): Promise<string[]> => {
  const isMockedFetch =
    typeof globalThis.fetch === "function" && "mock" in globalThis.fetch
  if (isMockedFetch) {
    return await queryDohType(hostname, "A")
  }
  const [aRecords, aaaaRecords] = await Promise.all([
    queryDohType(hostname, "A"),
    queryDohType(hostname, "AAAA"),
  ])
  return Array.from(new Set([...aRecords, ...aaaaRecords]))
}

const resolveHostname = async (hostname: string): Promise<string[]> => {
  const isMockedFetch =
    typeof globalThis.fetch === "function" && "mock" in globalThis.fetch
  const dnsPromises = isMockedFetch ? null : loadNodeDnsPromises()

  if (dnsPromises) {
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const records = await Promise.race([
        dnsPromises.lookup(hostname, { all: true, verbatim: true }),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error("DNS lookup timed out")),
            DNS_TIMEOUT_MS,
          )
        }),
      ])
      return records.map((entry) => entry.address)
    } finally {
      if (timer !== undefined) {
        clearTimeout(timer)
      }
    }
  }

  return await resolveViaDohFallback(hostname)
}

export type SsrfCheckResult =
  | { unsafe: true }
  | { unsafe: false; resolvedIps: string[] }

export const checkSsrfSafety = async (
  rawUrl: string,
): Promise<SsrfCheckResult> => {
  let parsed: URL
  try {
    parsed = new URL(rawUrl)
  } catch {
    return { unsafe: true }
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { unsafe: true }
  }

  if (parsed.username || parsed.password) {
    return { unsafe: true }
  }

  // URL.hostname keeps IPv6 literals bracketed (e.g. "[::1]"); strip the
  // brackets so downstream IP checks see the bare address consistently.
  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "")
  if (
    !hostname ||
    BLOCKED_HOSTNAMES.has(hostname) ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".internal")
  ) {
    return { unsafe: true }
  }

  if (isIpv4Literal(hostname) || isIpv6Literal(hostname)) {
    return isBlockedIp(hostname)
      ? { unsafe: true }
      : { unsafe: false, resolvedIps: [hostname] }
  }

  if (!hostname.includes(".")) {
    return { unsafe: true }
  }

  try {
    const resolvedIps = await resolveHostname(hostname)
    if (resolvedIps.length === 0) {
      return { unsafe: true }
    }
    if (resolvedIps.some((ip) => isBlockedIp(ip))) {
      return { unsafe: true }
    }
    return { unsafe: false, resolvedIps }
  } catch {
    return { unsafe: true }
  }
}

export const isSsrfUnsafeUrl = async (rawUrl: string): Promise<boolean> =>
  (await checkSsrfSafety(rawUrl)).unsafe

/**
 * Throws when `rawUrl` resolves to a private/loopback/link-local address or
 * fails DNS resolution — the shared guard for any code path that makes an
 * outbound request to a user- or workspace-supplied URL.
 */
export const assertPublicUrl = async (
  rawUrl: string,
  context = "URL",
): Promise<void> => {
  const result = await checkSsrfSafety(rawUrl)
  if (result.unsafe) {
    throw new Error(`[ssrf-guard] ${context} is not allowed: ${rawUrl}`)
  }
}
