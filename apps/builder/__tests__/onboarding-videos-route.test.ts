import { NextRequest } from "next/server"
import { describe, expect, test } from "vitest"
import { GET } from "@/app/api/onboarding-videos/[filename]/route"

const EXPECTED_RANGE_RE = /^bytes 0-1023\/\d+$/

describe("GET /api/onboarding-videos/[filename]", () => {
  test("rejects traversal and unsupported extensions with 404", async () => {
    const badNames = [
      "../package.json",
      "01-quickstart-overview.exe",
      "UPPERCASE.mp4",
      "nested/file.mp4",
    ]

    for (const filename of badNames) {
      const req = new NextRequest(
        `https://bot.company.ru/api/onboarding-videos/${encodeURIComponent(filename)}`,
      )
      const res = await GET(req, { params: Promise.resolve({ filename }) })
      expect(res.status).toBe(404)
    }
  })

  test("returns 404 when valid filename does not exist on disk", async () => {
    const req = new NextRequest(
      "https://bot.company.ru/api/onboarding-videos/99-nonexistent-video.mp4",
    )
    const res = await GET(req, {
      params: Promise.resolve({ filename: "99-nonexistent-video.mp4" }),
    })
    expect(res.status).toBe(404)
  })

  test("serves real onboarding MP4 with HTTP 206 byte-range support and WebVTT captions", async () => {
    const rangeReq = new NextRequest(
      "https://bot.company.ru/api/onboarding-videos/01-quickstart-overview.mp4",
      { headers: { range: "bytes=0-1023" } },
    )
    const rangeRes = await GET(rangeReq, {
      params: Promise.resolve({ filename: "01-quickstart-overview.mp4" }),
    })
    expect(rangeRes.status).toBe(206)
    expect(rangeRes.headers.get("content-type")).toBe("video/mp4")
    expect(rangeRes.headers.get("accept-ranges")).toBe("bytes")
    expect(rangeRes.headers.get("content-range")).toMatch(EXPECTED_RANGE_RE)
    const chunk = await rangeRes.arrayBuffer()
    expect(chunk.byteLength).toBe(1024)

    const vttReq = new NextRequest(
      "https://bot.company.ru/api/onboarding-videos/08-mcp-claude-cursor-codex.vtt",
    )
    const vttRes = await GET(vttReq, {
      params: Promise.resolve({ filename: "08-mcp-claude-cursor-codex.vtt" }),
    })
    expect(vttRes.status).toBe(200)
    expect(vttRes.headers.get("content-type")).toContain("text/vtt")
    const vttText = await vttRes.text()
    expect(vttText).toContain("WEBVTT")
  })
})
