import { beforeEach, describe, expect, test, vi } from "vitest"
import { webhookHandler } from "../src/handlers/webhook"
import {
  TELEGRAM_WEBHOOK_SECRET_HEADER,
  verifyTelegramWebhookSecret,
} from "../src/lib/webhook-auth"

const secret = `A_${"f".repeat(62)}`
const queue = { add: vi.fn().mockResolvedValue(undefined) }
const update = {
  update_id: 1,
  message: {
    message_id: 2,
    date: 1_750_000_000,
    chat: { id: 10, type: "private" },
    text: "hello",
  },
}
const request = (
  supplied: string | null = secret,
  body = JSON.stringify(update),
) =>
  new Request("https://app.test/integrations/telegram/webhook?botId=10", {
    method: "POST",
    body,
    headers:
      supplied === null ? {} : { [TELEGRAM_WEBHOOK_SECRET_HEADER]: supplied },
  })
const handle = (req: Request, configured: unknown = secret) =>
  webhookHandler({
    req,
    config: { botId: "bot-10", webhookSecretToken: configured },
    queue,
  } as never)

beforeEach(() => {
  queue.add.mockClear()
})

describe("Telegram webhook authentication", () => {
  test.each([
    undefined,
    null,
    "",
    123,
    " ",
    "bad+secret",
    "ü",
    "a".repeat(257),
  ])("rejects missing or malformed configured secrets: %j", async (configured) => {
    const req = request()
    const read = vi.spyOn(req, "text")
    await expect(
      webhookHandler({
        req,
        config: { botId: "bot-10", webhookSecretToken: configured },
        queue,
      } as never),
    ).rejects.toThrow("Invalid Telegram webhook request")
    expect(read).not.toHaveBeenCalled()
    expect(queue.add).not.toHaveBeenCalled()
  })
  test.each([
    null,
    "",
    "different",
    "f".repeat(64),
    "a".repeat(257),
    "abc,def",
  ])("rejects invalid headers before parsing even a malformed body: %j", async (supplied) => {
    const req = request(supplied, "{")
    const read = vi.spyOn(req, "text")
    await expect(handle(req)).rejects.toThrow(
      "Invalid Telegram webhook request",
    )
    expect(read).not.toHaveBeenCalled()
    expect(queue.add).not.toHaveBeenCalled()
  })
  test("compares the entire token with case sensitivity", () => {
    expect(verifyTelegramWebhookSecret("Case_1", "Case_1")).toBe(true)
    expect(verifyTelegramWebhookSecret("Case_1", "case_1")).toBe(false)
    expect(verifyTelegramWebhookSecret("Case_1", "Case_1-extra")).toBe(false)
    expect(verifyTelegramWebhookSecret("a", "a")).toBe(true)
    expect(verifyTelegramWebhookSecret("a".repeat(256), "a".repeat(256))).toBe(
      true,
    )
  })
  test("accepts a correctly authenticated message and queues it for its resolved bot", async () => {
    expect(await handle(request())).toBe("ok")
    expect(queue.add).toHaveBeenCalledWith("incomingMessage", {
      type: "incomingMessage",
      data: {
        integrationType: "telegram",
        integrationIdentifier: "bot-10",
        payload: update,
      },
    })
  })
  test("queues authenticated callbacks and ignores callbacks without a message chat", async () => {
    const callback = {
      update_id: 2,
      callback_query: {
        id: "cb-1",
        from: { id: 10, is_bot: false, first_name: "QA" },
        data: "123::456",
        message: update.message,
      },
    }
    expect(await handle(request(secret, JSON.stringify(callback)))).toBe("ok")
    expect(queue.add).toHaveBeenCalledOnce()
    queue.add.mockClear()
    expect(
      await handle(
        request(
          secret,
          JSON.stringify({
            ...callback,
            callback_query: { ...callback.callback_query, message: undefined },
          }),
        ),
      ),
    ).toBe("ok")
    expect(queue.add).not.toHaveBeenCalled()
  })
  test("does not enqueue an authenticated but unsupported update", async () => {
    expect(
      await handle(request(secret, JSON.stringify({ update_id: 3 }))),
    ).toBe("ok")
    expect(queue.add).not.toHaveBeenCalled()
  })
  test.each([
    "",
    "{",
    JSON.stringify({ update_id: "invalid" }),
  ])("rejects invalid authenticated bodies without enqueueing: %j", async (body) => {
    await expect(handle(request(secret, body))).rejects.toThrow()
    expect(queue.add).not.toHaveBeenCalled()
  })
})
