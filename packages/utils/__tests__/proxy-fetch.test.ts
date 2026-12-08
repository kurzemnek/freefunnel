// @vitest-environment node

import http from "node:http"
import net from "node:net"
import { afterAll, beforeAll, describe, expect, test } from "vitest"
import {
  createProxiedFetch,
  MAX_PROXIED_RESPONSE_BYTES,
} from "../src/proxy-fetch"

describe("createProxiedFetch", () => {
  let originServer: http.Server
  let originPort = 0
  let connectProxy: http.Server
  let connectPort = 0
  let socksServer: net.Server
  let socksPort = 0

  beforeAll(async () => {
    originServer = http.createServer(async (req, res) => {
      if (req.url === "/oversized") {
        res.writeHead(200, { "content-type": "application/octet-stream" })
        const oneMiB = Buffer.alloc(1024 * 1024, 0x61)
        let sent = 0
        const writeMore = () => {
          while (sent <= MAX_PROXIED_RESPONSE_BYTES && !res.destroyed) {
            sent += oneMiB.length
            if (!res.write(oneMiB)) {
              res.once("drain", writeMore)
              return
            }
          }
          if (!res.destroyed) {
            res.end()
          }
        }
        writeMore()
        return
      }

      const chunks: Buffer[] = []
      for await (const c of req) {
        chunks.push(c as Buffer)
      }
      res.writeHead(200, { "content-type": "application/json" })
      res.end(
        JSON.stringify({
          method: req.method,
          url: req.url,
          contentType: req.headers["content-type"] ?? null,
          bodySize: Buffer.concat(chunks).length,
        }),
      )
    })
    await new Promise<void>((resolve) =>
      originServer.listen(0, "127.0.0.1", () => resolve()),
    )
    originPort = (originServer.address() as net.AddressInfo).port

    connectProxy = http.createServer()
    connectProxy.on("connect", (req, clientSocket, head) => {
      const [host, portStr] = (req.url ?? "").split(":")
      const upstream = net.connect(Number(portStr), host, () => {
        clientSocket.write("HTTP/1.1 200 Connection Established\r\n\r\n")
        if (head.length > 0) {
          upstream.write(head)
        }
        upstream.pipe(clientSocket)
        clientSocket.pipe(upstream)
      })
      upstream.on("error", () => clientSocket.destroy())
      clientSocket.on("error", () => upstream.destroy())
    })
    await new Promise<void>((resolve) =>
      connectProxy.listen(0, "127.0.0.1", () => resolve()),
    )
    connectPort = (connectProxy.address() as net.AddressInfo).port

    socksServer = net.createServer((client) => {
      let stage = 0
      client.on("data", (buf) => {
        if (stage === 0) {
          stage = 1
          client.write(Buffer.from([0x05, 0x00]))
          return
        }
        if (stage === 1) {
          stage = 2
          const domainLen = buf[4]
          const host = buf.subarray(5, 5 + domainLen).toString("utf8")
          const port = buf.readUInt16BE(5 + domainLen)
          const upstream = net.connect(port, host, () => {
            client.write(
              Buffer.from([0x05, 0x00, 0x00, 0x01, 127, 0, 0, 1, 0, 0]),
            )
            upstream.pipe(client)
            client.pipe(upstream)
          })
          upstream.on("error", () => client.destroy())
          client.on("error", () => upstream.destroy())
        }
      })
    })
    await new Promise<void>((resolve) =>
      socksServer.listen(0, "127.0.0.1", () => resolve()),
    )
    socksPort = (socksServer.address() as net.AddressInfo).port
  })

  afterAll(() => {
    originServer.close()
    connectProxy.close()
    socksServer.close()
  })

  test("tunnels JSON and multipart FormData over HTTP CONNECT proxy", async () => {
    const proxiedFetch = createProxiedFetch({
      proxyUrl: `http://127.0.0.1:${connectPort}`,
    })
    const form = new FormData()
    form.set("chat_id", "42")
    form.set("photo", new Blob([new Uint8Array([1, 2, 3, 4])]), "card.jpg")
    const res = await proxiedFetch(`http://127.0.0.1:${originPort}/sendPhoto`, {
      method: "POST",
      body: form,
    })
    const json = (await res.json()) as {
      method: string
      url: string
      contentType: string
      bodySize: number
    }
    expect(res.status).toBe(200)
    expect(json.method).toBe("POST")
    expect(json.url).toBe("/sendPhoto")
    expect(json.contentType).toContain("multipart/form-data")
    expect(json.bodySize).toBeGreaterThan(20)
  })

  test("tunnels POST requests over SOCKS5 proxy", async () => {
    const proxiedFetch = createProxiedFetch({
      proxyUrl: `socks5h://127.0.0.1:${socksPort}`,
    })
    const res = await proxiedFetch(
      `http://127.0.0.1:${originPort}/sendMessage`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: "привет" }),
      },
    )
    const json = (await res.json()) as { method: string; url: string }
    expect(res.status).toBe(200)
    expect(json.url).toBe("/sendMessage")
  })

  test("rejects SOCKS5 credentials or hostname exceeding 255 bytes", async () => {
    const longUser = "u".repeat(256)
    const longPass = "p".repeat(256)
    const longHost = `${"a".repeat(60)}.${"b".repeat(60)}.${"c".repeat(60)}.${"d".repeat(60)}.${"e".repeat(20)}.example`

    const fetchLongUser = createProxiedFetch({
      proxyUrl: `socks5h://${longUser}:secret@127.0.0.1:${socksPort}`,
    })
    await expect(
      fetchLongUser(`http://127.0.0.1:${originPort}/sendMessage`),
    ).rejects.toThrow("SOCKS5 username exceeds 255 bytes")

    const fetchLongPass = createProxiedFetch({
      proxyUrl: `socks5h://user:${longPass}@127.0.0.1:${socksPort}`,
    })
    await expect(
      fetchLongPass(`http://127.0.0.1:${originPort}/sendMessage`),
    ).rejects.toThrow("SOCKS5 password exceeds 255 bytes")

    const fetchLongHost = createProxiedFetch({
      proxyUrl: `socks5h://127.0.0.1:${socksPort}`,
    })
    await expect(fetchLongHost(`http://${longHost}/test`)).rejects.toThrow(
      "SOCKS5 target hostname exceeds 255 bytes",
    )
  })

  test("destroys tunnel socket when TLS handshake stalls or fails", async () => {
    let stalledClosed = false
    const stalledConnectProxy = http.createServer()
    stalledConnectProxy.on("connect", (_req, clientSocket) => {
      clientSocket.resume()
      clientSocket.on("end", () => {
        stalledClosed = true
        clientSocket.end()
      })
      clientSocket.on("close", () => {
        stalledClosed = true
      })
      clientSocket.on("error", () => {
        stalledClosed = true
      })
      clientSocket.write("HTTP/1.1 200 Connection Established\r\n\r\n")
      // Intentionally never respond to TLS ClientHello
    })
    await new Promise<void>((resolve) =>
      stalledConnectProxy.listen(0, "127.0.0.1", () => resolve()),
    )
    const stalledPort = (stalledConnectProxy.address() as net.AddressInfo).port

    let errorClosed = false
    const corruptTlsProxy = http.createServer()
    corruptTlsProxy.on("connect", (_req, clientSocket) => {
      clientSocket.resume()
      clientSocket.on("end", () => {
        errorClosed = true
        clientSocket.end()
      })
      clientSocket.on("close", () => {
        errorClosed = true
      })
      clientSocket.on("error", () => {
        errorClosed = true
      })
      clientSocket.write("HTTP/1.1 200 Connection Established\r\n\r\n")
      clientSocket.write("NOT_A_VALID_TLS_RECORD\r\n")
    })
    await new Promise<void>((resolve) =>
      corruptTlsProxy.listen(0, "127.0.0.1", () => resolve()),
    )
    const corruptPort = (corruptTlsProxy.address() as net.AddressInfo).port

    try {
      const stalledFetch = createProxiedFetch({
        proxyUrl: `http://127.0.0.1:${stalledPort}`,
        timeoutMs: 120,
      })
      await expect(stalledFetch("https://example.com/")).rejects.toThrow(
        "TLS handshake over proxy timed out",
      )

      const corruptFetch = createProxiedFetch({
        proxyUrl: `http://127.0.0.1:${corruptPort}`,
        timeoutMs: 2000,
      })
      await expect(corruptFetch("https://example.com/")).rejects.toThrow()

      await new Promise((resolve) => setTimeout(resolve, 40))
      expect(stalledClosed).toBe(true)
      expect(errorClosed).toBe(true)
    } finally {
      stalledConnectProxy.close()
      corruptTlsProxy.close()
    }
  })

  test("rejects buffered response body exceeding 25 MiB", async () => {
    const proxiedFetch = createProxiedFetch({
      proxyUrl: `http://127.0.0.1:${connectPort}`,
    })
    await expect(
      proxiedFetch(`http://127.0.0.1:${originPort}/oversized`),
    ).rejects.toThrow(
      `Proxied response exceeded maximum size of ${MAX_PROXIED_RESPONSE_BYTES} bytes`,
    )
  })
})
