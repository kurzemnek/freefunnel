import { describe, expect, test, vi } from "vitest"

const SSRF_GUARD_ERROR_RE = /ssrf-guard/i
const AMOCRM_HOST_ERROR_RE = /amocrm\.ru|kommo\.com/i

import {
  normalizeAmoCrmHostname,
  sendAmoCrmLead,
  sendBitrix24Lead,
} from "../src/ru-integrations/crm-client"
import {
  createProdamusSignature,
  createRobokassaSignature,
  createTbankToken,
  formatRobokassaAck,
  parseFormUrlEncodedBracketParams,
  verifyAndParseInboundPayment,
  verifyGetCourseSignature,
  verifyProdamusSignature,
  verifyRobokassaSignature,
  verifyTbankSignature,
  verifyYookassaSignature,
} from "../src/ru-integrations/signatures"

describe("RU Payments & CRM Hub — cryptographic verifiers & SSRF guards", () => {
  describe("Prodamus recursive sorted JSON HMAC-SHA256", () => {
    const secret = "prodamus_secret_key_9911"

    test("verifies valid recursive key-sorted JSON signature and extracts buyer fields", () => {
      const payload = {
        sum: "4990.00",
        order_id: "ORD-771",
        payment_status: "success",
        customer_phone: "+7 (999) 123-45-67",
        customer_email: "student@example.ru",
        _param_telegram_id: "55443322",
        products: [
          {
            price: "4990.00",
            name: "Практикум по автоворонкам",
            quantity: "1",
          },
        ],
      }

      const sign = createProdamusSignature(payload, secret)
      expect(
        verifyProdamusSignature({
          payload,
          signHeader: sign.toUpperCase(),
          secretKey: secret,
        }),
      ).toBe(true)

      const parsed = verifyAndParseInboundPayment({
        provider: "prodamus",
        secretKey: secret,
        query: {},
        headers: { sign },
        payload,
        rawBody: JSON.stringify(payload),
      })

      expect(parsed.validSignature).toBe(true)
      if (parsed.validSignature) {
        expect(parsed.actionable).toBe(true)
        expect(parsed.externalId).toBe("ORD-771")
        expect(parsed.amount).toBe("4990.00")
        expect(parsed.telegramId).toBe("55443322")
        expect(parsed.phone).toBe("+7 (999) 123-45-67")
      }
    })

    test("rejects tampered Prodamus payload or wrong secret", () => {
      const payload = {
        order_id: "ORD-772",
        payment_status: "success",
        sum: "1000.00",
      }
      const sign = createProdamusSignature(payload, secret)

      expect(
        verifyProdamusSignature({
          payload: { ...payload, sum: "10.00" },
          signHeader: sign,
          secretKey: secret,
        }),
      ).toBe(false)

      expect(
        verifyProdamusSignature({
          payload,
          signHeader: sign,
          secretKey: "wrong_secret",
        }),
      ).toBe(false)
    })

    test("parses bracket-encoded form params safely without prototype pollution", () => {
      const search = new URLSearchParams(
        "order_id=105&products[0][name]=Course&products[0][price]=2500&__proto__[polluted]=yes",
      )
      const parsed = parseFormUrlEncodedBracketParams(search)
      expect(parsed).toEqual({
        order_id: "105",
        products: [{ name: "Course", price: "2500" }],
      })
      expect(({} as Record<string, unknown>).polluted).toBeUndefined()
    })
  })

  describe("Robokassa ResultURL MD5 & SHA256 + OK{InvId}", () => {
    const password2 = "robo_pass2_secret"

    test("verifies MD5 and SHA256 with sorted Shp_* params and formats OK{InvId}", () => {
      const shpParams = {
        Shp_telegram_id: "998877",
        Shp_contact_id: "42",
      }

      const md5Sig = createRobokassaSignature({
        outSum: "3500.00",
        invId: "8421",
        password2,
        shpParams,
        algorithm: "md5",
      })
      expect(
        verifyRobokassaSignature({
          params: {
            OutSum: "3500.00",
            InvId: "8421",
            SignatureValue: md5Sig.toUpperCase(),
            ...shpParams,
          },
          password2,
          algorithm: "md5",
        }),
      ).toBe(true)

      const sha256Sig = createRobokassaSignature({
        outSum: "3500.00",
        invId: "8421",
        password2,
        shpParams,
        algorithm: "sha256",
      })
      const parsed = verifyAndParseInboundPayment({
        provider: "robokassa",
        secretKey: password2,
        robokassaAlgorithm: "sha256",
        query: {},
        headers: {},
        payload: {
          OutSum: "3500.00",
          InvId: "8421",
          EMail: "buyer@robo.ru",
          SignatureValue: sha256Sig,
          ...shpParams,
        },
        rawBody: "",
      })

      expect(parsed.validSignature).toBe(true)
      if (parsed.validSignature) {
        expect(parsed.ackContentType).toBe("text/plain; charset=utf-8")
        expect(parsed.ackBody).toBe("OK8421")
        expect(parsed.contactId).toBe("42")
        expect(parsed.telegramId).toBe("998877")
      }
      expect(formatRobokassaAck("8421")).toBe("OK8421")
    })

    test("rejects tampered OutSum or Shp_* parameters", () => {
      const sig = createRobokassaSignature({
        outSum: "5000.00",
        invId: "12",
        password2,
        shpParams: { Shp_contact_id: "10" },
        algorithm: "sha256",
      })

      expect(
        verifyRobokassaSignature({
          params: {
            OutSum: "5000.00",
            InvId: "12",
            Shp_contact_id: "999",
            SignatureValue: sig,
          },
          password2,
          algorithm: "sha256",
        }),
      ).toBe(false)
    })
  })

  describe("T-Bank (Tinkoff) Token SHA-256 verification", () => {
    const terminalPassword = "tbank_terminal_secret_pw"

    test("verifies official Token SHA-256 ignoring Receipt & DATA and converts kopeks to rubles", () => {
      const basePayload: Record<string, unknown> = {
        TerminalKey: "1680000001234",
        OrderId: "tb_order_501",
        Success: true,
        Status: "CONFIRMED",
        PaymentId: 77_889_900,
        ErrorCode: "0",
        Amount: 249_000,
        DATA: {
          Phone: "+79995554433",
          telegram_id: "11223344",
        },
        Receipt: {
          Email: "client@tbank.ru",
          Taxation: "usn_income",
        },
      }
      const token = createTbankToken(basePayload, terminalPassword)
      const payload = { ...basePayload, Token: token }

      expect(
        verifyTbankSignature({
          payload,
          password: terminalPassword,
        }),
      ).toBe(true)

      const parsed = verifyAndParseInboundPayment({
        provider: "tbank",
        secretKey: terminalPassword,
        query: {},
        headers: {},
        payload,
        rawBody: JSON.stringify(payload),
      })

      expect(parsed.validSignature).toBe(true)
      if (parsed.validSignature) {
        expect(parsed.actionable).toBe(true)
        expect(parsed.amount).toBe("2490")
        expect(parsed.numericAmount).toBe(2490)
        expect(parsed.phone).toBe("+79995554433")
        expect(parsed.telegramId).toBe("11223344")
        expect(parsed.ackBody).toBe("OK")
      }
    })

    test("rejects tampered T-Bank Amount or Status", () => {
      const basePayload: Record<string, unknown> = {
        TerminalKey: "1680000001234",
        OrderId: "tb_order_502",
        Success: true,
        Status: "CONFIRMED",
        PaymentId: 77_889_901,
        Amount: 100_000,
      }
      const token = createTbankToken(basePayload, terminalPassword)

      expect(
        verifyTbankSignature({
          payload: { ...basePayload, Amount: 100, Token: token },
          password: terminalPassword,
        }),
      ).toBe(false)
    })
  })

  describe("GetCourse & YooKassa secret verification", () => {
    test("verifies GetCourse secret via query or x-gc-secret header and rejects wrong secret", () => {
      expect(
        verifyGetCourseSignature({
          querySecret: "gc_secret_123",
          secretKey: "gc_secret_123",
        }),
      ).toBe(true)

      expect(
        verifyGetCourseSignature({
          headerSecret: "gc_secret_123",
          secretKey: "gc_secret_123",
        }),
      ).toBe(true)

      expect(
        verifyGetCourseSignature({
          querySecret: "wrong",
          secretKey: "gc_secret_123",
        }),
      ).toBe(false)
    })

    test("verifies YooKassa secret via header, query, or Basic auth and handles non-final events", () => {
      const secret = "live_yookassa_secret_abc"
      const basicToken = btoa(`500123:${secret}`)

      expect(
        verifyYookassaSignature({
          headers: { authorization: `Basic ${basicToken}` },
          secretKey: secret,
        }),
      ).toBe(true)

      expect(
        verifyYookassaSignature({
          querySecret: "wrong_secret",
          headers: {},
          secretKey: secret,
        }),
      ).toBe(false)

      const waitingPayload = {
        type: "notification",
        event: "payment.waiting_for_capture",
        object: {
          id: "2d9f8a10-000f-5000-8000-18db351245c7",
          status: "waiting_for_capture",
          amount: { value: "1500.00", currency: "RUB" },
        },
      }
      const parsed = verifyAndParseInboundPayment({
        provider: "yookassa",
        secretKey: secret,
        query: { secret },
        headers: {},
        payload: waitingPayload,
        rawBody: JSON.stringify(waitingPayload),
      })
      expect(parsed.validSignature).toBe(true)
      if (parsed.validSignature) {
        expect(parsed.actionable).toBe(false)
      }
    })
  })

  describe("Outbound CRM SSRF & hostname guards", () => {
    test("rejects loopback http://127.0.0.1/rest/1/abc/crm.lead.add.json in crm-client", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch")
      try {
        await expect(
          sendBitrix24Lead({
            webhookUrl: "http://127.0.0.1/rest/1/abc/crm.lead.add.json",
            lead: {
              title: "SSRF Probe",
              phone: "+79990001122",
            },
          }),
        ).rejects.toThrow(SSRF_GUARD_ERROR_RE)
        expect(fetchSpy).not.toHaveBeenCalled()
      } finally {
        fetchSpy.mockRestore()
      }
    })

    test("enforces strict *.amocrm.ru / *.kommo.com hostname allowlist for amoCRM", async () => {
      expect(normalizeAmoCrmHostname("school")).toBe("school.amocrm.ru")
      expect(normalizeAmoCrmHostname("https://team.kommo.com/")).toBe(
        "team.kommo.com",
      )

      await expect(
        sendAmoCrmLead({
          subdomain: "127.0.0.1",
          accessToken: "token_123",
          lead: { title: "Bad Host" },
        }),
      ).rejects.toThrow(AMOCRM_HOST_ERROR_RE)

      await expect(
        sendAmoCrmLead({
          subdomain: "attacker.example.org",
          accessToken: "token_123",
          lead: { title: "Bad Host" },
        }),
      ).rejects.toThrow(AMOCRM_HOST_ERROR_RE)
    })
  })
})
