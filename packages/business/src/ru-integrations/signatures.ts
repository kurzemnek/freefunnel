import type { RobokassaAlgorithm, RuPaymentProvider } from "./schema"

type NodeCryptoModule = {
  createHash: (algorithm: string) => {
    update: (data: string | Uint8Array) => {
      digest: (encoding: "hex") => string
    }
  }
  createHmac: (
    algorithm: string,
    key: string | Uint8Array,
  ) => {
    update: (data: string | Uint8Array) => {
      digest: (encoding: "hex") => string
    }
  }
  timingSafeEqual: (a: Uint8Array, b: Uint8Array) => boolean
  randomBytes: (size: number) => { toString: (encoding: "hex") => string }
}

const HEX_RE = /^[0-9a-f]+$/i
const SAFE_INV_ID_RE = /^[A-Za-z0-9_-]{1,80}$/
const SHP_KEY_RE = /^shp_/i
const BASIC_PREFIX_RE = /^basic\s+/i
const BEARER_PREFIX_RE = /^bearer\s+/i
const BRACKET_SEGMENT_RE = /\[([^\]]*)\]/g
const ARRAY_INDEX_RE = /^\d+$/
const FORBIDDEN_PROTO_KEYS = new Set(["__proto__", "constructor", "prototype"])

const loadNodeCrypto = (): NodeCryptoModule => {
  const getMod = (
    globalThis.process as unknown as {
      getBuiltinModule?: (id: string) => unknown
    }
  )?.getBuiltinModule
  if (typeof getMod === "function") {
    const mod = getMod(["node", "crypto"].join(":")) as
      | Partial<NodeCryptoModule>
      | undefined
    if (
      mod &&
      typeof mod.createHash === "function" &&
      typeof mod.createHmac === "function" &&
      typeof mod.timingSafeEqual === "function" &&
      typeof mod.randomBytes === "function"
    ) {
      return mod as NodeCryptoModule
    }
  }
  throw new Error("Node crypto builtin module is unavailable in this runtime")
}

export function generateWebhookToken(): string {
  const cryptoMod = loadNodeCrypto()
  return cryptoMod.randomBytes(20).toString("hex")
}

export function safeCompareStrings(expected: string, actual: string): boolean {
  if (!(expected && actual)) {
    return false
  }
  const cryptoMod = loadNodeCrypto()
  const encoder = new TextEncoder()
  const expectedBytes = encoder.encode(expected)
  const actualBytes = encoder.encode(actual)
  if (expectedBytes.byteLength !== actualBytes.byteLength) {
    cryptoMod.timingSafeEqual(expectedBytes, expectedBytes)
    return false
  }
  return cryptoMod.timingSafeEqual(expectedBytes, actualBytes)
}

export function safeCompareHexCaseInsensitive(
  expectedHex: string,
  actualHex: string,
): boolean {
  const cleanExpected = expectedHex.trim().toLowerCase()
  const cleanActual = actualHex.trim().toLowerCase()
  if (
    !(
      cleanExpected &&
      cleanActual &&
      HEX_RE.test(cleanExpected) &&
      HEX_RE.test(cleanActual)
    )
  ) {
    return false
  }
  return safeCompareStrings(cleanExpected, cleanActual)
}

function hashHex(algorithm: "md5" | "sha256", input: string): string {
  return loadNodeCrypto().createHash(algorithm).update(input).digest("hex")
}

function hmacSha256Hex(secret: string, input: string): string {
  return loadNodeCrypto()
    .createHmac("sha256", secret)
    .update(input)
    .digest("hex")
}

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === "object" && !Array.isArray(val)
}

function deepSortProdamusNode(
  value: unknown,
  stringifyPrimitives: boolean,
): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => deepSortProdamusNode(item, stringifyPrimitives))
  }
  if (isPlainRecord(value)) {
    const sorted: Record<string, unknown> = {}
    for (const key of Object.keys(value).sort()) {
      if (FORBIDDEN_PROTO_KEYS.has(key)) {
        continue
      }
      sorted[key] = deepSortProdamusNode(value[key], stringifyPrimitives)
    }
    return sorted
  }
  if (!stringifyPrimitives) {
    return value
  }
  if (value === null || value === undefined) {
    return ""
  }
  return String(value)
}

/**
 * Computes the official Prodamus recursive key-sorted JSON HMAC-SHA256 signature.
 */
export function createProdamusSignature(
  payload: Record<string, unknown>,
  secretKey: string,
): string {
  const normalized = deepSortProdamusNode(payload, true)
  const json = JSON.stringify(normalized).replace(/\//g, "\\/")
  return hmacSha256Hex(secretKey, json)
}

export function verifyProdamusSignature(input: {
  payload: Record<string, unknown>
  signHeader: string | null | undefined
  secretKey: string
}): boolean {
  const { payload, signHeader, secretKey } = input
  if (!(signHeader?.trim() && secretKey.trim())) {
    return false
  }

  const canonicalExpected = createProdamusSignature(payload, secretKey)
  if (safeCompareHexCaseInsensitive(canonicalExpected, signHeader)) {
    return true
  }

  // Fallback for JSON senders that sorted keys recursively without PHP slash-escaping or string coercion
  const rawSortedJson = JSON.stringify(deepSortProdamusNode(payload, false))
  const rawExpected = hmacSha256Hex(secretKey, rawSortedJson)
  return safeCompareHexCaseInsensitive(rawExpected, signHeader)
}

function collectSortedRobokassaShpSuffix(
  params: Record<string, unknown>,
): string {
  const shpKeys = Object.keys(params)
    .filter((key) => SHP_KEY_RE.test(key) && params[key] !== undefined)
    .sort()
  if (shpKeys.length === 0) {
    return ""
  }
  return `:${shpKeys.map((key) => `${key}=${String(params[key] ?? "")}`).join(":")}`
}

function getCaseInsensitiveString(
  record: Record<string, unknown>,
  targetKey: string,
): string | undefined {
  if (record[targetKey] !== undefined && record[targetKey] !== null) {
    return String(record[targetKey])
  }
  const lower = targetKey.toLowerCase()
  for (const [k, v] of Object.entries(record)) {
    if (k.toLowerCase() === lower && v !== undefined && v !== null) {
      return String(v)
    }
  }
  return
}

export function createRobokassaSignature(input: {
  outSum: string
  invId: string
  password2: string
  shpParams?: Record<string, string>
  algorithm?: "md5" | "sha256"
}): string {
  const algo = input.algorithm ?? "md5"
  const shpSuffix = collectSortedRobokassaShpSuffix(input.shpParams ?? {})
  const base = `${input.outSum}:${input.invId}:${input.password2}${shpSuffix}`
  return hashHex(algo, base)
}

export function formatRobokassaAck(invId: string): string {
  const trimmed = invId.trim()
  if (!SAFE_INV_ID_RE.test(trimmed)) {
    throw new Error("Invalid Robokassa InvId format")
  }
  return `OK${trimmed}`
}

export function verifyRobokassaSignature(input: {
  params: Record<string, unknown>
  password2: string
  algorithm?: RobokassaAlgorithm
}): boolean {
  const { params, password2 } = input
  if (!password2.trim()) {
    return false
  }
  const outSum = getCaseInsensitiveString(params, "OutSum")
  const invId = getCaseInsensitiveString(params, "InvId")
  const signatureValue = getCaseInsensitiveString(params, "SignatureValue")
  if (!(outSum && invId && signatureValue)) {
    return false
  }

  const trimmedSig = signatureValue.trim()
  const mode = input.algorithm ?? "auto"
  let resolvedAlgo: "md5" | "sha256"
  if (mode === "md5") {
    resolvedAlgo = "md5"
  } else if (mode === "sha256") {
    resolvedAlgo = "sha256"
  } else if (trimmedSig.length === 64) {
    resolvedAlgo = "sha256"
  } else if (trimmedSig.length === 32) {
    resolvedAlgo = "md5"
  } else {
    return false
  }

  const shpSuffix = collectSortedRobokassaShpSuffix(params)
  const base = `${outSum}:${invId}:${password2}${shpSuffix}`
  const expected = hashHex(resolvedAlgo, base)
  return safeCompareHexCaseInsensitive(expected, trimmedSig)
}

const TBANK_EXCLUDED_ROOT_KEYS = new Set(["Token", "Receipt", "DATA", "Data"])

/**
 * Computes the official T-Bank (Tinkoff) notification Token:
 * concatenate root scalar fields (excluding Token, Receipt, DATA) + Password,
 * sorted alphabetically by key, hashed with SHA-256 hex.
 */
export function createTbankToken(
  payload: Record<string, unknown>,
  password: string,
): string {
  const entries: Record<string, string> = {
    Password: password,
  }
  for (const [key, value] of Object.entries(payload)) {
    if (TBANK_EXCLUDED_ROOT_KEYS.has(key)) {
      continue
    }
    if (
      typeof value === "string" ||
      typeof value === "number" ||
      typeof value === "boolean"
    ) {
      entries[key] = String(value)
    }
  }

  const concatenated = Object.keys(entries)
    .sort()
    .map((key) => entries[key])
    .join("")
  return hashHex("sha256", concatenated)
}

export function verifyTbankSignature(input: {
  payload: Record<string, unknown>
  password: string
}): boolean {
  const { payload, password } = input
  const token =
    typeof payload.Token === "string" ? payload.Token.trim() : undefined
  if (!(token && password.trim())) {
    return false
  }
  const expected = createTbankToken(payload, password)
  return safeCompareHexCaseInsensitive(expected, token)
}

export function verifyGetCourseSignature(input: {
  querySecret?: string | null
  headerSecret?: string | null
  bodySecret?: string | null
  secretKey: string
}): boolean {
  const expected = input.secretKey.trim()
  if (!expected) {
    return false
  }
  const candidate =
    input.headerSecret?.trim() ||
    input.querySecret?.trim() ||
    input.bodySecret?.trim() ||
    ""
  if (!candidate) {
    return false
  }
  return safeCompareStrings(expected, candidate)
}

function extractBasicAuthPassword(authHeader: string): string | null {
  if (!BASIC_PREFIX_RE.test(authHeader)) {
    return null
  }
  const encoded = authHeader.replace(BASIC_PREFIX_RE, "").trim()
  if (!encoded) {
    return null
  }
  try {
    const decoded = atob(encoded)
    const colonIdx = decoded.indexOf(":")
    return colonIdx >= 0 ? decoded.slice(colonIdx + 1) : decoded
  } catch {
    return null
  }
}

export function verifyYookassaSignature(input: {
  querySecret?: string | null
  headers: Record<string, string | undefined>
  rawBody?: string
  secretKey: string
}): boolean {
  const expected = input.secretKey.trim()
  if (!expected) {
    return false
  }

  const headerSecret =
    input.headers["x-yookassa-secret"]?.trim() ||
    input.headers["x-webhook-secret"]?.trim()
  if (headerSecret && safeCompareStrings(expected, headerSecret)) {
    return true
  }

  if (
    input.querySecret?.trim() &&
    safeCompareStrings(expected, input.querySecret.trim())
  ) {
    return true
  }

  const authHeader = input.headers.authorization?.trim()
  if (authHeader) {
    if (BEARER_PREFIX_RE.test(authHeader)) {
      const bearer = authHeader.replace(BEARER_PREFIX_RE, "").trim()
      if (safeCompareStrings(expected, bearer)) {
        return true
      }
    }
    const basicPassword = extractBasicAuthPassword(authHeader)
    if (basicPassword && safeCompareStrings(expected, basicPassword)) {
      return true
    }
  }

  const bodyHmacSig = input.headers["x-yookassa-signature"]?.trim()
  if (bodyHmacSig && input.rawBody !== undefined) {
    const expectedHmac = hmacSha256Hex(expected, input.rawBody)
    if (safeCompareHexCaseInsensitive(expectedHmac, bodyHmacSig)) {
      return true
    }
  }

  return false
}

/**
 * Parses URLSearchParams into a nested object supporting PHP-style bracket notation
 * (e.g. `products[0][name]=Course`), bounded in depth and guarded against prototype pollution.
 */
export function parseFormUrlEncodedBracketParams(
  searchParams: URLSearchParams,
): Record<string, unknown> {
  const root: Record<string, unknown> = {}

  searchParams.forEach((value, rawKey) => {
    if (!rawKey.includes("[")) {
      if (!FORBIDDEN_PROTO_KEYS.has(rawKey)) {
        root[rawKey] = value
      }
      return
    }

    const bracketIdx = rawKey.indexOf("[")
    const firstKey = rawKey.slice(0, bracketIdx)
    if (!firstKey || FORBIDDEN_PROTO_KEYS.has(firstKey)) {
      return
    }

    const segments: string[] = [firstKey]
    const rest = rawKey.slice(bracketIdx)
    BRACKET_SEGMENT_RE.lastIndex = 0
    let match = BRACKET_SEGMENT_RE.exec(rest)
    while (match !== null) {
      const seg = match[1] ?? ""
      if (FORBIDDEN_PROTO_KEYS.has(seg)) {
        return
      }
      segments.push(seg)
      if (segments.length > 6) {
        return
      }
      match = BRACKET_SEGMENT_RE.exec(rest)
    }

    let cursor: Record<string, unknown> | unknown[] = root
    for (let i = 0; i < segments.length - 1; i++) {
      const key = segments[i] as string
      const nextKey = segments[i + 1] as string
      const nextShouldBeArray = nextKey === "" || ARRAY_INDEX_RE.test(nextKey)

      if (Array.isArray(cursor)) {
        const idx = key === "" ? cursor.length : Number.parseInt(key, 10)
        if (Number.isNaN(idx) || idx < 0 || idx > 200) {
          return
        }
        if (cursor[idx] === undefined || typeof cursor[idx] !== "object") {
          cursor[idx] = nextShouldBeArray ? [] : {}
        }
        cursor = cursor[idx] as Record<string, unknown> | unknown[]
      } else {
        if (cursor[key] === undefined || typeof cursor[key] !== "object") {
          cursor[key] = nextShouldBeArray ? [] : {}
        }
        cursor = cursor[key] as Record<string, unknown> | unknown[]
      }
    }

    const leafKey = segments.at(-1) ?? ""
    if (Array.isArray(cursor)) {
      if (leafKey === "") {
        cursor.push(value)
      } else {
        const idx = Number.parseInt(leafKey, 10)
        if (!Number.isNaN(idx) && idx >= 0 && idx <= 200) {
          cursor[idx] = value
        }
      }
    } else if (!FORBIDDEN_PROTO_KEYS.has(leafKey)) {
      cursor[leafKey] = value
    }
  })

  return root
}

export type ParsedInboundPayment = {
  actionable: boolean
  externalId: string
  amount: string | null
  numericAmount: number | null
  currency: string
  contactId: string | null
  telegramId: string | null
  phone: string | null
  email: string | null
  ackContentType: "text/plain; charset=utf-8" | "application/json"
  ackBody: string
}

function cleanOptionalString(val: unknown): string | null {
  if (val === undefined || val === null) {
    return null
  }
  const str = String(val).trim()
  return str.length > 0 ? str : null
}

function parseNumericAmount(raw: string | null): number | null {
  if (!raw) {
    return null
  }
  const normalized = Number(raw.replace(",", "."))
  return Number.isFinite(normalized) ? normalized : null
}

export function verifyAndParseInboundPayment(input: {
  provider: RuPaymentProvider
  secretKey: string
  robokassaAlgorithm?: RobokassaAlgorithm
  query: Record<string, string | undefined>
  headers: Record<string, string | undefined>
  payload: Record<string, unknown>
  rawBody: string
}):
  | { validSignature: false }
  | ({ validSignature: true } & ParsedInboundPayment) {
  const { provider, secretKey, query, headers, payload, rawBody } = input

  if (provider === "yookassa") {
    const valid = verifyYookassaSignature({
      querySecret: query.secret ?? query.token,
      headers,
      rawBody,
      secretKey,
    })
    if (!valid) {
      return { validSignature: false }
    }

    const eventType = cleanOptionalString(payload.event)
    const obj = isPlainRecord(payload.object) ? payload.object : payload
    const status = cleanOptionalString(obj.status)
    const actionable =
      eventType === "payment.succeeded" ||
      (!eventType && status === "succeeded")

    const amountObj = isPlainRecord(obj.amount) ? obj.amount : {}
    const metadata = isPlainRecord(obj.metadata) ? obj.metadata : {}
    const receipt = isPlainRecord(obj.receipt) ? obj.receipt : {}
    const customer = isPlainRecord(receipt.customer) ? receipt.customer : {}

    const amount = cleanOptionalString(amountObj.value)
    const currency = (
      cleanOptionalString(amountObj.currency) ?? "RUB"
    ).toUpperCase()
    const externalId = cleanOptionalString(obj.id) ?? ""

    return {
      validSignature: true,
      actionable: actionable && Boolean(externalId),
      externalId,
      amount,
      numericAmount: parseNumericAmount(amount),
      currency,
      contactId:
        cleanOptionalString(metadata.contact_id) ??
        cleanOptionalString(metadata.contactId),
      telegramId:
        cleanOptionalString(metadata.telegram_id) ??
        cleanOptionalString(metadata.telegramId),
      phone:
        cleanOptionalString(metadata.phone) ??
        cleanOptionalString(customer.phone),
      email:
        cleanOptionalString(metadata.email) ??
        cleanOptionalString(customer.email),
      ackContentType: "application/json",
      ackBody: JSON.stringify({ ok: true }),
    }
  }

  if (provider === "prodamus") {
    const signHeader = headers.sign
    const valid = verifyProdamusSignature({
      payload,
      signHeader,
      secretKey,
    })
    if (!valid) {
      return { validSignature: false }
    }

    const paymentStatus = cleanOptionalString(
      payload.payment_status,
    )?.toLowerCase()
    const actionable = paymentStatus === "success"
    const externalId =
      cleanOptionalString(payload.order_id) ??
      cleanOptionalString(payload.order_num) ??
      ""
    const amount = cleanOptionalString(payload.sum)
    const currency = (
      cleanOptionalString(payload.currency) ?? "RUB"
    ).toUpperCase()

    return {
      validSignature: true,
      actionable: actionable && Boolean(externalId),
      externalId,
      amount,
      numericAmount: parseNumericAmount(amount),
      currency,
      contactId:
        cleanOptionalString(payload._param_contact_id) ??
        cleanOptionalString(payload.param_contact_id),
      telegramId:
        cleanOptionalString(payload._param_telegram_id) ??
        cleanOptionalString(payload.param_telegram_id),
      phone: cleanOptionalString(payload.customer_phone),
      email: cleanOptionalString(payload.customer_email),
      ackContentType: "application/json",
      ackBody: JSON.stringify({ ok: true }),
    }
  }

  if (provider === "robokassa") {
    const mergedParams: Record<string, unknown> = { ...query, ...payload }
    const valid = verifyRobokassaSignature({
      params: mergedParams,
      password2: secretKey,
      algorithm: input.robokassaAlgorithm,
    })
    if (!valid) {
      return { validSignature: false }
    }

    const invId = getCaseInsensitiveString(mergedParams, "InvId")?.trim() ?? ""
    if (!SAFE_INV_ID_RE.test(invId)) {
      return { validSignature: false }
    }
    const outSum =
      getCaseInsensitiveString(mergedParams, "OutSum")?.trim() ?? null
    const ackBody = formatRobokassaAck(invId)

    return {
      validSignature: true,
      actionable: true,
      externalId: invId,
      amount: outSum,
      numericAmount: parseNumericAmount(outSum),
      currency: "RUB",
      contactId:
        cleanOptionalString(
          getCaseInsensitiveString(mergedParams, "Shp_contact_id"),
        ) ?? null,
      telegramId:
        cleanOptionalString(
          getCaseInsensitiveString(mergedParams, "Shp_telegram_id"),
        ) ?? null,
      phone:
        cleanOptionalString(
          getCaseInsensitiveString(mergedParams, "Shp_phone"),
        ) ?? null,
      email:
        cleanOptionalString(getCaseInsensitiveString(mergedParams, "EMail")) ??
        cleanOptionalString(
          getCaseInsensitiveString(mergedParams, "Shp_email"),
        ),
      ackContentType: "text/plain; charset=utf-8",
      ackBody,
    }
  }

  if (provider === "getcourse") {
    const merged: Record<string, unknown> = { ...query, ...payload }
    const valid = verifyGetCourseSignature({
      querySecret: query.secret,
      headerSecret: headers["x-gc-secret"],
      bodySecret: cleanOptionalString(payload.secret),
      secretKey,
    })
    if (!valid) {
      return { validSignature: false }
    }

    const dealStatus = cleanOptionalString(
      merged.status ?? merged.deal_status,
    )?.toLowerCase()
    const isExplicitlyCancelled =
      dealStatus === "cancelled" ||
      dealStatus === "canceled" ||
      dealStatus === "false"
    const externalId =
      cleanOptionalString(merged.deal_number) ??
      cleanOptionalString(merged.order_id) ??
      cleanOptionalString(merged.deal_id) ??
      cleanOptionalString(merged.id) ??
      ""
    const amount =
      cleanOptionalString(merged.deal_cost) ??
      cleanOptionalString(merged.amount) ??
      cleanOptionalString(merged.sum)
    const currency = (
      cleanOptionalString(merged.currency) ?? "RUB"
    ).toUpperCase()

    return {
      validSignature: true,
      actionable: !isExplicitlyCancelled && Boolean(externalId),
      externalId,
      amount,
      numericAmount: parseNumericAmount(amount),
      currency,
      contactId: cleanOptionalString(merged.contact_id),
      telegramId:
        cleanOptionalString(merged.telegram_id) ??
        cleanOptionalString(merged.tg_id),
      phone:
        cleanOptionalString(merged.phone) ??
        cleanOptionalString(merged.user_phone),
      email:
        cleanOptionalString(merged.email) ??
        cleanOptionalString(merged.user_email),
      ackContentType: "application/json",
      ackBody: JSON.stringify({ ok: true }),
    }
  }

  // provider === "tbank"
  const valid = verifyTbankSignature({
    payload,
    password: secretKey,
  })
  if (!valid) {
    return { validSignature: false }
  }

  const status = cleanOptionalString(payload.Status)?.toUpperCase()
  const successFlag = payload.Success !== false && payload.Success !== "false"
  const actionable =
    successFlag && (status === "CONFIRMED" || status === "AUTHORIZED")

  const externalId =
    cleanOptionalString(payload.OrderId) ??
    cleanOptionalString(payload.PaymentId) ??
    ""

  const rawKopeks = Number(payload.Amount)
  let amount: string | null = null
  let numericAmount: number | null = null
  if (Number.isFinite(rawKopeks) && rawKopeks >= 0) {
    numericAmount = rawKopeks / 100
    amount = Number.isInteger(numericAmount)
      ? String(numericAmount)
      : numericAmount.toFixed(2)
  }

  let dataObj: Record<string, unknown> = {}
  if (isPlainRecord(payload.DATA)) {
    dataObj = payload.DATA
  } else if (isPlainRecord(payload.Data)) {
    dataObj = payload.Data
  }
  const receiptObj = isPlainRecord(payload.Receipt) ? payload.Receipt : {}

  return {
    validSignature: true,
    actionable: actionable && Boolean(externalId),
    externalId,
    amount,
    numericAmount,
    currency: "RUB",
    contactId:
      cleanOptionalString(dataObj.contact_id) ??
      cleanOptionalString(dataObj.contactId),
    telegramId:
      cleanOptionalString(dataObj.telegram_id) ??
      cleanOptionalString(dataObj.telegramId),
    phone:
      cleanOptionalString(dataObj.Phone) ??
      cleanOptionalString(dataObj.phone) ??
      cleanOptionalString(receiptObj.Phone),
    email:
      cleanOptionalString(dataObj.Email) ??
      cleanOptionalString(dataObj.email) ??
      cleanOptionalString(receiptObj.Email),
    ackContentType: "text/plain; charset=utf-8",
    ackBody: "OK",
  }
}

export function buildSyntheticSignedTestWebhook(input: {
  provider: RuPaymentProvider
  secretKey: string
  robokassaAlgorithm?: RobokassaAlgorithm
  externalId: string
}): {
  query: Record<string, string | undefined>
  headers: Record<string, string | undefined>
  payload: Record<string, unknown>
  rawBody: string
} {
  const { provider, secretKey, externalId } = input

  if (provider === "yookassa") {
    const payload = {
      type: "notification",
      event: "payment.succeeded",
      object: {
        id: externalId,
        status: "succeeded",
        paid: true,
        amount: { value: "1990.00", currency: "RUB" },
        metadata: { email: "test@freefunnel.ru" },
      },
    }
    const rawBody = JSON.stringify(payload)
    return {
      query: { secret: secretKey },
      headers: { "x-yookassa-secret": secretKey },
      payload,
      rawBody,
    }
  }

  if (provider === "prodamus") {
    const payload: Record<string, unknown> = {
      order_id: externalId,
      payment_status: "success",
      sum: "1990.00",
      currency: "rub",
      customer_email: "test@freefunnel.ru",
    }
    const rawBody = JSON.stringify(payload)
    const sign = createProdamusSignature(payload, secretKey)
    return {
      query: {},
      headers: { sign },
      payload,
      rawBody,
    }
  }

  if (provider === "robokassa") {
    const invId = externalId.replace(/\D+/g, "").slice(-10) || "10001"
    const outSum = "1990.00"
    const algo =
      input.robokassaAlgorithm === "sha256" ? "sha256" : ("md5" as const)
    const sig = createRobokassaSignature({
      outSum,
      invId,
      password2: secretKey,
      algorithm: algo,
    })
    const payload: Record<string, unknown> = {
      OutSum: outSum,
      InvId: invId,
      EMail: "test@freefunnel.ru",
      SignatureValue: sig,
    }
    const rawBody = new URLSearchParams(
      Object.entries(payload).map(([k, v]) => [k, String(v)]),
    ).toString()
    return {
      query: {},
      headers: {},
      payload,
      rawBody,
    }
  }

  if (provider === "getcourse") {
    const payload: Record<string, unknown> = {
      deal_number: externalId,
      deal_cost: "1990",
      currency: "RUB",
      email: "test@freefunnel.ru",
    }
    return {
      query: { secret: secretKey },
      headers: { "x-gc-secret": secretKey },
      payload,
      rawBody: JSON.stringify(payload),
    }
  }

  // tbank
  const basePayload: Record<string, unknown> = {
    TerminalKey: "TestTerminalKey",
    OrderId: externalId,
    Success: true,
    Status: "CONFIRMED",
    PaymentId: 900_001,
    ErrorCode: "0",
    Amount: 199_000,
    DATA: { Email: "test@freefunnel.ru" },
  }
  const token = createTbankToken(basePayload, secretKey)
  const payload = { ...basePayload, Token: token }
  return {
    query: {},
    headers: {},
    payload,
    rawBody: JSON.stringify(payload),
  }
}
