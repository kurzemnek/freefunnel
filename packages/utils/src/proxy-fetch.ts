import type http from "node:http"
import type https from "node:https"
import type net from "node:net"
import type tls from "node:tls"

export const MAX_PROXIED_RESPONSE_BYTES = 25 * 1024 * 1024
const MAX_SOCKS5_FIELD_BYTES = 255

function loadNodeNetBins(): {
  httpRequest: typeof http.request
  httpsRequest: typeof https.request
  net: typeof net
  tls: typeof tls
} | null {
  const getMod = (
    globalThis.process as unknown as {
      getBuiltinModule?: (id: string) => unknown
    }
  )?.getBuiltinModule
  if (typeof getMod !== "function") {
    return null
  }
  const httpMod = getMod("node:http") as typeof http
  const httpsMod = getMod("node:https") as typeof https
  const netMod = getMod("node:net") as typeof net
  const tlsMod = getMod("node:tls") as typeof tls
  return {
    httpRequest: httpMod.request,
    httpsRequest: httpsMod.request,
    net: netMod,
    tls: tlsMod,
  }
}

const SOCKS5_VERSION = 0x05
const SOCKS5_AUTH_NONE = 0x00
const SOCKS5_AUTH_USERPASS = 0x02
const SOCKS5_CMD_CONNECT = 0x01
const SOCKS5_ATYP_IPV4 = 0x01
const SOCKS5_ATYP_DOMAIN = 0x03
const SOCKS5_ATYP_IPV6 = 0x04

function readExactBytes(socket: net.Socket, count: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    let chunks = Buffer.alloc(0)
    const tryDrain = () => {
      while (chunks.length < count) {
        const piece = socket.read() as Buffer | null
        if (!piece || piece.length === 0) {
          return
        }
        chunks = Buffer.concat([chunks, piece])
      }
      cleanup()
      const exact = chunks.subarray(0, count)
      const rest = chunks.subarray(count)
      if (rest.length > 0) {
        socket.unshift(rest)
      }
      resolve(exact)
    }
    const onError = (err: Error) => {
      cleanup()
      reject(err)
    }
    const onClose = () => {
      cleanup()
      reject(new Error("Proxy socket closed before handshake completed"))
    }
    const cleanup = () => {
      socket.off("readable", tryDrain)
      socket.off("error", onError)
      socket.off("close", onClose)
    }
    socket.on("readable", tryDrain)
    socket.on("error", onError)
    socket.on("close", onClose)
    tryDrain()
  })
}

type NodeNetBins = NonNullable<ReturnType<typeof loadNodeNetBins>>

async function openSocks5Tunnel(
  bins: NodeNetBins,
  proxy: URL,
  targetHost: string,
  targetPort: number,
  timeoutMs: number,
): Promise<net.Socket> {
  const userBuf = Buffer.from(decodeURIComponent(proxy.username), "utf8")
  const passBuf = Buffer.from(decodeURIComponent(proxy.password), "utf8")
  const hostBytes = Buffer.from(targetHost, "utf8")

  if (userBuf.length > MAX_SOCKS5_FIELD_BYTES) {
    throw new Error("SOCKS5 username exceeds 255 bytes")
  }
  if (passBuf.length > MAX_SOCKS5_FIELD_BYTES) {
    throw new Error("SOCKS5 password exceeds 255 bytes")
  }
  if (hostBytes.length === 0 || hostBytes.length > MAX_SOCKS5_FIELD_BYTES) {
    throw new Error("SOCKS5 target hostname exceeds 255 bytes")
  }

  const proxyPort = Number(proxy.port || 1080)
  const socket = bins.net.connect({ host: proxy.hostname, port: proxyPort })
  socket.setTimeout(timeoutMs, () => {
    socket.destroy(new Error("SOCKS5 proxy connection timed out"))
  })

  await new Promise<void>((resolve, reject) => {
    socket.once("connect", () => resolve())
    socket.once("error", reject)
  })

  const hasAuth = userBuf.length > 0 || passBuf.length > 0
  const methods = hasAuth
    ? Buffer.from([SOCKS5_VERSION, 2, SOCKS5_AUTH_NONE, SOCKS5_AUTH_USERPASS])
    : Buffer.from([SOCKS5_VERSION, 1, SOCKS5_AUTH_NONE])
  socket.write(methods)

  const greeting = await readExactBytes(socket, 2)
  if (greeting[0] !== SOCKS5_VERSION) {
    socket.destroy()
    throw new Error("Invalid SOCKS5 proxy version")
  }
  if (greeting[1] === SOCKS5_AUTH_USERPASS) {
    if (
      userBuf.length > MAX_SOCKS5_FIELD_BYTES ||
      passBuf.length > MAX_SOCKS5_FIELD_BYTES
    ) {
      socket.destroy()
      throw new Error("SOCKS5 credentials exceed 255 bytes")
    }
    const authFrame = Buffer.concat([
      Buffer.from([0x01, userBuf.length]),
      userBuf,
      Buffer.from([passBuf.length]),
      passBuf,
    ])
    socket.write(authFrame)
    const authReply = await readExactBytes(socket, 2)
    if (authReply[1] !== 0x00) {
      socket.destroy()
      throw new Error("SOCKS5 proxy authentication failed")
    }
  } else if (greeting[1] !== SOCKS5_AUTH_NONE) {
    socket.destroy()
    throw new Error("SOCKS5 proxy rejected authentication methods")
  }

  if (hostBytes.length === 0 || hostBytes.length > MAX_SOCKS5_FIELD_BYTES) {
    socket.destroy()
    throw new Error("SOCKS5 target hostname exceeds 255 bytes")
  }
  const portBytes = Buffer.alloc(2)
  portBytes.writeUInt16BE(targetPort, 0)
  const connectReq = Buffer.concat([
    Buffer.from([
      SOCKS5_VERSION,
      SOCKS5_CMD_CONNECT,
      0x00,
      SOCKS5_ATYP_DOMAIN,
      hostBytes.length,
    ]),
    hostBytes,
    portBytes,
  ])
  socket.write(connectReq)

  const replyHead = await readExactBytes(socket, 4)
  if (replyHead[1] !== 0x00) {
    socket.destroy()
    throw new Error(`SOCKS5 CONNECT failed with code ${replyHead[1]}`)
  }

  const atyp = replyHead[3]
  if (atyp === SOCKS5_ATYP_IPV4) {
    await readExactBytes(socket, 4 + 2)
  } else if (atyp === SOCKS5_ATYP_IPV6) {
    await readExactBytes(socket, 16 + 2)
  } else if (atyp === SOCKS5_ATYP_DOMAIN) {
    const lenBuf = await readExactBytes(socket, 1)
    await readExactBytes(socket, lenBuf[0] + 2)
  } else {
    socket.destroy()
    throw new Error("Unsupported SOCKS5 address type in reply")
  }

  return socket
}

function openHttpConnectTunnel(
  bins: NodeNetBins,
  proxy: URL,
  targetHost: string,
  targetPort: number,
  timeoutMs: number,
): Promise<net.Socket> {
  return new Promise((resolve, reject) => {
    const isHttpsProxy = proxy.protocol === "https:"
    const requester = isHttpsProxy ? bins.httpsRequest : bins.httpRequest
    const headers: Record<string, string> = {
      Host: `${targetHost}:${targetPort}`,
    }
    if (proxy.username || proxy.password) {
      const credentials = `${decodeURIComponent(proxy.username)}:${decodeURIComponent(proxy.password)}`
      headers["Proxy-Authorization"] =
        `Basic ${Buffer.from(credentials, "utf8").toString("base64")}`
    }

    const req = requester({
      host: proxy.hostname,
      port: Number(proxy.port || (isHttpsProxy ? 443 : 8080)),
      method: "CONNECT",
      path: `${targetHost}:${targetPort}`,
      headers,
      timeout: timeoutMs,
    })

    req.once("connect", (res, socket, head) => {
      if (res.statusCode !== 200) {
        socket.destroy()
        reject(
          new Error(
            `HTTP CONNECT proxy returned status ${res.statusCode ?? "unknown"}`,
          ),
        )
        return
      }
      if (head.length > 0) {
        socket.unshift(head)
      }
      resolve(socket)
    })
    req.once("timeout", () => {
      req.destroy(new Error("HTTP CONNECT proxy timed out"))
    })
    req.once("error", reject)
    req.end()
  })
}

async function serializeInitBody(
  body: RequestInit["body"],
  headers: Headers,
): Promise<Buffer | undefined> {
  if (body == null) {
    return
  }
  if (typeof body === "string") {
    return Buffer.from(body, "utf8")
  }
  if (body instanceof Uint8Array) {
    return Buffer.from(body)
  }
  if (body instanceof ArrayBuffer) {
    return Buffer.from(body)
  }
  const req = new Request("http://localhost/", {
    method: "POST",
    body,
    headers,
  })
  const contentType = req.headers.get("content-type")
  if (contentType && !headers.has("content-type")) {
    headers.set("content-type", contentType)
  }
  const ab = await req.arrayBuffer()
  return Buffer.from(ab)
}

export function createProxiedFetch(options?: {
  proxyUrl?: string | null
  timeoutMs?: number
  maxResponseBytes?: number
}): typeof fetch {
  const rawProxy = options?.proxyUrl?.trim()
  if (!rawProxy) {
    return globalThis.fetch
  }

  const proxy = new URL(rawProxy)
  const protocol = proxy.protocol.toLowerCase()
  if (
    protocol !== "http:" &&
    protocol !== "https:" &&
    protocol !== "socks5:" &&
    protocol !== "socks5h:"
  ) {
    throw new Error(`Unsupported proxy protocol: ${proxy.protocol}`)
  }
  const timeoutMs = options?.timeoutMs ?? 30_000
  const maxResponseBytes =
    options?.maxResponseBytes ?? MAX_PROXIED_RESPONSE_BYTES

  return async (
    input: Parameters<typeof fetch>[0],
    init?: Parameters<typeof fetch>[1],
  ) => {
    const baseReq = input instanceof Request ? input : undefined
    const targetUrl = new URL(
      typeof input === "string" || input instanceof URL
        ? input.toString()
        : input.url,
    )
    const method = init?.method ?? baseReq?.method ?? "GET"
    const headers = new Headers(baseReq?.headers)
    if (init?.headers) {
      const override = new Headers(init.headers)
      override.forEach((value, key) => {
        headers.set(key, value)
      })
    }

    let bodySource: BodyInit | ArrayBuffer | null | undefined = init?.body
    if (
      bodySource === undefined &&
      baseReq &&
      method !== "GET" &&
      method !== "HEAD"
    ) {
      bodySource = await baseReq.arrayBuffer()
    }
    const bodyBuffer = await serializeInitBody(bodySource, headers)
    if (bodyBuffer && !headers.has("content-length")) {
      headers.set("content-length", String(bodyBuffer.byteLength))
    }

    const bins = loadNodeNetBins()
    if (!bins) {
      return globalThis.fetch(input, init)
    }

    const isTargetHttps = targetUrl.protocol === "https:"
    const targetPort = Number(targetUrl.port || (isTargetHttps ? 443 : 80))

    const rawSocket =
      protocol === "socks5:" || protocol === "socks5h:"
        ? await openSocks5Tunnel(
            bins,
            proxy,
            targetUrl.hostname,
            targetPort,
            timeoutMs,
          )
        : await openHttpConnectTunnel(
            bins,
            proxy,
            targetUrl.hostname,
            targetPort,
            timeoutMs,
          )

    const transportSocket: net.Socket = isTargetHttps
      ? await new Promise<tls.TLSSocket>((resolve, reject) => {
          let settled = false
          const tlsSocket = bins.tls.connect({
            socket: rawSocket,
            servername: targetUrl.hostname,
            rejectUnauthorized: true,
          })
          const absorbLateError = () => undefined
          const handshakeTimer = setTimeout(() => {
            if (settled) {
              return
            }
            settled = true
            tlsSocket.on("error", absorbLateError)
            rawSocket.on("error", absorbLateError)
            tlsSocket.destroy()
            rawSocket.destroy()
            reject(new Error("TLS handshake over proxy timed out"))
          }, timeoutMs)

          tlsSocket.once("secureConnect", () => {
            if (settled) {
              return
            }
            settled = true
            clearTimeout(handshakeTimer)
            resolve(tlsSocket)
          })
          tlsSocket.once("error", (err) => {
            if (settled) {
              return
            }
            settled = true
            clearTimeout(handshakeTimer)
            tlsSocket.on("error", absorbLateError)
            rawSocket.on("error", absorbLateError)
            tlsSocket.destroy()
            rawSocket.destroy()
            reject(err)
          })
        })
      : rawSocket

    return await new Promise<Response>((resolve, reject) => {
      let settled = false
      const safeResolve = (res: Response) => {
        if (settled) {
          return
        }
        settled = true
        resolve(res)
      }
      const safeReject = (err: Error) => {
        if (settled) {
          return
        }
        settled = true
        transportSocket.destroy()
        rawSocket.destroy()
        reject(err)
      }

      const headerObj: Record<string, string> = { connection: "close" }
      headers.forEach((value, key) => {
        headerObj[key] = value
      })

      const requester = isTargetHttps ? bins.httpsRequest : bins.httpRequest
      const req = requester(
        {
          host: targetUrl.hostname,
          port: targetPort,
          path: `${targetUrl.pathname}${targetUrl.search}`,
          method,
          headers: headerObj,
          createConnection: () => transportSocket,
          agent: false,
          timeout: timeoutMs,
        },
        (res) => {
          const contentLengthHeader = res.headers["content-length"]
          const advertisedLength = contentLengthHeader
            ? Number.parseInt(
                Array.isArray(contentLengthHeader)
                  ? contentLengthHeader[0]
                  : contentLengthHeader,
                10,
              )
            : Number.NaN
          if (
            Number.isFinite(advertisedLength) &&
            advertisedLength > maxResponseBytes
          ) {
            res.destroy()
            safeReject(
              new Error(
                `Proxied response exceeded maximum size of ${maxResponseBytes} bytes`,
              ),
            )
            return
          }

          const chunks: Buffer[] = []
          let totalBytes = 0
          res.on("data", (chunk: Buffer) => {
            totalBytes += chunk.length
            if (totalBytes > maxResponseBytes) {
              res.destroy()
              safeReject(
                new Error(
                  `Proxied response exceeded maximum size of ${maxResponseBytes} bytes`,
                ),
              )
              return
            }
            chunks.push(chunk)
          })
          res.on("end", () => {
            if (settled) {
              return
            }
            const responseHeaders = new Headers()
            for (const [key, val] of Object.entries(res.headers)) {
              if (Array.isArray(val)) {
                for (const item of val) {
                  responseHeaders.append(key, item)
                }
              } else if (typeof val === "string") {
                responseHeaders.set(key, val)
              }
            }
            const status = res.statusCode ?? 200
            const payload =
              status === 204 || status === 304 ? null : Buffer.concat(chunks)
            safeResolve(
              new Response(payload, {
                status,
                statusText: res.statusMessage ?? "",
                headers: responseHeaders,
              }),
            )
          })
          res.on("error", safeReject)
        },
      )

      if (init?.signal) {
        if (init.signal.aborted) {
          req.destroy(new Error("Request aborted"))
          safeReject(new Error("Request aborted"))
          return
        }
        init.signal.addEventListener(
          "abort",
          () => {
            req.destroy(new Error("Request aborted"))
            safeReject(new Error("Request aborted"))
          },
          { once: true },
        )
      }

      req.once("timeout", () => {
        const timeoutErr = new Error("Proxied HTTP request timed out")
        req.destroy(timeoutErr)
        safeReject(timeoutErr)
      })
      req.once("error", safeReject)
      if (bodyBuffer) {
        req.write(bodyBuffer)
      }
      req.end()
    })
  }
}
