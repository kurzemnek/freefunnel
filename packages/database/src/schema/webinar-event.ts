import {
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core"
import {
  bigintAsString,
  sharedColumns,
  timestampConfig,
} from "../partials/shared"
import { contactModel } from "./contact"
import { contactInboxModel } from "./contact-inbox"
import { inboxModel } from "./inbox"
import { workspaceModel } from "./workspace"

export type WebinarSlotButton = {
  label: string
  url?: string
  useRoomUrl?: boolean
}

export type WebinarWarmupStep = {
  id: string
  title: string
  text: string
  imageUrl?: string | null
  buttons?: WebinarSlotButton[]
  preferredHourLocal?: number
}

export type WebinarReminderStep = {
  id: string
  offsetMinutes: number
  text: string
  imageUrl?: string | null
  includeRoomButton?: boolean
  roomButtonLabel?: string
}

export type WebinarLatePolicy = {
  quietWindowStartHour: number
  quietWindowEndHour: number
  minWarmupSpacingMinutes: number
  compressBelowHours: number
  ultraLateMinutes: number
  welcomeText: string
  ultraLateWelcomeText: string
}

export type WebinarScheduledSlot = {
  slotKey: string
  kind: "welcome" | "warmup" | "reminder" | "replay"
  title: string
  text: string
  imageUrl?: string | null
  buttons?: Array<{ label: string; url: string }>
  dueAt: string
  status: "pending" | "sent" | "skipped_past" | "failed" | "held_blocked"
  providerMessageId?: string | null
  sentAt?: string | null
  error?: string | null
}

export const webinarEventModel = pgTable(
  "WebinarEvent",
  {
    ...sharedColumns,
    workspaceId: bigintAsString()
      .notNull()
      .references(() => workspaceModel.id, {
        onDelete: "cascade",
        onUpdate: "cascade",
      }),
    name: text().notNull(),
    slug: text().notNull(),
    mode: text().default("live").notNull(),
    status: text().default("active").notNull(),
    startsAt: timestamp(timestampConfig).notNull(),
    timezone: text().default("Europe/Moscow").notNull(),
    roomUrl: text().notNull(),
    replayStartsAt: timestamp(timestampConfig),
    replayRoomUrl: text(),
    replayInviteText: text(),
    warmupSteps: jsonb().$type<WebinarWarmupStep[]>().notNull(),
    serviceReminders: jsonb().$type<WebinarReminderStep[]>().notNull(),
    latePolicy: jsonb().$type<WebinarLatePolicy>().notNull(),
    telegramInboxId: bigintAsString().references(() => inboxModel.id, {
      onDelete: "set null",
      onUpdate: "cascade",
    }),
    maxInboxId: bigintAsString().references(() => inboxModel.id, {
      onDelete: "set null",
      onUpdate: "cascade",
    }),
  },
  (table) => [
    index("WebinarEvent_workspaceId_idx").using(
      "btree",
      table.workspaceId.asc().nullsLast(),
    ),
    uniqueIndex("WebinarEvent_workspaceId_slug_key").using(
      "btree",
      table.workspaceId.asc().nullsLast(),
      table.slug.asc().nullsLast(),
    ),
  ],
)

export const webinarEnrollmentModel = pgTable(
  "WebinarEnrollment",
  {
    ...sharedColumns,
    workspaceId: bigintAsString()
      .notNull()
      .references(() => workspaceModel.id, {
        onDelete: "cascade",
        onUpdate: "cascade",
      }),
    eventId: bigintAsString()
      .notNull()
      .references(() => webinarEventModel.id, {
        onDelete: "cascade",
        onUpdate: "cascade",
      }),
    contactId: bigintAsString()
      .notNull()
      .references(() => contactModel.id, {
        onDelete: "cascade",
        onUpdate: "cascade",
      }),
    contactInboxId: bigintAsString()
      .notNull()
      .references(() => contactInboxModel.id, {
        onDelete: "cascade",
        onUpdate: "cascade",
      }),
    channel: text().notNull(),
    effectiveStartsAt: timestamp(timestampConfig).notNull(),
    status: text().default("active").notNull(),
    scheduledJobs: jsonb().$type<WebinarScheduledSlot[]>().notNull(),
    nextDueAt: timestamp(timestampConfig),
  },
  (table) => [
    uniqueIndex("WebinarEnrollment_eventId_contactInboxId_key").using(
      "btree",
      table.eventId.asc().nullsLast(),
      table.contactInboxId.asc().nullsLast(),
    ),
    index("WebinarEnrollment_status_nextDueAt_idx").using(
      "btree",
      table.status.asc().nullsLast(),
      table.nextDueAt.asc().nullsLast(),
    ),
    index("WebinarEnrollment_workspaceId_idx").using(
      "btree",
      table.workspaceId.asc().nullsLast(),
    ),
  ],
)
