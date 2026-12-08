import {
  createServer,
  type IncomingMessage,
  request,
  type ServerResponse,
} from "node:http"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

const fakeRequest = (props: {
  url?: string
  headers?: Record<string, string | string[]>
}): IncomingMessage =>
  ({
    url: props.url ?? "/sse",
    headers: props.headers ?? {},
  }) as unknown as IncomingMessage

describe("resolveHeaderValue", () => {
  test("returns a trimmed string header as-is", async () => {
    const { resolveHeaderValue } = await import("../src/server/sse-server")
    expect(resolveHeaderValue("  abc123  ")).toBe("abc123")
  })

  test("returns the first non-empty entry of an array header", async () => {
    const { resolveHeaderValue } = await import("../src/server/sse-server")
    expect(resolveHeaderValue(["", "  ", "abc123"])).toBe("abc123")
  })

  test("returns empty string for undefined", async () => {
    const { resolveHeaderValue } = await import("../src/server/sse-server")
    expect(resolveHeaderValue(undefined)).toBe("")
  })
})

describe("getApiTokenFromRequest — priority order", () => {
  test("?workspace_token= wins over everything else", async () => {
    const { getApiTokenFromRequest } = await import("../src/server/sse-server")
    const req = fakeRequest({
      url: "/sse?workspace_token=from-query&token=ignored",
      headers: {
        "x-workspace-token": "ignored-header",
        "x-chatbo-token": "ignored-header-2",
      },
    })
    expect(getApiTokenFromRequest(req)).toBe("from-query")
  })

  test("?token= is used when workspace_token is absent", async () => {
    const { getApiTokenFromRequest } = await import("../src/server/sse-server")
    const req = fakeRequest({ url: "/sse?token=legacy-query" })
    expect(getApiTokenFromRequest(req)).toBe("legacy-query")
  })

  test("x-workspace-token header wins over x-chatbo-token", async () => {
    const { getApiTokenFromRequest } = await import("../src/server/sse-server")
    const req = fakeRequest({
      headers: {
        "x-workspace-token": "primary-header",
        "x-chatbo-token": "fallback-header",
      },
    })
    expect(getApiTokenFromRequest(req)).toBe("primary-header")
  })

  test("x-chatbo-token is used when x-workspace-token is absent", async () => {
    const { getApiTokenFromRequest } = await import("../src/server/sse-server")
    const req = fakeRequest({
      headers: { "x-chatbo-token": "fallback-header" },
    })
    expect(getApiTokenFromRequest(req)).toBe("fallback-header")
  })

  test("returns undefined when the request carries no token", async () => {
    const { getApiTokenFromRequest } = await import("../src/server/sse-server")
    expect(getApiTokenFromRequest(fakeRequest({}))).toBeUndefined()
  })
})

describe("makeSessionAuthRecord & verifySessionToken", () => {
  const originalEnv = { ...process.env }

  beforeEach(() => {
    vi.resetModules()
    process.env.CHATBOTX_API_KEY = "  env-default-token  "
  })

  afterEach(() => {
    process.env = { ...originalEnv }
  })

  test("falls back to CHATBOTX_API_KEY when the connect request carries no token", async () => {
    const { makeSessionAuthRecord } = await import("../src/server/sse-server")
    const state = makeSessionAuthRecord(fakeRequest({}))
    expect(state?.apiKey).toBe("env-default-token")
  })

  test("seeds immutable auth record from the connect request's token when present", async () => {
    const { makeSessionAuthRecord, verifySessionToken } = await import(
      "../src/server/sse-server"
    )
    const state = makeSessionAuthRecord(
      fakeRequest({ url: "/sse?workspace_token=connect-token" }),
    )
    expect(state?.apiKey).toBe("connect-token")
    expect(
      state && verifySessionToken("connect-token", state.tokenHash),
    ).toBe(true)
    expect(state && verifySessionToken("other-token", state.tokenHash)).toBe(
      false,
    )
  })

  test("returns null when neither request nor environment supplies a token", async () => {
    vi.resetModules()
    delete process.env.CHATBOTX_API_KEY
    const { makeSessionAuthRecord } = await import("../src/server/sse-server")
    expect(makeSessionAuthRecord(fakeRequest({}))).toBeNull()
  })
})

type RequestListener = (
  req: IncomingMessage,
  res: ServerResponse,
) => Promise<void>

const startRequestServer = async (listener: RequestListener) => {
  const server = createServer(listener)
  const { promise: listening, resolve } = Promise.withResolvers<void>()
  server.listen(0, "127.0.0.1", resolve)
  await listening

  const address = server.address()
  if (!address || typeof address === "string") {
    throw new Error("Expected a TCP listener address")
  }

  return {
    close: async (): Promise<void> => {
      const { promise, reject, resolve } = Promise.withResolvers<void>()
      server.close((error) => (error ? reject(error) : resolve()))
      await promise
    },
    url: `http://127.0.0.1:${address.port}`,
  }
}

const sendChunkedRequest = async (
  url: string,
  chunks: Buffer[],
): Promise<{ statusCode: number }> => {
  const { promise, reject, resolve } = Promise.withResolvers<{
    statusCode: number
  }>()
  const clientRequest = request(url, { method: "POST" }, (incomingResponse) => {
    incomingResponse.resume()
    incomingResponse.on("end", () => {
      resolve({ statusCode: incomingResponse.statusCode ?? 0 })
    })
  })
  clientRequest.on("error", reject)
  for (const chunk of chunks) {
    clientRequest.write(chunk)
  }
  clientRequest.end()
  return await promise
}

describe("createRequestListener", () => {
  test("rejects an oversized content-length before creating an MCP server", async () => {
    const { createRequestListener } = await import("../src/server/sse-server")
    const createMcpServer = vi.fn()
    const requestServer = await startRequestServer(
      createRequestListener(createMcpServer as never),
    )

    try {
      const oversizedBody = "x".repeat(1024 * 1024 + 1)
      const response = await fetch(`${requestServer.url}/messages`, {
        body: oversizedBody,
        headers: { "content-length": String(Buffer.byteLength(oversizedBody)) },
        method: "POST",
      })

      expect(response.status).toBe(413)
      expect(createMcpServer).not.toHaveBeenCalled()
    } finally {
      await requestServer.close()
    }
  })

  test("rejects a streamed body that grows past the size limit", async () => {
    const { createRequestListener } = await import("../src/server/sse-server")
    const createMcpServer = vi.fn()
    const requestServer = await startRequestServer(
      createRequestListener(createMcpServer as never),
    )

    try {
      const response = await sendChunkedRequest(
        `${requestServer.url}/messages`,
        [Buffer.alloc(1024 * 1024), Buffer.from("x")],
      )

      expect(response.statusCode).toBe(413)
      expect(createMcpServer).not.toHaveBeenCalled()
    } finally {
      await requestServer.close()
    }
  })

  test("returns 400 for malformed JSON", async () => {
    const { createRequestListener } = await import("../src/server/sse-server")
    const createMcpServer = vi.fn()
    const requestServer = await startRequestServer(
      createRequestListener(createMcpServer as never),
    )

    try {
      const response = await fetch(`${requestServer.url}/messages`, {
        body: "{not json",
        method: "POST",
      })

      expect(response.status).toBe(400)
      expect(createMcpServer).not.toHaveBeenCalled()
    } finally {
      await requestServer.close()
    }
  })

  test("rejects a minimal { method: 'initialize' } body missing jsonrpc/id/params as not a valid initialize request", async () => {
    const { createRequestListener } = await import("../src/server/sse-server")
    const createMcpServer = vi.fn()
    const requestServer = await startRequestServer(
      createRequestListener(createMcpServer as never),
    )

    try {
      const response = await fetch(`${requestServer.url}/messages`, {
        body: JSON.stringify({ method: "initialize" }),
        headers: { "content-type": "application/json" },
        method: "POST",
      })

      expect(response.status).toBe(400)
      expect(createMcpServer).not.toHaveBeenCalled()
    } finally {
      await requestServer.close()
    }
  })

  test("logs and returns 500 when MCP server creation throws on authenticated initialize", async () => {
    const { createRequestListener } = await import("../src/server/sse-server")
    const createMcpServer = vi.fn(() => {
      throw new Error("create failed")
    })
    const errorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined)
    const requestServer = await startRequestServer(
      createRequestListener(createMcpServer as never),
    )

    try {
      const response = await fetch(`${requestServer.url}/messages`, {
        body: JSON.stringify({
          id: 1,
          jsonrpc: "2.0",
          method: "initialize",
          params: {
            capabilities: {},
            clientInfo: { name: "test", version: "1.0.0" },
            protocolVersion: "2025-03-26",
          },
        }),
        headers: {
          "content-type": "application/json",
          authorization: "Bearer ff_test_token",
        },
        method: "POST",
      })

      expect(response.status).toBe(500)
      expect(errorSpy).toHaveBeenCalledTimes(1)
    } finally {
      errorSpy.mockRestore()
      await requestServer.close()
    }
  })
})
