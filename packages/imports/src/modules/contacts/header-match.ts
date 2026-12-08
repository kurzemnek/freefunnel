import {
  type ContactImportColumnMap,
  type ContactImportField,
  contactImportFields,
} from "@chatbotx.io/database/partials"

export const normalizeContactHeader = (raw: string): string =>
  raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "")

/**
 * The English header the contact export writes for the `sourceUserId` virtual
 * column. Shared with `apps/worker/.../export-contacts.ts` so the export ↔
 * import round-trip is enforced by one literal (and the test asserting this
 * constant self-maps), not by two files agreeing by convention.
 */
export const SOURCE_USER_ID_EXPORT_HEADER = "WhatsApp User ID"

// Candidate headers per field, covering English, Russian (Salebot / BotHelp / Senler),
// Vietnamese, our downloadable template labels, and common export column names.
const HEADER_CANDIDATES = {
  contactId: [
    "contactid",
    "id",
    "idlienhe",
    "subscriberid",
    "psid",
    "uid",
    "telegramid",
    "telegramchatid",
    "tgid",
    "chatid",
    "platformid",
    "clientid",
    "userid",
    "maxid",
    "maxuserid",
    "телеграмid",
    "idпользователя",
    "idклиента",
  ],
  phoneNumber: [
    "phonenumber",
    "phone",
    "mobile",
    "mobilephone",
    "tel",
    "telephone",
    "sodienthoai",
    "sdt",
    "dienthoai",
    "телефон",
    "номертелефона",
    "мобильный",
  ],
  email: [
    "email",
    "emailaddress",
    "mail",
    "diachiemail",
    "почта",
    "электроннаяпочта",
    "элпочта",
  ],
  firstName: [
    "firstname",
    "givenname",
    "ten",
    "name",
    "fullname",
    "имя",
    "фио",
  ],
  lastName: ["lastname", "surname", "familyname", "ho", "фамилия"],
  sourceUserId: ["whatsappuserid", "wauserid", "bsuid", "idnguoidungwhatsapp"],
} as const satisfies Record<ContactImportField, readonly string[]>

const normalizedCandidates = Object.fromEntries(
  contactImportFields.options.map((field) => [
    field,
    new Set(HEADER_CANDIDATES[field].map(normalizeContactHeader)),
  ]),
) as Record<ContactImportField, Set<string>>

export const matchContactImportHeaders = (
  headers: readonly string[],
): Partial<ContactImportColumnMap> => {
  const matchedColumns = new Set<string>()
  const result: Partial<ContactImportColumnMap> = {}

  for (const field of contactImportFields.options) {
    const match = headers.find(
      (header) =>
        !matchedColumns.has(header) &&
        normalizedCandidates[field].has(normalizeContactHeader(header)),
    )
    if (match) {
      result[field] = match
      matchedColumns.add(match)
    }
  }
  return result
}
