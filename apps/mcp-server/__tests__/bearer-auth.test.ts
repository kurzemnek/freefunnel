import type { IncomingMessage } from "node:http"
import { createServer, type ServerResponse } from "node:http"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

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
    throw new Error("Expected TCP listener address")
  }

  return {
    close: async () => {
      const { promise, reject, resolve } = Promise.withResolvers<void>()
      server.close((err) => (err ? reject(err) : resolve()))
      await promise
    },
    url: `http://127.0.0.1:${address.port}`,
  }
}

const VALID_INITIALIZE_BODY = JSON.stringify({
  id: 1,
  jsonrpc: "2.0",
  method: "initialize",
  params: {
    capabilities: {},
    clientInfo: { name: "claude-code", version: "1.0.0" },
    protocolVersion: "2025-03-26",
  },
})

describe("MCP server Bearer & Session Authentication Hardening", () => {
  const originalEnv = { ...process.env }

  beforeEach(() => {
    vi.resetModules()
    delete process.env.CHATBOTX_API_KEY
    delete process.env.CHATBOTX_MCP_CORS_ORIGIN
  })

  afterEach(() => {
    process.env = { ...originalEnv }
  })

  it("extracts token from Authorization: Bearer header and ?token= query param", async () => {
    const { getApiTokenFromRequest } = await import("../src/server/sse-server")
    const bearerReq = {
      url: "/mcp/messages",
      headers: {
        authorization: "Bearer ff_live_token_12345",
      },
    } as unknown as IncomingMessage

    expect(getApiTokenFromRequest(bearerReq)).toBe("ff_live_token_12345")

    const sseReq = {
      url: "/mcp/sse?token=ff_sse_token_999",
      headers: {},
    } as unknown as IncomingMessage

    expect(getApiTokenFromRequest(sseReq)).toBe("ff_sse_token_999")
  })

  it("rejects unauthenticated GET /sse and POST /messages initialize with 401 and omits wildcard CORS by default", async () => {
    const { createRequestListener } = await import("../src/server/sse-server")
    const { createMcpServer } = await import("../src/server/create-mcp-server")
    const server = await startRequestServer(
      createRequestListener(createMcpServer),
    )

    try {
      const sseRes = await fetch(`${server.url}/sse`)
      expect(sseRes.status).toBe(401)
      expect(sseRes.headers.get("access-control-allow-origin")).toBeNull()

      const initRes = await fetch(`${server.url}/messages`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: VALID_INITIALIZE_BODY,
      })
      expect(initRes.status).toBe(401)
    } finally {
      await server.close()
    }
  })

  it("pins immutable SHA-256 tokenHash on Streamable HTTP session and rejects mismatched or missing token with 401", async () => {
    const { createRequestListener, clearSessionsForTests } = await import(
      "../src/server/sse-server"
    )
    const { createMcpServer } = await import("../src/server/create-mcp-server")
    clearSessionsForTests()

    let capturedGetApiKey: (() => string) | undefined
    const serverFactory = (opts?: { getApiKey?: () => string }) => {
      capturedGetApiKey = opts?.getApiKey
      return createMcpServer(opts)
    }

    const server = await startRequestServer(
      createRequestListener(serverFactory),
    )

    try {
      const initRes = await fetch(`${server.url}/messages`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          authorization: "Bearer ff_owner_token_alpha",
        },
        body: VALID_INITIALIZE_BODY,
      })
      expect(initRes.status).toBe(200)
      const sessionId = initRes.headers.get("mcp-session-id")
      expect(sessionId).toBeTruthy()
      expect(capturedGetApiKey?.()).toBe("ff_owner_token_alpha")

      // Attempt session hijack with a DIFFERENT token -> 401, and session token NEVER overwritten
      const hijackRes = await fetch(`${server.url}/messages`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "mcp-session-id": sessionId ?? "",
          authorization: "Bearer ff_attacker_token_beta",
        },
        body: JSON.stringify({
          id: 2,
          jsonrpc: "2.0",
          method: "tools/list",
        }),
      })
      expect(hijackRes.status).toBe(401)
      expect(capturedGetApiKey?.()).toBe("ff_owner_token_alpha")

      // Attempt POST with NO token -> 401
      const noTokenRes = await fetch(`${server.url}/messages`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "mcp-session-id": sessionId ?? "",
        },
        body: JSON.stringify({
          id: 3,
          jsonrpc: "2.0",
          method: "tools/list",
        }),
      })
      expect(noTokenRes.status).toBe(401)
      expect(capturedGetApiKey?.()).toBe("ff_owner_token_alpha")
    } finally {
      clearSessionsForTests()
      await server.close()
    }
  })

  it("verifies token hash in constant time via verifySessionToken", async () => {
    const { hashBearerToken, verifySessionToken } = await import(
      "../src/server/sse-server"
    )
    const hash = hashBearerToken("ff_secret_1")
    expect(verifySessionToken("ff_secret_1", hash)).toBe(true)
    expect(verifySessionToken("ff_secret_2", hash)).toBe(false)
    expect(verifySessionToken("", hash)).toBe(false)
    expect(verifySessionToken(undefined, hash)).toBe(false)
  })
})
