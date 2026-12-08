import { AI_FILE_MAX_UPLOAD_BYTES } from "@chatbotx.io/business"
import { aiEmbeddingStatuses } from "@chatbotx.io/database/partials"
import { z } from "zod"
import { aiFileResource } from "./index"

export const publicAIFileResource = aiFileResource.extend({
  url: z.string(),
  chunksCount: z.number(),
  processingStatus: aiEmbeddingStatuses,
})

export const createAIFilePublicRequest = z
  .object({
    name: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .optional()
      .describe(
        "Display name for the knowledge-base file (defaults to 'knowledge-base.md' when uploading plain text content).",
      ),
    file: z
      .instanceof(File)
      .refine((file) => file.size <= AI_FILE_MAX_UPLOAD_BYTES, {
        message: "Max file size is 100MB.",
      })
      .optional()
      .describe(
        "Multipart file upload, up to 100MB. Provide one of file, url, or content.",
      ),
    url: z
      .url()
      .optional()
      .describe(
        "URL the server downloads and stores, up to 100MB. Provide one of file, url, or content.",
      ),
    content: z
      .string()
      .trim()
      .min(1)
      .max(2_000_000)
      .optional()
      .describe(
        "Plain Markdown or UTF-8 text content indexed directly into the RAG knowledge base (ideal for JSON MCP tool calls). Provide one of file, url, or content.",
      ),
  })
  .superRefine((value, ctx) => {
    const provided = [value.file, value.url, value.content].filter(
      (item) => item !== undefined,
    )
    if (provided.length > 1) {
      ctx.addIssue({
        code: "custom",
        message: "Provide only one of 'file', 'url', or 'content'.",
      })
    } else if (provided.length === 0) {
      ctx.addIssue({
        code: "custom",
        message: "Provide one of 'file', 'url', or 'content'.",
      })
    }
  })
export type CreateAIFilePublicRequest = z.infer<
  typeof createAIFilePublicRequest
>
