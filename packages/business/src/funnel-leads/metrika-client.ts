export type MetrikaOfflineUploadInput = {
  counterId: string
  oauthToken: string
  goalName: string
  yclid?: string | null
  metrikaClientId?: string | null
  occurredAt?: Date
  fetchFn?: typeof fetch
}

export type MetrikaOfflineUploadResult = {
  uploaded: boolean
  idType: "YCLID" | "CLIENT_ID" | null
  reason?: string
}

const CSV_SPECIAL_RE = /[",\r\n]/

function escapeCsvCell(value: string): string {
  if (CSV_SPECIAL_RE.test(value)) {
    return `"${value.replaceAll('"', '""')}"`
  }
  return value
}

/**
 * Uploads a single offline conversion event to Yandex Metrika Management API:
 * `POST https://api-metrika.yandex.net/management/v1/counter/{counterId}/offline_conversions/upload`
 *
 * Prefers `yclid` (`client_id_type=YCLID`) for Yandex Direct clicks, falling
 * back to `metrikaClientId` (`_ym_uid`, `client_id_type=CLIENT_ID`) for SEO / referral traffic.
 */
export async function uploadMetrikaOfflineConversion(
  input: MetrikaOfflineUploadInput,
): Promise<MetrikaOfflineUploadResult> {
  const counterId = input.counterId.trim()
  const oauthToken = input.oauthToken.trim()
  const goalName = input.goalName.trim()

  if (!(counterId && oauthToken && goalName)) {
    return {
      uploaded: false,
      idType: null,
      reason: "missing_metrika_credentials",
    }
  }

  const yclid = input.yclid?.trim() || ""
  const clientId = input.metrikaClientId?.trim() || ""

  if (!(yclid || clientId)) {
    return {
      uploaded: false,
      idType: null,
      reason: "no_yclid_or_client_id",
    }
  }

  const idType = yclid ? ("YCLID" as const) : ("CLIENT_ID" as const)
  const idColumnHeader = yclid ? "Yclid" : "ClientId"
  const identifierValue = yclid || clientId
  const unixTimestamp = Math.floor(
    (input.occurredAt ?? new Date()).getTime() / 1000,
  )

  const csvBody = [
    `${idColumnHeader},Target,DateTime`,
    `${escapeCsvCell(identifierValue)},${escapeCsvCell(goalName)},${unixTimestamp}`,
  ].join("\n")

  const form = new FormData()
  form.append(
    "file",
    new Blob([csvBody], { type: "text/csv;charset=utf-8" }),
    "conversions.csv",
  )

  const url = `https://api-metrika.yandex.net/management/v1/counter/${encodeURIComponent(counterId)}/offline_conversions/upload?client_id_type=${idType}`
  const fetcher = input.fetchFn ?? fetch

  const response = await fetcher(url, {
    method: "POST",
    headers: {
      Authorization: `OAuth ${oauthToken}`,
    },
    body: form,
    signal: AbortSignal.timeout(15_000),
  })

  if (!response.ok) {
    const errText = await response.text().catch(() => "")
    throw new Error(
      `Yandex Metrika offline conversion upload failed (${response.status}): ${errText.slice(0, 300)}`,
    )
  }

  return {
    uploaded: true,
    idType,
  }
}
