import { createHash, randomUUID, timingSafeEqual } from "node:crypto"
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http"
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js"
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js"
import { isInitializeRequest } from "@modelcontextprotocol/sdk/types.js"
import { env } from "../env"
import type { CreateMcpServerOptions } from "./create-mcp-server"

export type SessionAuthRecord = {
  readonly apiKey: string
  readonly tokenHash: Buffer
  lastActiveAtMs: number
}

type SseSession = SessionAuthRecord & {
  server: McpServer
  transport: StreamableHTTPServerTransport
}

type LegacySseSession = SessionAuthRecord & {
  server: McpServer
  transport: SSEServerTransport
}

type CreateMcpServerFn = (options?: CreateMcpServerOptions) => McpServer

type ResolvedSession =
  | { kind: "streamable"; session: SseSession }
  | { kind: "legacy"; session: LegacySseSession }

const sseSessions = new Map<string, SseSession>()
const legacySseSessions = new Map<string, LegacySseSession>()

export const MAX_BODY_BYTES = 1024 * 1024
export const MAX_ACTIVE_SESSIONS = 256
export const SESSION_IDLE_TTL_MS = 30 * 60 * 1000

class PayloadTooLargeError extends Error {}

export function hashBearerToken(token: string): Buffer {
  return createHash("sha256").update(token, "utf8").digest()
}

export function verifySessionToken(
  presentedToken: string | undefined,
  expectedTokenHash: Buffer,
): boolean {
  const trimmed = presentedToken?.trim()
  if (!trimmed) {
    return false
  }
  const presentedHash = hashBearerToken(trimmed)
  if (presentedHash.byteLength !== expectedTokenHash.byteLength) {
    return false
  }
  return timingSafeEqual(presentedHash, expectedTokenHash)
}

export function pruneIdleSessions(nowMs = Date.now()): void {
  for (const [sessionId, session] of sseSessions.entries()) {
    if (nowMs - session.lastActiveAtMs > SESSION_IDLE_TTL_MS) {
      sseSessions.delete(sessionId)
      session.transport.close().catch(() => undefined)
    }
  }
  for (const [sessionId, session] of legacySseSessions.entries()) {
    if (nowMs - session.lastActiveAtMs > SESSION_IDLE_TTL_MS) {
      legacySseSessions.delete(sessionId)
      session.transport.close().catch(() => undefined)
    }
  }
}

export function getActiveSessionCount(): number {
  return sseSessions.size + legacySseSessions.size
}

export function clearSessionsForTests(): void {
  sseSessions.clear()
  legacySseSessions.clear()
}

const resolveSession = (
  sessionId: string,
  nowMs = Date.now(),
): ResolvedSession | undefined => {
  pruneIdleSessions(nowMs)

  const streamableSession = sseSessions.get(sessionId)
  if (streamableSession) {
    return { kind: "streamable", session: streamableSession }
  }

  const legacySession = legacySseSessions.get(sessionId)
  if (legacySession) {
    return { kind: "legacy", session: legacySession }
  }
}

const apiTokenHeaderNames = ["x-workspace-token", "x-chatbo-token"] as const

export const resolveHeaderValue = (
  value: string | string[] | undefined,
): string => {
  if (typeof value === "string") {
    return value.trim()
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      const trimmed = item.trim()
      if (trimmed.length > 0) {
        return trimmed
      }
    }
  }

  return ""
}

export const getApiTokenFromRequest = (
  req: IncomingMessage,
): string | undefined => {
  const url = new URL(req.url ?? "", "http://localhost")
  const urlToken = (
    url.searchParams.get("workspace_token") ?? url.searchParams.get("token")
  )?.trim()
  if (urlToken) {
    return urlToken
  }

  for (const headerName of apiTokenHeaderNames) {
    const token = resolveHeaderValue(req.headers[headerName])
    if (token.length > 0) {
      return token
    }
  }

  const authHeader = resolveHeaderValue(req.headers.authorization)
  if (authHeader.toLowerCase().startsWith("bearer ")) {
    const bearerToken = authHeader.slice(7).trim()
    if (bearerToken.length > 0) {
      return bearerToken
    }
  }
}

export const resolveEffectiveRequestToken = (req: IncomingMessage): string =>
  (getApiTokenFromRequest(req) || env.CHATBOTX_API_KEY).trim()

export const makeSessionAuthRecord = (
  req: IncomingMessage,
  nowMs = Date.now(),
): SessionAuthRecord | null => {
  const apiKey = resolveEffectiveRequestToken(req)
  if (!apiKey) {
    return null
  }
  return {
    apiKey,
    tokenHash: hashBearerToken(apiKey),
    lastActiveAtMs: nowMs,
  }
}

const enableCors = (res: ServerResponse): void => {
  const corsOrigin = env.CHATBOTX_MCP_CORS_ORIGIN.trim()
  if (!corsOrigin) {
    return
  }
  res.setHeader("Access-Control-Allow-Origin", corsOrigin)
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS")
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Authorization,Content-Type,mcp-session-id,x-workspace-token,x-chatbo-token",
  )
}

const parseRequestBody = async (req: IncomingMessage): Promise<unknown> => {
  const contentLength = Number(
    resolveHeaderValue(req.headers["content-length"]),
  )
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    throw new PayloadTooLargeError()
  }

  const chunks: Buffer[] = []
  let bodyBytes = 0
  for await (const chunk of req) {
    const buffer = typeof chunk === "string" ? Buffer.from(chunk) : chunk
    bodyBytes += buffer.byteLength
    if (bodyBytes > MAX_BODY_BYTES) {
      throw new PayloadTooLargeError()
    }
    chunks.push(buffer)
  }

  if (chunks.length === 0) {
    return
  }

  const rawBody = Buffer.concat(chunks).toString("utf8").trim()
  if (rawBody.length === 0) {
    return
  }

  return JSON.parse(rawBody) as unknown
}

const getSessionId = (req: IncomingMessage): string | null => {
  const url = new URL(req.url ?? "", "http://localhost")
  const headerSessionId = req.headers["mcp-session-id"]
  if (typeof headerSessionId === "string" && headerSessionId.length > 0) {
    return headerSessionId
  }

  return url.searchParams.get("sessionId")
}

const setSessionIdHeader = (req: IncomingMessage, sessionId: string): void => {
  req.headers["mcp-session-id"] = sessionId
}

const writePlainText = (
  res: ServerResponse,
  statusCode: number,
  message: string,
): void => {
  res.statusCode = statusCode
  res.setHeader("Content-Type", "text/plain; charset=utf-8")
  res.end(message)
}

const handleSseRequest = async (
  req: IncomingMessage,
  res: ServerResponse,
  createMcpServer: CreateMcpServerFn,
): Promise<void> => {
  if (req.method === "OPTIONS") {
    res.statusCode = 204
    res.end()
    return
  }

  if (req.method !== "GET") {
    writePlainText(res, 405, "Method Not Allowed")
    return
  }

  const nowMs = Date.now()
  pruneIdleSessions(nowMs)

  const sessionId = getSessionId(req)
  if (!sessionId) {
    const authRecord = makeSessionAuthRecord(req, nowMs)
    if (!authRecord) {
      writePlainText(res, 401, "Unauthorized: missing workspace token")
      return
    }
    if (getActiveSessionCount() >= MAX_ACTIVE_SESSIONS) {
      writePlainText(res, 503, "Too many active MCP sessions")
      return
    }

    const immutableApiKey = authRecord.apiKey
    const server = createMcpServer({
      getApiKey: () => immutableApiKey,
    })
    const transport = new SSEServerTransport(
      env.CHATBOTX_MCP_MESSAGES_PATH,
      res,
    )
    legacySseSessions.set(transport.sessionId, {
      ...authRecord,
      server,
      transport,
    })
    transport.onclose = () => {
      legacySseSessions.delete(transport.sessionId)
    }
    await server.connect(transport)
    return
  }

  const resolvedSession = resolveSession(sessionId, nowMs)
  if (resolvedSession?.kind !== "streamable") {
    writePlainText(res, 404, "Unknown sessionId")
    return
  }

  const { session } = resolvedSession
  const presented = getApiTokenFromRequest(req)
  if (
    presented !== undefined &&
    !verifySessionToken(presented, session.tokenHash)
  ) {
    writePlainText(res, 401, "Unauthorized: session token mismatch")
    return
  }

  session.lastActiveAtMs = nowMs
  setSessionIdHeader(req, sessionId)
  await session.transport.handleRequest(req, res)
}

const startStreamableSession = async (
  req: IncomingMessage,
  res: ServerResponse,
  parsedBody: unknown,
  createMcpServer: CreateMcpServerFn,
): Promise<void> => {
  const nowMs = Date.now()
  pruneIdleSessions(nowMs)

  const authRecord = makeSessionAuthRecord(req, nowMs)
  if (!authRecord) {
    writePlainText(res, 401, "Unauthorized: missing workspace token")
    return
  }
  if (getActiveSessionCount() >= MAX_ACTIVE_SESSIONS) {
    writePlainText(res, 503, "Too many active MCP sessions")
    return
  }

  const immutableApiKey = authRecord.apiKey
  const server = createMcpServer({
    getApiKey: () => immutableApiKey,
  })
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: () => randomUUID(),
    onsessioninitialized: (initializedSessionId) => {
      sseSessions.set(initializedSessionId, {
        ...authRecord,
        server,
        transport,
      })
    },
  })

  transport.onclose = () => {
    const activeSessionId = transport.sessionId
    if (activeSessionId) {
      sseSessions.delete(activeSessionId)
    }
  }

  await server.connect(transport)
  await transport.handleRequest(req, res, parsedBody)
}

const handleMessagesRequest = async (
  req: IncomingMessage,
  res: ServerResponse,
  createMcpServer: CreateMcpServerFn,
): Promise<void> => {
  if (req.method === "OPTIONS") {
    res.statusCode = 204
    res.end()
    return
  }

  if (req.method !== "POST") {
    writePlainText(res, 405, "Method Not Allowed")
    return
  }

  const sessionId = getSessionId(req)

  try {
    const parsedBody = await parseRequestBody(req)
    const nowMs = Date.now()

    if (sessionId) {
      const resolvedSession = resolveSession(sessionId, nowMs)
      if (!resolvedSession) {
        writePlainText(res, 404, "Unknown sessionId")
        return
      }

      const presented = resolveEffectiveRequestToken(req)
      if (!verifySessionToken(presented, resolvedSession.session.tokenHash)) {
        writePlainText(
          res,
          401,
          "Unauthorized: invalid or missing session token",
        )
        return
      }

      resolvedSession.session.lastActiveAtMs = nowMs

      if (resolvedSession.kind === "streamable") {
        setSessionIdHeader(req, sessionId)
        await resolvedSession.session.transport.handleRequest(
          req,
          res,
          parsedBody,
        )
        return
      }

      await resolvedSession.session.transport.handlePostMessage(
        req,
        res,
        parsedBody,
      )
      return
    }

    if (!isInitializeRequest(parsedBody)) {
      writePlainText(
        res,
        400,
        "Missing sessionId. First request must be initialize.",
      )
      return
    }

    await startStreamableSession(req, res, parsedBody, createMcpServer)
  } catch (error) {
    if (error instanceof SyntaxError) {
      writePlainText(res, 400, "Invalid JSON body")
      return
    }
    throw error
  }
}

export const createRequestListener =
  (createMcpServer: CreateMcpServerFn) =>
  async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    try {
      enableCors(res)

      const url = new URL(req.url ?? "", "http://localhost")
      if (url.pathname === env.CHATBOTX_MCP_SSE_PATH) {
        await handleSseRequest(req, res, createMcpServer)
        return
      }

      if (url.pathname === env.CHATBOTX_MCP_MESSAGES_PATH) {
        await handleMessagesRequest(req, res, createMcpServer)
        return
      }

      if (
        url.pathname === "/" ||
        url.pathname === "/mcp" ||
        url.pathname === "/mcp/health"
      ) {
        writePlainText(res, 200, "MCP SSE server is running")
        return
      }

      writePlainText(res, 404, "Not Found")
    } catch (error) {
      if (error instanceof PayloadTooLargeError) {
        writePlainText(res, 413, "Payload Too Large")
        return
      }

      console.error("MCP SSE request failed:", error)
      if (res.headersSent) {
        res.end()
        return
      }
      writePlainText(res, 500, "Internal Server Error")
    }
  }

export const runSseServer = async (
  createMcpServer: CreateMcpServerFn,
): Promise<void> => {
  const httpServer = createServer(createRequestListener(createMcpServer))
  const { promise: listening, resolve } = Promise.withResolvers<void>()
  httpServer.listen(env.CHATBOTX_MCP_PORT, env.CHATBOTX_MCP_HOST, resolve)
  await listening

  console.error(
    `MCP Server running on http://${env.CHATBOTX_MCP_HOST}:${env.CHATBOTX_MCP_PORT}${env.CHATBOTX_MCP_SSE_PATH}`,
  )
}
