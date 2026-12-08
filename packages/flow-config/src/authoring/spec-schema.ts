import { channelTypes } from "@chatbotx.io/utils/channel"
import { z } from "zod"
import { BUTTON_LABEL_MAX } from "../steps/button"
import { externalRequestMethods } from "../steps/external-request"
import { waitStepDelayUnits } from "../steps/wait"

const MAX_SPEC_BUTTONS = 3
const MAX_SPEC_TEXT_LENGTH = 4096
const MAX_COLLECT_INPUT_PROMPT_LENGTH = 255
const MAX_FLOW_NAME_LENGTH = 255
const HTTP_URL_PREFIX_RE = /^https?:\/\/\S+$/i

function isHttpOrHttpsUrl(value: string): boolean {
  const trimmed = value.trim()
  if (!HTTP_URL_PREFIX_RE.test(trimmed)) {
    return false
  }
  // Allow template variables like `https://api.example.ru/hook?phone={{phone}}`
  if (trimmed.includes("{{") && trimmed.includes("}}")) {
    return true
  }
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === "https:" || parsed.protocol === "http:"
  } catch {
    return false
  }
}

const specHttpUrlSchema = z
  .string()
  .trim()
  .min(1)
  .max(2000)
  .refine(isHttpOrHttpsUrl, {
    message: "Must be a valid https:// or http:// URL.",
  })

export const collectInputFormats = z.enum(["text", "phone", "email", "number"])
export type CollectInputFormat = z.infer<typeof collectInputFormats>

export type HttpRequestHeaderPair = {
  key: string
  value: string
}

/**
 * The agent-facing flow DSL. Every field carries `.describe()` because this
 * schema is also the source for `GET /v1/schemas/flow-spec`, so the
 * description IS the documentation an LLM sees.
 */
export type FlowStepSpec =
  | {
      type: "send"
      id?: string
      text?: string
      imageUrl?: string
      fileUrl?: string
      videoUrl?: string
      audioUrl?: string
      buttons?: Array<{
        text: string
        url?: string
        then?: FlowStepSpec[]
      }>
    }
  | { type: "sendTemplate"; id?: string; templateName: string }
  | {
      type: "wait"
      id?: string
      duration: number
      unit: z.infer<typeof waitStepDelayUnits>
    }
  | {
      type: "branch"
      id?: string
      cases: Array<{
        match?: "and" | "or"
        when: Array<{
          field: string
          operator: string
          value?: string | string[] | [string, string]
        }>
        then: FlowStepSpec[]
      }>
      otherwise?: FlowStepSpec[]
    }
  | {
      type: "action"
      id?: string
      action:
        | "addTags"
        | "removeTags"
        | "setCustomField"
        | "assignConversation"
        | "archiveConversation"
        | "disableBot"
      tagNames?: string[]
      customFieldName?: string
      value?: string
      assigneeId?: string
    }
  | { type: "startFlow"; id?: string; flowName: string }
  | { type: "addNote"; id?: string; note: string }
  | {
      type: "checkSubscription"
      id?: string
      telegramChannelId?: string
      maxChannelId?: string
      saveToCustomFieldName?: string
      onSubscribed: FlowStepSpec[]
      onNotSubscribed?: FlowStepSpec[]
      onError?: FlowStepSpec[]
    }
  | {
      type: "collectInput"
      id?: string
      prompt: string
      format?: CollectInputFormat
      saveToCustomFieldName: string
      onReply?: FlowStepSpec[]
      onSkip?: FlowStepSpec[]
    }
  | {
      type: "httpRequest"
      id?: string
      method: z.infer<typeof externalRequestMethods>
      url: string
      headers?: Record<string, string> | HttpRequestHeaderPair[]
      jsonBody?: string | Record<string, unknown>
      onSuccess?: FlowStepSpec[]
      onError?: FlowStepSpec[]
    }
  | { type: "goto"; targetId: string }

const stepIdField = z
  .string()
  .min(1)
  .optional()
  .describe(
    "Stable id for this step. Omit to auto-generate one. Set it explicitly when a `goto` elsewhere needs to jump to this exact step.",
  )

const stepTypeLiteral = <Type extends string>(type: Type) =>
  z.literal(type).describe(`Step type: "${type}".`)

const sendButtonSpecSchema: z.ZodType<{
  text: string
  url?: string
  then?: FlowStepSpec[]
}> = z.lazy(() =>
  z
    .object({
      text: z
        .string()
        .trim()
        .min(1)
        .max(BUTTON_LABEL_MAX)
        .describe(
          `Button label shown to the contact (max ${BUTTON_LABEL_MAX} characters).`,
        ),
      url: specHttpUrlSchema
        .optional()
        .describe(
          "External https:// or http:// URL opened when the contact taps this button. Mutually exclusive with `then`.",
        ),
      // DSL vocabulary ("steps to run then"), not an accidental thenable — the
      // value is an array, never callable, so nothing ever treats this object
      // as a Promise.
      // biome-ignore lint/suspicious/noThenProperty: see comment above
      then: z
        .array(flowStepSpecSchema)
        .optional()
        .describe(
          "Steps to run when the contact taps this reply button. Mutually exclusive with `url`.",
        ),
    })
    .superRefine((button, ctx) => {
      if (button.url !== undefined && button.then !== undefined) {
        ctx.addIssue({
          code: "custom",
          message: "Button cannot specify both url and then.",
          path: ["url"],
        })
      }
    })
    .describe(
      "A button attached to a send step: either a reply button (`{ text, then }`) or an external link button (`{ text, url }`).",
    ),
)

const sendStepSpecSchema = z
  .object({
    type: stepTypeLiteral("send"),
    id: stepIdField,
    text: z
      .string()
      .trim()
      .min(1)
      .max(MAX_SPEC_TEXT_LENGTH)
      .optional()
      .describe(
        `Text message body (max ${MAX_SPEC_TEXT_LENGTH} characters). Exactly one of text, imageUrl, fileUrl, videoUrl, or audioUrl is required.`,
      ),
    imageUrl: specHttpUrlSchema
      .optional()
      .describe(
        "Image URL (https:// or http://) to send. Exactly one of text, imageUrl, fileUrl, videoUrl, or audioUrl is required.",
      ),
    fileUrl: specHttpUrlSchema
      .optional()
      .describe(
        "Document/file URL (https:// or http://) to send. Exactly one of text, imageUrl, fileUrl, videoUrl, or audioUrl is required.",
      ),
    videoUrl: specHttpUrlSchema
      .optional()
      .describe(
        "Video URL (https:// or http://) to send. Exactly one of text, imageUrl, fileUrl, videoUrl, or audioUrl is required.",
      ),
    audioUrl: specHttpUrlSchema
      .optional()
      .describe(
        "Audio URL (https:// or http://) to send. Exactly one of text, imageUrl, fileUrl, videoUrl, or audioUrl is required.",
      ),
    buttons: z
      .array(sendButtonSpecSchema)
      .max(MAX_SPEC_BUTTONS)
      .optional()
      .describe(
        `Up to ${MAX_SPEC_BUTTONS} reply or URL buttons attached to this message.`,
      ),
  })
  .superRefine((data, ctx) => {
    const kinds = [
      data.text,
      data.imageUrl,
      data.fileUrl,
      data.videoUrl,
      data.audioUrl,
    ].filter((value) => value !== undefined)
    if (kinds.length !== 1) {
      ctx.addIssue({
        code: "custom",
        message:
          "Exactly one of text, imageUrl, fileUrl, videoUrl, or audioUrl is required.",
        path: [],
      })
    }
  })
  .describe(
    "Sends one message (text, image, file, video, or audio), optionally with reply or URL buttons.",
  )

const sendTemplateStepSpecSchema = z
  .object({
    type: stepTypeLiteral("sendTemplate"),
    id: stepIdField,
    templateName: z
      .string()
      .trim()
      .min(1)
      .describe(
        "Name of an existing WhatsApp message template whose status is `APPROVED` (see `capabilities.get`'s `templates` list). Sent as-is, without dynamic variables.",
      ),
  })
  .describe("Sends an existing WhatsApp message template.")

const waitStepSpecSchema = z
  .object({
    type: stepTypeLiteral("wait"),
    id: stepIdField,
    duration: z
      .number()
      .int()
      .positive()
      .describe("How long to wait, in `unit`s."),
    unit: waitStepDelayUnits.describe("Unit for `duration`."),
  })
  .describe("Pauses the flow for a fixed duration before continuing.")

const branchConditionSpecSchema = z
  .object({
    field: z
      .string()
      .min(1)
      .describe(
        "A static field name from `GET /v1/contacts/filter-fields`, or `customField:<name>` to reference a workspace custom field by name (resolved automatically — use the exact name from `contacts.listFilterFields`). `botField:` prefixed names are rejected by the compiler with error code `invalidSpec`; bot fields are reference-only data.",
      ),
    operator: z
      .string()
      .min(1)
      .describe(
        "One of the operators `GET /v1/contacts/filter-fields` lists for this field.",
      ),
    value: z
      .union([
        z.string(),
        z.array(z.string()),
        z.tuple([z.string(), z.string()]),
      ])
      .optional()
      .describe(
        "Comparison value. Omit for valueless operators (e.g. isEmpty/isNotEmpty). A two-element tuple is a between-range.",
      ),
  })
  .describe("One contact-filter-style condition for a branch case.")

const branchCaseSpecSchema: z.ZodType<{
  match?: "and" | "or"
  when: Array<{
    field: string
    operator: string
    value?: string | string[] | [string, string]
  }>
  then: FlowStepSpec[]
}> = z.lazy(() =>
  z
    .object({
      match: z
        .enum(["and", "or"])
        .default("and")
        .describe(
          "Whether every ('and') or any ('or') condition in `when` must match.",
        ),
      when: z
        .array(branchConditionSpecSchema)
        .min(1)
        .describe(
          "Conditions evaluated to determine whether this case matches.",
        ),
      // DSL vocabulary, see the identical note on the button step's `then`
      // above.
      // biome-ignore lint/suspicious/noThenProperty: see comment above
      then: z
        .array(flowStepSpecSchema)
        .min(1)
        .describe("Steps to run when this case matches."),
    })
    .describe("One ordered case in a branch step."),
)

const branchStepSpecSchema = z
  .object({
    type: stepTypeLiteral("branch"),
    id: stepIdField,
    cases: z
      .array(branchCaseSpecSchema)
      .min(1)
      .describe("Ordered cases evaluated until one matches."),
    otherwise: z
      .array(z.lazy(() => flowStepSpecSchema))
      .optional()
      .describe("Steps to run when no case matches."),
  })
  .describe(
    "Splits the flow by contact-filter-style conditions. Terminal within its step list — nothing may follow a `branch` at the same level; continue inside `cases[].then` / `otherwise` instead.",
  )

const actionStepSpecSchema = z
  .object({
    type: stepTypeLiteral("action"),
    id: stepIdField,
    action: z
      .enum([
        "addTags",
        "removeTags",
        "setCustomField",
        "assignConversation",
        "archiveConversation",
        "disableBot",
      ])
      .describe(
        "Which workspace action to perform (`disableBot` pauses automated bot replies so a human operator can take over).",
      ),
    tagNames: z
      .array(z.string().trim().min(1))
      .optional()
      .describe("Tag names. Required for `addTags`/`removeTags`."),
    customFieldName: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe("Custom field name. Required for `setCustomField`."),
    value: z
      .string()
      .optional()
      .describe("Value to set. Required for `setCustomField`."),
    assigneeId: z
      .string()
      .optional()
      .describe(
        "Workspace member id to assign the conversation to. Optional for `assignConversation`; omit to unassign.",
      ),
  })
  .superRefine((data, ctx) => {
    if (
      (data.action === "addTags" || data.action === "removeTags") &&
      (!data.tagNames || data.tagNames.length === 0)
    ) {
      ctx.addIssue({
        code: "custom",
        message: `action "${data.action}" requires a non-empty tagNames`,
        path: ["tagNames"],
      })
    }
    if (data.action === "setCustomField") {
      if (!data.customFieldName) {
        ctx.addIssue({
          code: "custom",
          message: 'action "setCustomField" requires customFieldName',
          path: ["customFieldName"],
        })
      }
      if (data.value === undefined) {
        ctx.addIssue({
          code: "custom",
          message: 'action "setCustomField" requires value',
          path: ["value"],
        })
      }
    }
  })
  .describe(
    "Performs a workspace side-effect: tag, custom field, conversation assignment/archive, or bot handoff (`disableBot`).",
  )

const startFlowStepSpecSchema = z
  .object({
    type: stepTypeLiteral("startFlow"),
    id: stepIdField,
    flowName: z
      .string()
      .trim()
      .min(1)
      .describe(
        "Name of another existing flow in this workspace (see `flows.list`).",
      ),
  })
  .describe(
    "Starts another flow for the contact; this flow keeps running afterward (an ordinary step may follow).",
  )

const addNoteStepSpecSchema = z
  .object({
    type: stepTypeLiteral("addNote"),
    id: stepIdField,
    note: z
      .string()
      .trim()
      .min(1)
      .max(MAX_SPEC_TEXT_LENGTH)
      .describe(
        `Internal note text (max ${MAX_SPEC_TEXT_LENGTH} characters) — never shown to the contact.`,
      ),
  })
  .describe("Adds an internal note to the conversation.")

const checkSubscriptionStepSpecSchema = z
  .object({
    type: stepTypeLiteral("checkSubscription"),
    id: stepIdField,
    telegramChannelId: z
      .string()
      .trim()
      .max(128)
      .optional()
      .describe(
        "Telegram channel username (`@channel`) or numeric chat id (`-100...`). Used when contact is on Telegram.",
      ),
    maxChannelId: z
      .string()
      .trim()
      .max(128)
      .optional()
      .describe("MAX channel/chat id. Used when contact is on MAX."),
    saveToCustomFieldName: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        "Optional workspace custom field name (text or boolean) to store `true` or `false` after checking membership.",
      ),
    onSubscribed: z
      .array(z.lazy(() => flowStepSpecSchema))
      .min(1)
      .describe("Steps to run when the contact is subscribed to the channel."),
    onNotSubscribed: z
      .array(z.lazy(() => flowStepSpecSchema))
      .optional()
      .describe("Steps to run when the contact is NOT subscribed yet."),
    onError: z
      .array(z.lazy(() => flowStepSpecSchema))
      .optional()
      .describe("Steps to run if the channel API fails (fail-closed)."),
  })
  .superRefine((data, ctx) => {
    if (!(data.telegramChannelId || data.maxChannelId)) {
      ctx.addIssue({
        code: "custom",
        message:
          "At least one of telegramChannelId or maxChannelId is required.",
        path: [],
      })
    }
  })
  .describe(
    "Checks whether the contact is subscribed to a Telegram or MAX channel, routing to `onSubscribed`, `onNotSubscribed`, or `onError`. Terminal within its step list.",
  )

const collectInputStepSpecSchema = z
  .object({
    type: stepTypeLiteral("collectInput"),
    id: stepIdField,
    prompt: z
      .string()
      .trim()
      .min(1)
      .max(MAX_COLLECT_INPUT_PROMPT_LENGTH)
      .describe(
        `Question message sent to the contact while waiting for their reply (max ${MAX_COLLECT_INPUT_PROMPT_LENGTH} characters).`,
      ),
    format: collectInputFormats
      .optional()
      .describe(
        "Expected reply validation format: 'text' (default), 'phone', 'email', or 'number'.",
      ),
    saveToCustomFieldName: z
      .string()
      .trim()
      .min(1)
      .describe(
        "Exact name of an existing workspace custom field where the validated reply will be stored.",
      ),
    onReply: z
      .array(z.lazy(() => flowStepSpecSchema))
      .optional()
      .describe(
        "Optional steps to run when a valid reply arrives (omit to continue linearly to the next step).",
      ),
    onSkip: z
      .array(z.lazy(() => flowStepSpecSchema))
      .optional()
      .describe(
        "Optional steps to run if the contact exceeds retry attempts or times out.",
      ),
  })
  .describe(
    "Prompts the contact for free-text, phone, email, or numeric input, saves the reply into a workspace custom field, and routes `onReply` / `onSkip`.",
  )

const httpHeaderPairSpecSchema = z
  .object({
    key: z.string().trim().min(1).describe("HTTP header name."),
    value: z.string().describe("HTTP header value."),
  })
  .describe("Single HTTP header key-value pair.")

const httpRequestStepSpecSchema = z
  .object({
    type: stepTypeLiteral("httpRequest"),
    id: stepIdField,
    method: externalRequestMethods.describe(
      "HTTP method: GET, POST, PUT, PATCH, or DELETE.",
    ),
    url: specHttpUrlSchema.describe(
      "Destination https:// or http:// webhook/API endpoint URL (supports {{custom_field}} variables).",
    ),
    headers: z
      .union([
        z
          .record(z.string(), z.string().describe("HTTP header value."))
          .describe("Object mapping HTTP header names to string values."),
        z
          .array(httpHeaderPairSpecSchema)
          .describe("List of HTTP header key-value objects."),
      ])
      .optional()
      .describe(
        "Optional HTTP headers passed with the outbound request (object map or `{ key, value }[]`).",
      ),
    jsonBody: z
      .union([
        z
          .string()
          .trim()
          .min(1)
          .describe("Raw JSON request body template string."),
        z
          .record(z.string(), z.unknown().describe("JSON property value."))
          .describe("JSON object serialized as the request body."),
      ])
      .optional()
      .describe(
        "Optional JSON payload for POST, PUT, or PATCH requests (omit on POST/PUT/PATCH to send all contact data).",
      ),
    onSuccess: z
      .array(z.lazy(() => flowStepSpecSchema))
      .optional()
      .describe(
        "Optional steps to run on a 2xx HTTP response (omit to continue linearly to the next step).",
      ),
    onError: z
      .array(z.lazy(() => flowStepSpecSchema))
      .optional()
      .describe("Optional steps to run when the HTTP request fails."),
  })
  .superRefine((data, ctx) => {
    if (
      (data.method === "GET" || data.method === "DELETE") &&
      data.jsonBody !== undefined
    ) {
      ctx.addIssue({
        code: "custom",
        message: `jsonBody is not supported for HTTP ${data.method} requests.`,
        path: ["jsonBody"],
      })
    }
  })
  .describe(
    "Executes an outbound HTTP webhook/API call (e.g. Bitrix24, amoCRM, custom backend) and routes `onSuccess` / `onError`.",
  )

const gotoStepSpecSchema = z
  .object({
    type: stepTypeLiteral("goto"),
    targetId: z
      .string()
      .min(1)
      .describe(
        "The `id` of an earlier step in this flow spec to jump to, instead of continuing linearly.",
      ),
  })
  .describe(
    "Terminal — routes to an already-defined step instead of continuing. Must be the last step in its list.",
  )

const flowStepSpecOptions = [
  sendStepSpecSchema,
  sendTemplateStepSpecSchema,
  waitStepSpecSchema,
  branchStepSpecSchema,
  actionStepSpecSchema,
  startFlowStepSpecSchema,
  addNoteStepSpecSchema,
  checkSubscriptionStepSpecSchema,
  collectInputStepSpecSchema,
  httpRequestStepSpecSchema,
  gotoStepSpecSchema,
] as const

const flowStepSpecSchema: z.ZodType<FlowStepSpec> = z.discriminatedUnion(
  "type",
  flowStepSpecOptions,
)

export type FlowSpecStepType = { type: string; description: string }

/**
 * Derived from each step schema's own `.describe()` — the same text `GET
 * /v1/schemas/flow-spec` surfaces — rather than a hand-maintained list that
 * can silently drift from the schema.
 */
export const flowSpecStepTypes: FlowSpecStepType[] = flowStepSpecOptions.map(
  (option) => ({
    type: option.shape.type.value,
    description: option.description ?? "",
  }),
)

export const flowSpecSchema = z
  .object({
    formatVersion: z.literal(1).describe("DSL format version. Always 1."),
    name: z
      .string()
      .trim()
      .min(1)
      .max(MAX_FLOW_NAME_LENGTH)
      .describe(`Flow name (max ${MAX_FLOW_NAME_LENGTH} characters).`),
    channel: channelTypes
      .optional()
      .describe(
        "Channel this flow targets. Omit for any/omnichannel. sendTemplate steps always send over WhatsApp regardless of this value.",
      ),
    steps: z
      .array(flowStepSpecSchema)
      .min(1)
      .describe("Ordered steps executed from the flow's start node."),
  })
  .describe("A complete agent-authored flow DSL document.")
export type FlowSpec = z.infer<typeof flowSpecSchema>
