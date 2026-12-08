// @vitest-environment node

import http from "node:http"
import type net from "node:net"
import { buttonTypes } from "@chatbotx.io/flow-config"
import { afterAll, beforeAll, describe, expect, test } from "vitest"
import {
  checkMaxChannelMember,
  connectMaxBot,
  registerMaxWebhook,
} from "../src/apis/bot"
import { receiveMessage } from "../src/handlers/message/incoming-message"
import { sendFlowStep } from "../src/handlers/message/outgoing-message"
import { webhookHandler } from "../src/handlers/webhook"

describe("MAX native channel integration", () => {
  let server: http.Server
  let baseUrl = ""
  let lastSentBody: unknown = null
  let lastSubscriptionBody: unknown = null

  beforeAll(async () => {
    server = http.createServer(async (req, res) => {
      const url = new URL(req.url ?? "/", "http://127.0.0.1")
      const chunks: Buffer[] = []
      for await (const c of req) {
        chunks.push(c as Buffer)
      }
      const raw = Buffer.concat(chunks).toString("utf8")

      if (url.pathname === "/me") {
        res.writeHead(200, { "content-type": "application/json" })
        res.end(
          JSON.stringify({
            user_id: 524_688_503,
            username: "id325507439807_1_bot",
            name: "FreeFunnel MAX Bot",
          }),
        )
        return
      }

      if (url.pathname === "/subscriptions" && req.method === "POST") {
        lastSubscriptionBody = JSON.parse(raw)
        res.writeHead(200, { "content-type": "application/json" })
        res.end(JSON.stringify({ success: true }))
        return
      }

      if (url.pathname === "/messages" && req.method === "POST") {
        lastSentBody = JSON.parse(raw)
        res.writeHead(200, { "content-type": "application/json" })
        res.end(
          JSON.stringify({
            message: { body: { mid: "mid_max_9001" } },
          }),
        )
        return
      }

      if (
        url.pathname.startsWith("/chats/") &&
        url.pathname.endsWith("/members")
      ) {
        const userId = url.searchParams.get("user_ids")
        res.writeHead(200, { "content-type": "application/json" })
        res.end(
          JSON.stringify({
            members: userId === "7701" ? [{ user_id: 7701 }] : [],
          }),
        )
        return
      }

      if (url.pathname === "/answers") {
        res.writeHead(200, { "content-type": "application/json" })
        res.end(JSON.stringify({ success: true }))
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

  test("connects MAX bot, registers webhook with bot_stopped, and checks channel membership", async () => {
    const bot = await connectMaxBot({
      botToken: "max_secret_token_123456",
      apiBaseUrl: baseUrl,
    })
    expect(bot).toEqual({
      id: "524688503",
      username: "id325507439807_1_bot",
      name: "FreeFunnel MAX Bot",
    })

    const secret = "s".repeat(48)
    await registerMaxWebhook({
      botToken: "max_secret_token_123456",
      webhookUrl:
        "https://ff.example.com/integrations/max/webhook?botId=524688503",
      secretToken: secret,
      apiBaseUrl: baseUrl,
    })
    expect(lastSubscriptionBody).toEqual({
      url: "https://ff.example.com/integrations/max/webhook?botId=524688503",
      update_types: [
        "bot_started",
        "bot_stopped",
        "message_created",
        "message_callback",
      ],
      secret,
    })

    const sub = await checkMaxChannelMember({
      botToken: "max_secret_token_123456",
      channelId: "-70921081591295",
      userId: "7701",
      apiBaseUrl: baseUrl,
    })
    expect(sub).toEqual({ subscribed: true })

    const unsub = await checkMaxChannelMember({
      botToken: "max_secret_token_123456",
      channelId: "-70921081591295",
      userId: "8888",
      apiBaseUrl: baseUrl,
    })
    expect(unsub).toEqual({ subscribed: false })
  })

  test("sends HTML message with inline_keyboard attachment and parses bot_started + bot_stopped", async () => {
    const sent = await sendFlowStep({
      ctx: {
        auth: {
          authType: "secretText",
          secretText: "max_secret_token_123456",
          metadata: { apiBaseUrl: baseUrl },
        },
      } as never,
      data: {
        flowId: "flow-max-1",
        contact: { id: "c1", sourceId: "7701" } as never,
        quickReplies: [],
        step: {
          id: "step-1",
          nodeId: "node-1",
          stepType: "sendText",
          text: "<b>Ваши материалы</b>",
          buttons: [
            {
              id: "btn-1",
              label: "Забрать пакет",
              buttonType: buttonTypes.enum.openWebsite,
              beforeStep: { url: "https://disk.yandex.ru/d/test" },
            },
          ],
        },
      },
    } as never)

    expect(sent).toEqual({ messageIds: ["mid_max_9001"], sentCount: 1 })
    expect(lastSentBody).toEqual({
      text: "<b>Ваши материалы</b>",
      format: "html",
      attachments: [
        {
          type: "inline_keyboard",
          payload: {
            buttons: [
              [
                {
                  type: "link",
                  text: "Забрать пакет",
                  url: "https://disk.yandex.ru/d/test",
                },
              ],
            ],
          },
        },
      ],
    })

    const secret = "m".repeat(48)
    const queued: unknown[] = []
    await webhookHandler({
      req: new Request("https://ff.example.com/integrations/max/webhook", {
        method: "POST",
        headers: { "X-Max-Bot-Api-Secret": secret },
        body: JSON.stringify({
          update_type: "bot_started",
          timestamp: 1_795_001_000,
          user: { user_id: 7701, first_name: "Алексей", is_bot: false },
          payload: "antigravity",
        }),
      }),
      config: { webhookSecretToken: secret, botId: "524688503" },
      queue: {
        add: (_name: string, job: unknown) => {
          queued.push(job)
          return Promise.resolve()
        },
      } as never,
    } as never)
    expect(queued).toHaveLength(1)

    const started = await receiveMessage({
      ctx: {
        auth: { authType: "secretText", secretText: "max_secret" },
      } as never,
      data: {
        integrationType: "max",
        integrationIdentifier: "524688503",
        payload: {
          update_type: "bot_started",
          timestamp: 1_795_001_000,
          user: { user_id: 7701, first_name: "Алексей", is_bot: false },
          payload: "antigravity",
        },
      },
    })
    expect(started.ref).toBe("antigravity")
    expect(started.message?.text).toBe("/start antigravity")

    const stopped = await receiveMessage({
      ctx: {
        auth: { authType: "secretText", secretText: "max_secret" },
      } as never,
      data: {
        integrationType: "max",
        integrationIdentifier: "524688503",
        payload: {
          update_type: "bot_stopped",
          timestamp: 1_795_002_000,
          user: { user_id: 7701, first_name: "Алексей", is_bot: false },
        },
      },
    })
    expect(stopped.message?.contentAttributes).toEqual({
      channelLifecycleEvent: "blocked",
      channelLifecycleTimestamp: 1_795_002_000,
    })
  })
})
