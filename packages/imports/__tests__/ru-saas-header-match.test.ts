import { describe, expect, it } from "vitest"
import { matchContactImportHeaders } from "../src/modules/contacts/header-match"

describe("SaaS CSV Contact Import Header Auto-Mapper (RU / Salebot / BotHelp / MAX)", () => {
  it("auto-maps Russian Salebot / BotHelp headers with Cyrillic labels", () => {
    const headers = [
      "Телеграм ID",
      "Имя",
      "Фамилия",
      "Номер телефона",
      "Электронная почта",
      "utm_source",
    ]
    expect(matchContactImportHeaders(headers)).toEqual({
      contactId: "Телеграм ID",
      firstName: "Имя",
      lastName: "Фамилия",
      phoneNumber: "Номер телефона",
      email: "Электронная почта",
    })
  })

  it("auto-maps Salebot platform_id / MAX user_id exports", () => {
    const headers = ["max_user_id", "full_name", "phone", "mail"]
    expect(matchContactImportHeaders(headers)).toEqual({
      contactId: "max_user_id",
      firstName: "full_name",
      phoneNumber: "phone",
      email: "mail",
    })
  })
})
