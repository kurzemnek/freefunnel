export type GoogleServiceAccountCredentials = {
  client_email: string
  private_key: string
  token_uri?: string
}

export type AppendLeadSheetRowInput = {
  spreadsheetId: string
  sheetTab: string
  serviceAccountJson: string
  values: string[]
  fetchFn?: typeof fetch
}

const GOOGLE_OAUTH_TOKEN_URI = "https://oauth2.googleapis.com/token"
const PEM_STRIP_RE =
  /-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s+/g
const BASE64_PAD_RE = /=+$/
const CONTROL_AND_WHITESPACE_RE = /[\r\n\t]+/g
const SENSITIVE_TOKEN_RE =
  /\b(?:ya29\.[A-Za-z0-9._-]+|Bearer\s+[A-Za-z0-9._-]+|eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)\b/gi

function sanitizeUpstreamError(rawText: string): string {
  if (!rawText) {
    return "upstream error"
  }

  let summary = rawText
  try {
    const parsed = JSON.parse(rawText) as {
      error_description?: unknown
      error?: unknown
    }
    if (typeof parsed.error_description === "string") {
      summary = parsed.error_description
    } else if (typeof parsed.error === "string") {
      summary = parsed.error
    } else if (
      parsed.error &&
      typeof parsed.error === "object" &&
      typeof (parsed.error as { message?: unknown }).message === "string"
    ) {
      summary = (parsed.error as { message: string }).message
    }
  } catch {
    if (rawText.trimStart().startsWith("<")) {
      return "non-JSON upstream error response"
    }
  }

  const cleaned = summary
    .replace(SENSITIVE_TOKEN_RE, "[REDACTED]")
    .replace(CONTROL_AND_WHITESPACE_RE, " ")
    .trim()

  return cleaned.slice(0, 120) || "upstream error"
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = ""
  for (const b of bytes) {
    binary += String.fromCharCode(b)
  }
  return btoa(binary)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(BASE64_PAD_RE, "")
}

function textToBase64Url(text: string): string {
  return bytesToBase64Url(new TextEncoder().encode(text))
}

function pemToPkcs8Bytes(pem: string): Uint8Array<ArrayBuffer> {
  const b64 = pem.replace(PEM_STRIP_RE, "")
  const binary = atob(b64)
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i)
  }
  return out
}

async function mintGoogleAccessToken(
  creds: GoogleServiceAccountCredentials,
  fetcher: typeof fetch,
): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000)
  // Always pin Google's official OAuth token endpoint; never trust user-supplied `creds.token_uri` (SSRF defense).
  const tokenUri = GOOGLE_OAUTH_TOKEN_URI
  const header = textToBase64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }))
  const payload = textToBase64Url(
    JSON.stringify({
      iss: creds.client_email,
      scope: "https://www.googleapis.com/auth/spreadsheets",
      aud: tokenUri,
      iat: nowSec,
      exp: nowSec + 3600,
    }),
  )
  const unsignedJwt = `${header}.${payload}`
  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToPkcs8Bytes(creds.private_key),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  )
  const sigBuf = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key,
    Uint8Array.from(new TextEncoder().encode(unsignedJwt)),
  )
  const signature = bytesToBase64Url(new Uint8Array(sigBuf))
  const assertion = `${unsignedJwt}.${signature}`

  const res = await fetcher(tokenUri, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
    signal: AbortSignal.timeout(15_000),
  })

  if (!res.ok) {
    const errText = await res.text().catch(() => "")
    throw new Error(
      `Google OAuth token exchange failed (${res.status}): ${sanitizeUpstreamError(errText)}`,
    )
  }

  const json = (await res.json()) as { access_token?: string }
  if (!json.access_token) {
    throw new Error("Google OAuth response missing access_token")
  }
  return json.access_token
}

/**
 * Appends a row to Google Sheets using `valueInputOption=RAW` so phone numbers
 * starting with `+7...` are stored as literal strings and never evaluated as formulas.
 */
export async function appendLeadRowToGoogleSheets(
  input: AppendLeadSheetRowInput,
): Promise<void> {
  const fetcher = input.fetchFn ?? fetch
  const creds = JSON.parse(
    input.serviceAccountJson,
  ) as GoogleServiceAccountCredentials
  if (!(creds.client_email && creds.private_key)) {
    throw new Error(
      "Google Service Account JSON must include client_email and private_key",
    )
  }

  const accessToken = await mintGoogleAccessToken(creds, fetcher)
  const range = encodeURIComponent(`${input.sheetTab || "Лиды"}!A:N`)
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(input.spreadsheetId)}/values/${range}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`

  const res = await fetcher(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      majorDimension: "ROWS",
      values: [input.values],
    }),
    signal: AbortSignal.timeout(15_000),
  })

  if (!res.ok) {
    const errText = await res.text().catch(() => "")
    throw new Error(
      `Google Sheets append failed (${res.status}): ${sanitizeUpstreamError(errText)}`,
    )
  }
}
