// @vitest-environment node

import http from "node:http"
import type net from "node:net"
import { afterAll, beforeAll, describe, expect, test } from "vitest"
import { checkChannelMember, sendTelegramPhoto } from "../src/apis/bot"
import { receiveMessage } from "../src/handlers/message/incoming-message"
import { webhookHandler } from "../src/handlers/webhook"

describe("Telegram RU upgrades: multipart fallback, membership check, and my_chat_member", () => {
  let server: http.Server
  let baseUrl = ""
  let photoAttempts = 0

  beforeAll(async () => {
    server = http.createServer(async (req, res) => {
      const url = new URL(req.url ?? "/", "http://127.0.0.1")
      const chunks: Buffer[] = []
      for await (const c of req) {
        chunks.push(c as Buffer)
      }
      const body = Buffer.concat(chunks)

      if (url.pathname === "/media/card.jpg") {
        res.writeHead(200, { "content-type": "image/jpeg" })
        res.end(Buffer.from([0xff, 0xd8, 0xff, 0xd9]))
        return
      }

      if (url.pathname.endsWith("/sendPhoto")) {
        photoAttempts += 1
        const ct = req.headers["content-type"] ?? ""
        if (ct.includes("application/json")) {
          res.writeHead(400, { "content-type": "application/json" })
          res.end(
            JSON.stringify({
              ok: false,
              error_code: 400,
              description: "Bad Request: failed to get HTTP URL content",
            }),
          )
          return
        }
        expect(ct).toContain("multipart/form-data")
        expect(body.length).toBeGreaterThan(30)
        res.writeHead(200, { "content-type": "application/json" })
        res.end(JSON.stringify({ ok: true, result: { message_id: 777 } }))
        return
      }

      if (url.pathname.endsWith("/getChatMember")) {
        const userId = url.searchParams.get("user_id")
        res.writeHead(200, { "content-type": "application/json" })
        res.end(
          JSON.stringify({
            ok: true,
            result: {
              status: userId === "101" ? "member" : "left",
            },
          }),
        )
        return
      }

      res.writeHead(404)
      res.end()
    })

    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", () => resolve()),
    )
    const port = (server.address() as net.AddressInfo).port
    baseUrl = `http://127.0.0.1:${port}`
  })

  afterAll(() => {
    server.close()
  })

  test("uploads configured local storage assets directly via multipart and blocks arbitrary loopback SSRF", async () => {
    photoAttempts = 0
    const prevStorageUrl = process.env.NEXT_PUBLIC_STORAGE_URL
    try {
      process.env.NEXT_PUBLIC_STORAGE_URL = `${baseUrl}/media/`
      const msgId = await sendTelegramPhoto(
        {
          authType: "secretText",
          secretText: "12345:TEST_TOKEN",
          metadata: { apiBaseUrl: baseUrl },
        },
        {
          chat_id: 500,
          photo: `${baseUrl}/media/card.jpg`,
          caption: "Программа вебинара",
        },
      )
      expect(msgId).toBe(777)
      expect(photoAttempts).toBe(1)

      delete process.env.NEXT_PUBLIC_STORAGE_URL
      await expect(
        sendTelegramPhoto(
          {
            authType: "secretText",
            secretText: "12345:TEST_TOKEN",
            metadata: { apiBaseUrl: baseUrl },
          },
          {
            chat_id: 500,
            photo: `${baseUrl}/media/card.jpg`,
          },
        ),
      ).rejects.toThrow()
    } finally {
      if (prevStorageUrl === undefined) {
        delete process.env.NEXT_PUBLIC_STORAGE_URL
      } else {
        process.env.NEXT_PUBLIC_STORAGE_URL = prevStorageUrl
      }
    }
  })

  test("checks channel membership accurately via getChatMember", async () => {
    const member = await checkChannelMember({
      botToken: "12345:TEST_TOKEN",
      channelId: "-1001758561863",
      userId: "101",
      apiBaseUrl: baseUrl,
    })
    expect(member).toEqual({ subscribed: true, status: "member" })

    const nonMember = await checkChannelMember({
      botToken: "12345:TEST_TOKEN",
      channelId: "-1001758561863",
      userId: "202",
      apiBaseUrl: baseUrl,
    })
    expect(nonMember).toEqual({ subscribed: false, status: "left" })
  })

  test("forwards private my_chat_member block updates and parses lifecycle event", async () => {
    const secret = "a".repeat(48)
    const queued: unknown[] = []
    const payload = {
      update_id: 901,
      my_chat_member: {
        chat: { id: 55_501, type: "private", first_name: "Иван" },
        from: { id: 55_501, is_bot: false, first_name: "Иван" },
        date: 1_795_000_000,
        old_chat_member: { status: "member" },
        new_chat_member: { status: "kicked" },
      },
    }

    const res = await webhookHandler({
      req: new Request("https://ff.example.com/integrations/telegram/webhook", {
        method: "POST",
        headers: { "X-Telegram-Bot-Api-Secret-Token": secret },
        body: JSON.stringify(payload),
      }),
      config: { webhookSecretToken: secret, botId: "99" },
      queue: {
        add: (_name: string, job: unknown) => {
          queued.push(job)
          return Promise.resolve()
        },
      } as never,
    } as never)

    expect(res).toBe("ok")
    expect(queued).toHaveLength(1)

    const parsed = await receiveMessage({
      ctx: {
        auth: { authType: "secretText", secretText: "12345:TEST" },
      } as never,
      data: {
        integrationType: "telegram",
        integrationIdentifier: "99",
        payload,
      },
    })
    expect(parsed.contact.sourceId).toBe("55501")
    expect(parsed.message?.contentAttributes).toEqual({
      channelLifecycleEvent: "blocked",
      channelLifecycleTimestamp: 1_795_000_000,
    })
  })
})
