import { createReadStream, existsSync, statSync } from "node:fs"
import { join } from "node:path"
import { Readable } from "node:stream"
import { type NextRequest, NextResponse } from "next/server"

const SAFE_FILENAME_RE = /^[0-9a-z-]+\.(mp4|vtt|jpg)$/
const BYTE_RANGE_RE = /^bytes=(\d*)-(\d*)$/

const MIME_BY_EXT: Record<string, string> = {
  mp4: "video/mp4",
  vtt: "text/vtt; charset=utf-8",
  jpg: "image/jpeg",
}

function resolveVideosDir(): string {
  const candidates = [
    join(process.cwd(), "public", "onboarding-videos"),
    join(process.cwd(), "apps", "builder", "public", "onboarding-videos"),
  ]
  for (const dir of candidates) {
    if (existsSync(dir)) {
      return dir
    }
  }
  return candidates[0]
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ filename: string }> },
) {
  const { filename } = await context.params
  if (!SAFE_FILENAME_RE.test(filename)) {
    return NextResponse.json({ error: "not_found" }, { status: 404 })
  }

  const ext = filename.split(".").pop() ?? ""
  const contentType = MIME_BY_EXT[ext] ?? "application/octet-stream"
  const filePath = join(resolveVideosDir(), filename)

  if (!existsSync(filePath)) {
    return NextResponse.json({ error: "not_found" }, { status: 404 })
  }

  const stat = statSync(filePath)
  const fileSize = stat.size
  const baseHeaders: Record<string, string> = {
    "Accept-Ranges": "bytes",
    "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
    "Content-Type": contentType,
    "X-Content-Type-Options": "nosniff",
  }

  const rangeHeader = request.headers.get("range")
  if (rangeHeader && ext === "mp4") {
    const match = rangeHeader.match(BYTE_RANGE_RE)
    if (!match) {
      return new NextResponse(null, {
        status: 416,
        headers: {
          ...baseHeaders,
          "Content-Range": `bytes */${fileSize}`,
        },
      })
    }

    const start = match[1] ? Number.parseInt(match[1], 10) : 0
    const end = match[2]
      ? Math.min(Number.parseInt(match[2], 10), fileSize - 1)
      : fileSize - 1

    if (
      Number.isNaN(start) ||
      Number.isNaN(end) ||
      start < 0 ||
      start >= fileSize ||
      end < start
    ) {
      return new NextResponse(null, {
        status: 416,
        headers: {
          ...baseHeaders,
          "Content-Range": `bytes */${fileSize}`,
        },
      })
    }

    const chunkSize = end - start + 1
    const nodeStream = createReadStream(filePath, { start, end })
    const webStream = Readable.toWeb(nodeStream) as ReadableStream

    return new NextResponse(webStream, {
      status: 206,
      headers: {
        ...baseHeaders,
        "Content-Length": String(chunkSize),
        "Content-Range": `bytes ${start}-${end}/${fileSize}`,
      },
    })
  }

  const nodeStream = createReadStream(filePath)
  const webStream = Readable.toWeb(nodeStream) as ReadableStream
  return new NextResponse(webStream, {
    status: 200,
    headers: {
      ...baseHeaders,
      "Content-Length": String(fileSize),
    },
  })
}
