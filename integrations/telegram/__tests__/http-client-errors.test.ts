import { inspect } from "node:util"
import { ChannelErrorCategory } from "@chatbotx.io/sdk"
import { TimeoutError } from "ky"
import { afterEach, describe, expect, test, vi } from "vitest"
import { getMe, registerWebhook, sendTelegramMessage } from "../src/apis/bot"
import {
  parseOriginError,
  rescue,
  TelegramAPIException,
  TelegramException,
  toTelegramAPIException,
} from "../src/exception"
import { mapToChannelError } from "../src/lib/error-mapper"
import { createTelegramClient } from "../src/lib/http-client"
import { logger } from "../src/lib/logger"
import { redactTelegramErrorText } from "../src/lib/safe-error"

vi.mock("../src/lib/logger", () => ({
  logger: { error: vi.fn(), debug: vi.fn() },
}))

const botToken = "123456789:FAKE_telegram_credential_for_error_tests"
const webhookSecret = "fake_webhook_secret_for_error_tests_987654321"
const auth = { secretText: botToken }

const expectSafe = (error: unknown) => {
  const serialized = inspect(
    { error, logs: vi.mocked(logger.error).mock.calls },
    { depth: 20, showHidden: true },
  )
  for (const secret of [
    botToken,
    encodeURIComponent(botToken),
    webhookSecret,
  ]) {
    expect(serialized).not.toContain(secret)
  }
  expect(serialized).not.toContain("api.telegram.org")
  expect(error).toBeInstanceOf(TelegramAPIException)
  const exception = error as TelegramAPIException
  expect(exception.getOriginError()).toBeUndefined()
  expect(exception).not.toHaveProperty("request")
  expect(exception).not.toHaveProperty("response")
  expect(exception).not.toHaveProperty("options")
  expect(exception).not.toHaveProperty("cause")
}

const failure = async (
  call: Promise<unknown>,
): Promise<TelegramAPIException> => {
  const result = await call.catch((error: unknown) => error)
  expectSafe(result)
  return result as TelegramAPIException
}

describe("Telegram transport error boundary", () => {
  afterEach(() => vi.unstubAllGlobals())

  test.each([
    [401, "Unauthorized", ChannelErrorCategory.AUTH_FAILED],
    [
      403,
      "Forbidden: bot was blocked by the user",
      ChannelErrorCategory.USER_BLOCKED,
    ],
    [
      400,
      "Bad Request: chat not found",
      ChannelErrorCategory.INVALID_RECIPIENT,
    ],
    [
      400,
      "Bad Request: not enough rights",
      ChannelErrorCategory.PERMISSION_DENIED,
    ],
    [
      400,
      "Bad Request: message is too long",
      ChannelErrorCategory.PAYLOAD_INVALID,
    ],
  ])("keeps status, provider code and category for %s: %s", async (status, description, category) => {
    const fetchMock = vi
      .fn()
      .mockImplementation(() =>
        Promise.resolve(
          Response.json({ error_code: status, description }, { status }),
        ),
      )
    vi.stubGlobal("fetch", fetchMock)

    const error = await failure(
      sendTelegramMessage(auth, { chat_id: "42", text: "hello" }),
    )

    expect(error.httpStatusCode).toBe(status)
    expect(error.code).toBe(status)
    expect(error.message).toBe(description)
    expect(mapToChannelError(error).category).toBe(category)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(logger.error).toHaveBeenCalledWith(
      { err: error, endpoint: "sendMessage" },
      "Telegram API call failed",
    )
  })

  test.each([
    [
      429,
      "Too Many Requests: retry after 1",
      ChannelErrorCategory.RATE_LIMITED,
    ],
    [500, "Internal Server Error", ChannelErrorCategory.NETWORK_ERROR],
    [503, "Service Unavailable", ChannelErrorCategory.NETWORK_ERROR],
  ])("keeps three retries and retryable category for HTTP %s", async (status, description, category) => {
    const fetchMock = vi
      .fn()
      .mockImplementation(() =>
        Promise.resolve(
          Response.json({ error_code: status, description }, { status }),
        ),
      )
    vi.stubGlobal("fetch", fetchMock)

    const error = await failure(
      sendTelegramMessage(auth, { chat_id: "42", text: "hello" }),
    )

    expect(fetchMock).toHaveBeenCalledTimes(4)
    expect(error.httpStatusCode).toBe(status)
    expect(mapToChannelError(error)).toMatchObject({
      category,
      isRetryable: true,
    })
    expect(logger.error).toHaveBeenCalledTimes(1)
  })

  test("redacts echoed bot and webhook secrets without retaining request JSON or headers", async () => {
    const callbackUrl = "https://example.invalid/private-callback"
    const fetchMock = vi.fn().mockImplementation(async (request: Request) => {
      expect(request.url).toContain(botToken)
      expect(await request.json()).toEqual({
        url: callbackUrl,
        secret_token: webhookSecret,
        allowed_updates: ["message", "callback_query", "my_chat_member"],
      })
      return Response.json(
        {
          error_code: 400,
          description: `Bad webhook: ${botToken} ${encodeURIComponent(botToken)} ${webhookSecret} ${callbackUrl}`,
          ignored: { secret_token: webhookSecret, token: botToken },
        },
        { status: 400, headers: { "x-secret": webhookSecret } },
      )
    })
    vi.stubGlobal("fetch", fetchMock)

    const error = await failure(
      registerWebhook({
        botToken,
        webhookUrl: callbackUrl,
        secretToken: webhookSecret,
      }),
    )

    expect(error.message).toContain("Bad webhook:")
    expect(error.message).not.toContain(callbackUrl)
    expect(mapToChannelError(error).category).toBe(
      ChannelErrorCategory.PAYLOAD_INVALID,
    )
  })

  test("keeps HTTP status for a non-JSON error without copying its body or status text", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(`upstream proxy dumped ${webhookSecret} ${botToken}`, {
          status: 403,
          statusText: botToken,
        }),
      ),
    )

    const error = await failure(getMe(auth))

    expect(error.httpStatusCode).toBe(403)
    expect(error.message).toBe("Telegram API call failed")
    expect(mapToChannelError(error).category).toBe(
      ChannelErrorCategory.USER_BLOCKED,
    )
  })

  test("normalizes network failures and drops nested causes after the existing retries", async () => {
    const cause = new Error(`ECONNRESET ${botToken} ${webhookSecret}`)
    const fetchMock = vi
      .fn()
      .mockRejectedValue(new TypeError("fetch failed", { cause }))
    vi.stubGlobal("fetch", fetchMock)

    const error = await failure(getMe(auth))

    expect(fetchMock).toHaveBeenCalledTimes(4)
    expect(error.httpStatusCode).toBe(502)
    expect(mapToChannelError(error)).toMatchObject({
      category: ChannelErrorCategory.NETWORK_ERROR,
      isRetryable: true,
    })
  })

  test("normalizes Ky timeout exceptions without enabling timeout retries", async () => {
    const fetchMock = vi.fn().mockImplementation((request: Request) => {
      throw new TimeoutError(request)
    })
    vi.stubGlobal("fetch", fetchMock)

    const error = await failure(getMe(auth))

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(error.httpStatusCode).toBe(504)
    expect(mapToChannelError(error)).toMatchObject({
      category: ChannelErrorCategory.NETWORK_ERROR,
      isRetryable: true,
    })
  })

  test("drops malformed JSON success response text including credentials", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(`{"${botToken} ${webhookSecret}`, {
          headers: { "content-type": "application/json" },
        }),
      ),
    )

    const error = await failure(getMe(auth))

    expect(error.message).toBe("Invalid Telegram API response")
    expect(error.httpStatusCode).toBe(502)
  })

  test("validates unexpected provider diagnostic field types", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json(
          {
            error_code: { token: botToken },
            description: { secret: webhookSecret },
          },
          { status: 400 },
        ),
      ),
    )

    const error = await failure(
      createTelegramClient(botToken).post("sendMessage"),
    )

    expect(error.message).toBe("Telegram API call failed")
    expect(error.code).toBe("telegramError")
  })

  test("returns successful GET and POST results unchanged and does not log errors", async () => {
    const fetchMock = vi
      .fn()
      .mockImplementation(() =>
        Promise.resolve(Response.json({ ok: true, result: { id: 42 } })),
      )
    vi.stubGlobal("fetch", fetchMock)

    expect(await getMe(auth)).toEqual({ id: 42 })
    expect(
      await createTelegramClient(botToken).post("getMe", {
        json: { ignored: true },
      }),
    ).toEqual({ ok: true, result: { id: 42 } })
    expect(
      await createTelegramClient(botToken).get("getMe", {
        searchParams: { ignored: "true" },
      }),
    ).toEqual({ ok: true, result: { id: 42 } })
    expect(logger.error).not.toHaveBeenCalled()
  })
})

describe("safe diagnostic primitives", () => {
  test("redacts URLs, control characters, supplied and generic Telegram tokens before bounding text", () => {
    expect(
      redactTelegramErrorText(
        `a\n${botToken} ${webhookSecret} https://example.invalid/path?secret=foo`,
        ["", webhookSecret],
      ),
    ).toBe("a [bot token redacted] [redacted] [URL redacted]")
    expect(
      redactTelegramErrorText(`${botToken}${"x".repeat(600)}`, [botToken]),
    ).toHaveLength(512)
  })

  test("re-wrapping retains safe diagnostic fields while discarding a pre-existing raw origin", async () => {
    const raw = new Error(`https://api.telegram.org/bot${botToken}/getMe`)
    const typed = new TelegramException(
      "known issue",
      429,
      "code",
      "subcode",
      "type",
      raw,
    )
    const error = await failure(
      rescue("https://example.invalid/private", () => Promise.reject(typed)),
    )

    expect(error).toMatchObject({
      message: "known issue",
      httpStatusCode: 429,
      code: "code",
      subCode: "subcode",
      type: "type",
    })
    expect(logger.error).toHaveBeenCalledWith(
      { err: error, endpoint: "unknown" },
      "Telegram API call failed",
    )
  })

  test("accepts the legacy shaped status and drops unknown thrown values", () => {
    expect(
      parseOriginError({
        httpStatus: 403,
        errorBody: { error_code: 403, description: "Forbidden" },
      }),
    ).toMatchObject({ httpStatusCode: 403, code: 403, message: "Forbidden" })
    expect(toTelegramAPIException({ httpStatus: 400 })).toMatchObject({
      httpStatusCode: 400,
      message: "Telegram API call failed",
    })
    expect(
      toTelegramAPIException({
        httpStatus: 400,
        errorBody: { error_code: botToken, description: null },
      }).message,
    ).toBe("Telegram API call failed")
    expect(
      toTelegramAPIException(new Error(`${botToken} ${webhookSecret}`)).message,
    ).toBe("Telegram API call failed")
    expect(toTelegramAPIException(webhookSecret).message).toBe(
      "Telegram API call failed",
    )
    expect(
      toTelegramAPIException(new TelegramException("known issue")).code,
    ).toBe("telegramError")
  })
})
