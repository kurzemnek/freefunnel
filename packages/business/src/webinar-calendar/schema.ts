import {
  createSelectSchema,
  webinarEnrollmentModel,
  webinarEventModel,
} from "@chatbotx.io/database/schema"
import { zodBigintAsString } from "@chatbotx.io/utils"
import { z } from "zod"

const HTTP_PROTOCOLS = new Set(["http:", "https:"])

export function isStrictHttpUrl(value: string): boolean {
  const trimmed = value.trim()
  if (!trimmed) {
    return false
  }
  try {
    const parsed = new URL(trimmed)
    return HTTP_PROTOCOLS.has(parsed.protocol)
  } catch {
    return false
  }
}

export function isValidIanaTimezone(timeZone: string): boolean {
  const trimmed = timeZone.trim()
  if (!trimmed) {
    return false
  }
  try {
    new Intl.DateTimeFormat(undefined, { timeZone: trimmed })
    return true
  } catch {
    return false
  }
}

export const httpUrlSchema = z
  .string()
  .trim()
  .min(1)
  .max(1000)
  .refine(isStrictHttpUrl, {
    message:
      "URL must use https:// or http:// (javascript: and data: URLs are not allowed)",
  })

export const optionalHttpUrlSchema = z
  .string()
  .trim()
  .max(1000)
  .refine((val) => val === "" || isStrictHttpUrl(val), {
    message:
      "URL must use https:// or http:// (javascript: and data: URLs are not allowed)",
  })

export const validIanaTimezoneSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .refine(isValidIanaTimezone, {
    message:
      "Must be a valid IANA timezone identifier (for example Europe/Moscow, not MSK)",
  })

export const webinarSlotButtonSchema = z
  .object({
    label: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .describe("Button label displayed below the message."),
    url: httpUrlSchema
      .optional()
      .describe(
        "Destination https:// or http:// URL opened when the contact taps the button.",
      ),
    useRoomUrl: z
      .boolean()
      .optional()
      .describe(
        "When true, automatically resolves the button link to the event roomUrl.",
      ),
  })
  .describe("Link button attached to a webinar warmup or reminder message.")

export const webinarWarmupStepSchema = z
  .object({
    id: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .describe("Stable identifier for this warmup step inside the event."),
    title: z
      .string()
      .trim()
      .min(1)
      .max(160)
      .describe("Internal title describing this warmup touchpoint."),
    text: z
      .string()
      .trim()
      .min(1)
      .max(4000)
      .describe("Message body sent to the enrolled contact."),
    imageUrl: optionalHttpUrlSchema
      .nullish()
      .describe("Optional https:// or http:// image URL attached to the step."),
    attachmentUrl: optionalHttpUrlSchema
      .nullish()
      .describe("Optional https:// or http:// media attachment URL."),
    ctaUrl: optionalHttpUrlSchema
      .nullish()
      .describe("Optional https:// or http:// call-to-action button URL."),
    buttons: z
      .array(webinarSlotButtonSchema)
      .max(4)
      .optional()
      .describe("Up to 4 URL buttons attached to this warmup message."),
    preferredHourLocal: z
      .number()
      .int()
      .min(0)
      .max(23)
      .optional()
      .describe(
        "Preferred local wall-clock hour (0-23) in the webinar timezone for multi-day delivery.",
      ),
  })
  .describe("Pre-webinar warmup message step.")

export const webinarReminderStepSchema = z
  .object({
    id: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .describe("Stable identifier for this reminder step."),
    offsetMinutes: z
      .number()
      .int()
      .min(-10_080)
      .max(10_080)
      .describe(
        "Offset in minutes relative to webinar start (e.g. -60 for 1h before, 0 at start, +5 after start).",
      ),
    text: z
      .string()
      .trim()
      .min(1)
      .max(4000)
      .describe("Reminder text sent to the enrolled contact."),
    imageUrl: optionalHttpUrlSchema
      .nullish()
      .describe("Optional https:// or http:// image URL for the reminder."),
    attachmentUrl: optionalHttpUrlSchema
      .nullish()
      .describe("Optional https:// or http:// attachment URL."),
    ctaUrl: optionalHttpUrlSchema
      .nullish()
      .describe("Optional custom https:// or http:// CTA URL."),
    includeRoomButton: z
      .boolean()
      .optional()
      .describe(
        "Whether to attach a direct button linking to the webinar roomUrl (defaults to true).",
      ),
    roomButtonLabel: z
      .string()
      .trim()
      .max(64)
      .optional()
      .describe("Custom label for the webinar room entry button."),
  })
  .describe("Chronological service reminder step around webinar start time.")

export const webinarLatePolicySchema = z
  .object({
    quietWindowStartHour: z
      .number()
      .int()
      .min(0)
      .max(23)
      .default(10)
      .describe("Earliest local hour (0-23) allowed for warmup messages."),
    quietWindowEndHour: z
      .number()
      .int()
      .min(1)
      .max(24)
      .default(21)
      .describe("Latest local hour (1-24) allowed for warmup messages."),
    minWarmupSpacingMinutes: z
      .number()
      .int()
      .min(30)
      .max(1440)
      .default(120)
      .describe(
        "Minimum spacing in minutes between consecutive compressed warmup messages.",
      ),
    compressBelowHours: z
      .number()
      .int()
      .min(2)
      .max(168)
      .default(36)
      .describe(
        "Hours-before-start threshold below which multi-day warmup switches to compressed sequential spacing.",
      ),
    ultraLateMinutes: z
      .number()
      .int()
      .min(5)
      .max(360)
      .default(90)
      .describe(
        "Minutes-before-start threshold at or below which warmup is skipped in favor of immediate room entry.",
      ),
    welcomeText: z
      .string()
      .trim()
      .min(1)
      .max(4000)
      .describe(
        "Immediate confirmation message sent when a contact registers ahead of time.",
      ),
    ultraLateWelcomeText: z
      .string()
      .trim()
      .min(1)
      .max(4000)
      .describe(
        "Immediate orientation message with direct room link sent to ultra-late registrants.",
      ),
  })
  .refine(
    (policy) => policy.quietWindowStartHour < policy.quietWindowEndHour,
    {
      message: "quietWindowStartHour must be less than quietWindowEndHour",
      path: ["quietWindowStartHour"],
    },
  )
  .describe(
    "Dynamic late-registrant warmup compression and quiet-hours delivery rules.",
  )

import {
  DEFAULT_WEBINAR_LATE_POLICY,
  DEFAULT_WEBINAR_REMINDERS,
  DEFAULT_WEBINAR_WARMUP,
} from "./defaults"

export {
  DEFAULT_WEBINAR_LATE_POLICY,
  DEFAULT_WEBINAR_REMINDERS,
  DEFAULT_WEBINAR_WARMUP,
}

export const createWebinarEventRequest = z.object({
  name: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .describe("Display title of the webinar or autowebinar event."),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9-]+$/)
    .describe(
      "Unique lowercase slug within the workspace (used in ?start=webinar_{slug} deep-links).",
    ),
  mode: z
    .enum(["live", "autowebinar"])
    .default("live")
    .describe(
      "Scheduling mode: 'live' runs on a single fixed timestamp; 'autowebinar' runs daily at the local HH:mm of startsAt.",
    ),
  startsAt: z.coerce
    .date()
    .describe(
      "ISO-8601 start timestamp of the live broadcast (or daily time template for autowebinars).",
    ),
  timezone: validIanaTimezoneSchema
    .default("Europe/Moscow")
    .describe("IANA timezone identifier such as Europe/Moscow."),
  roomUrl: httpUrlSchema.describe(
    "Primary webinar room URL (https:// or http://) sent in reminders.",
  ),
  replayStartsAt: z.coerce
    .date()
    .nullish()
    .describe("Optional ISO-8601 timestamp for sending a replay/recording link."),
  replayRoomUrl: optionalHttpUrlSchema
    .nullish()
    .describe("Optional dedicated replay or recording page URL."),
  replayInviteText: z
    .string()
    .trim()
    .max(4000)
    .nullish()
    .describe("Optional message body sent when replayStartsAt arrives."),
  telegramInboxId: zodBigintAsString()
    .nullish()
    .describe("Optional connected Telegram inbox ID in this workspace."),
  maxInboxId: zodBigintAsString()
    .nullish()
    .describe("Optional connected MAX inbox ID in this workspace."),
  warmupSteps: z
    .array(webinarWarmupStepSchema)
    .max(12)
    .default(DEFAULT_WEBINAR_WARMUP)
    .describe("Up to 12 pre-event warmup steps distributed inside quiet hours."),
  serviceReminders: z
    .array(webinarReminderStepSchema)
    .max(12)
    .default(DEFAULT_WEBINAR_REMINDERS)
    .describe(
      "Up to 12 chronological reminders relative to startsAt (never sent retroactively).",
    ),
  latePolicy: webinarLatePolicySchema
    .default(DEFAULT_WEBINAR_LATE_POLICY)
    .describe("Quiet-window and late-registrant slot compression policy."),
})

export type CreateWebinarEventRequest = z.infer<
  typeof createWebinarEventRequest
>

export const rescheduleWebinarEventRequest = z.object({
  id: zodBigintAsString().describe(
    "Webinar event ID. Get it from `webinars.list`.",
  ),
  startsAt: z.coerce
    .date()
    .describe("New ISO-8601 start timestamp for the webinar."),
  roomUrl: httpUrlSchema
    .optional()
    .describe("Optional updated https:// or http:// webinar room URL."),
  replayStartsAt: z.coerce
    .date()
    .nullish()
    .describe("Optional updated replay timestamp (pass null to clear)."),
  replayRoomUrl: optionalHttpUrlSchema
    .nullish()
    .describe("Optional updated replay room URL (pass null to clear)."),
})

export type RescheduleWebinarEventRequest = z.infer<
  typeof rescheduleWebinarEventRequest
>

export const updateWebinarEventRequest = createWebinarEventRequest
  .partial()
  .extend({
    id: zodBigintAsString().describe("Webinar event ID"),
    mode: z
      .enum(["live", "autowebinar"])
      .optional()
      .describe(
        "Scheduling mode: 'live' fixed date or 'autowebinar' daily slot.",
      ),
    timezone: validIanaTimezoneSchema
      .optional()
      .describe("IANA timezone identifier such as Europe/Moscow."),
    warmupSteps: z
      .array(webinarWarmupStepSchema)
      .max(12)
      .optional()
      .describe("Updated warmup steps (recomputes pending enrollment slots)."),
    serviceReminders: z
      .array(webinarReminderStepSchema)
      .max(12)
      .optional()
      .describe(
        "Updated chronological service reminders (recomputes pending enrollment slots).",
      ),
    latePolicy: webinarLatePolicySchema
      .optional()
      .describe("Updated quiet-window and late-registrant compression policy."),
    status: z
      .enum(["scheduled", "live", "completed", "paused"])
      .optional()
      .describe("Event lifecycle status"),
    replayStartsAt: z.coerce
      .date()
      .nullish()
      .describe("Optional replay session timestamp"),
    replayRoomUrl: optionalHttpUrlSchema
      .nullish()
      .describe("Optional replay room URL"),
    replayInviteText: z
      .string()
      .max(2000)
      .nullish()
      .describe("Optional replay invite message text"),
  })

export type UpdateWebinarEventRequest = z.infer<
  typeof updateWebinarEventRequest
>

export const webinarEventResource = createSelectSchema(webinarEventModel, {
  id: zodBigintAsString(),
  workspaceId: zodBigintAsString(),
  telegramInboxId: zodBigintAsString().nullable(),
  maxInboxId: zodBigintAsString().nullable(),
})

export const webinarEventPublicResource = webinarEventResource.omit({
  workspaceId: true,
})

export const webinarEnrollmentResource = createSelectSchema(
  webinarEnrollmentModel,
  {
    id: zodBigintAsString(),
    workspaceId: zodBigintAsString(),
    eventId: zodBigintAsString(),
    contactId: zodBigintAsString(),
    contactInboxId: zodBigintAsString(),
  },
)
