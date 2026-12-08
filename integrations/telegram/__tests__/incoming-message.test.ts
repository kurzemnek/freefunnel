import { inspect } from "node:util"
import { afterEach, describe, expect, test, vi } from "vitest"
import { getTelegramFileUrl } from "../src/apis/bot"
import { receiveMessage } from "../src/handlers/message/incoming-message"
import { logger } from "../src/lib/logger"

vi.mock("../src/lib/logger", () => ({ logger: { error: vi.fn() } }))

vi.mock("../src/apis/bot", () => ({
  getTelegramFileUrl: vi.fn(),
}))

const ctx = {
  auth: {
    secretText: "telegram-token",
  },
} as never

const photoMessagePayload = (
  photo: Array<{
    file_id: string
    file_unique_id: string
    width: number
    height: number
    file_size: number
  }>,
) => ({
  update_id: 1,
  message: {
    message_id: 10,
    from: {
      id: 100,
      is_bot: false,
      first_name: "Ada",
    },
    chat: {
      id: 100,
      type: "private",
    },
    date: 1_765_440_000,
    photo,
  },
})

const samplePhoto = [
  {
    file_id: "small",
    file_unique_id: "small-unique",
    width: 90,
    height: 90,
    file_size: 2366,
  },
  {
    file_id: "largest",
    file_unique_id: "largest-unique",
    width: 700,
    height: 700,
    file_size: 51_569,
  },
]

const buildCtx = () => ({
  auth: { secretText: "telegram-token" },
  storagePrefix: "workspace-1",
  uploader: { putObject: vi.fn().mockResolvedValue(undefined) },
})

describe("receiveMessage", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.mocked(getTelegramFileUrl).mockReset()
  })

  test("stores locale from message sender language_code", async () => {
    const result = await receiveMessage({
      ctx,
      data: {
        integrationType: "telegram",
        integrationIdentifier: "bot-1",
        payload: {
          update_id: 1,
          message: {
            message_id: 10,
            from: {
              id: 100,
              is_bot: false,
              first_name: "Ada",
              last_name: "Lovelace",
              language_code: "vi",
            },
            chat: {
              id: 100,
              type: "private",
            },
            date: 1_765_440_000,
            text: "hello",
          },
        },
      },
    })

    expect(result.contact.locale).toBe("vi")
  })

  test("stores locale from callback query sender language_code", async () => {
    const result = await receiveMessage({
      ctx,
      data: {
        integrationType: "telegram",
        integrationIdentifier: "bot-1",
        payload: {
          update_id: 1,
          callback_query: {
            id: "callback-1",
            from: {
              id: 100,
              is_bot: false,
              first_name: "Ada",
              language_code: "vi",
            },
            data: "button-1",
          },
        },
      },
    })

    expect(result.contact.locale).toBe("vi")
  })

  test("carries the tapped message id and original provider date separately from the callback id", async () => {
    const result = await receiveMessage({
      ctx,
      data: {
        integrationType: "telegram",
        integrationIdentifier: "bot-1",
        payload: {
          update_id: 7,
          callback_query: {
            id: "callback-7",
            from: { id: 100, is_bot: false, first_name: "Ada" },
            data: "123::456",
            message: {
              message_id: 197,
              date: 1_750_000_000,
              chat: { id: 100, type: "private" },
            },
          },
        },
      },
    })
    expect(result.message.sourceId).toBe("callback-7")
    expect(result.message.contentAttributes).toEqual({
      telegramCallbackMessage: { sourceId: "197", sentAt: 1_750_000_000 },
    })
    expect(result.postbackAction).toBe("123::456")
  })

  test("leaves locale undefined when message sender is absent", async () => {
    const result = await receiveMessage({
      ctx,
      data: {
        integrationType: "telegram",
        integrationIdentifier: "bot-1",
        payload: {
          update_id: 1,
          message: {
            message_id: 10,
            chat: {
              id: 100,
              type: "private",
            },
            date: 1_765_440_000,
            text: "hello",
          },
        },
      },
    })

    expect(result.contact.locale).toBeUndefined()
  })

  test("attaches the largest photo with its width/height", async () => {
    vi.mocked(getTelegramFileUrl).mockResolvedValue(
      "https://api.telegram.org/file/bot-token/photo.jpg",
    )
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(new Uint8Array([1, 2, 3]), {
          status: 200,
          headers: { "content-type": "image/jpeg" },
        }),
      ),
    )

    const testCtx = buildCtx()
    const result = await receiveMessage({
      ctx: testCtx as never,
      data: {
        integrationType: "telegram",
        integrationIdentifier: "bot-1",
        payload: photoMessagePayload(samplePhoto),
      },
    })

    expect(result.message?.attachments).toEqual([
      expect.objectContaining({
        fileType: "image",
        mimeType: "image/jpeg",
        width: 700,
        height: 700,
      }),
    ])
    expect(testCtx.uploader.putObject).toHaveBeenCalledTimes(1)
  })

  test.each([
    "HTTP",
    "network",
  ])("rejects a failed %s attachment download without exposing its private URL", async (mode) => {
    const privateUrl =
      "https://api.telegram.org/file/bottelegram-token/photo.jpg"
    vi.mocked(getTelegramFileUrl).mockResolvedValue(privateUrl)
    vi.stubGlobal(
      "fetch",
      mode === "HTTP"
        ? vi.fn().mockResolvedValue(
            new Response(null, {
              status: 500,
              statusText: "Internal Server Error",
            }),
          )
        : vi.fn().mockRejectedValue(
            new TypeError(`Failed: ${privateUrl}`, {
              cause: new Error("telegram-token"),
            }),
          ),
    )

    const testCtx = buildCtx()

    const error = await receiveMessage({
      ctx: testCtx as never,
      data: {
        integrationType: "telegram",
        integrationIdentifier: "bot-1",
        payload: photoMessagePayload(samplePhoto),
      },
    }).catch((err: unknown) => err)
    expect(error).toBeInstanceOf(Error)
    const diagnostics = inspect(
      { error, logs: vi.mocked(logger.error).mock.calls },
      { depth: 20, showHidden: true },
    )
    expect(diagnostics).not.toContain("telegram-token")
    expect(diagnostics).not.toContain("api.telegram.org")
    expect(testCtx.uploader.putObject).not.toHaveBeenCalled()
  })
})
