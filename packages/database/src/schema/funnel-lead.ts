import {
  boolean,
  index,
  integer,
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
import { flowModel } from "./flow"
import { inboxModel } from "./inbox"
import { webinarEventModel } from "./webinar-event"
import { workspaceModel } from "./workspace"

export const funnelLeadFormModel = pgTable(
  "FunnelLeadForm",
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
    kind: text().default("embed_form").notNull(),
    active: boolean().default(true).notNull(),
    allowedOrigins: jsonb().$type<string[]>().notNull(),
    miniLandingConfig: jsonb().$type<Record<string, unknown> | null>(),
    vkPixelId: text(),
    viewsCount: integer().default(0).notNull(),
    viewsVariantB: integer().default(0).notNull(),
    telegramInboxId: bigintAsString().references(() => inboxModel.id, {
      onDelete: "set null",
      onUpdate: "cascade",
    }),
    maxInboxId: bigintAsString().references(() => inboxModel.id, {
      onDelete: "set null",
      onUpdate: "cascade",
    }),
    webinarEventId: bigintAsString().references(() => webinarEventModel.id, {
      onDelete: "set null",
      onUpdate: "cascade",
    }),
    welcomeFlowTelegramId: bigintAsString().references(() => flowModel.id, {
      onDelete: "set null",
      onUpdate: "cascade",
    }),
    welcomeFlowMaxId: bigintAsString().references(() => flowModel.id, {
      onDelete: "set null",
      onUpdate: "cascade",
    }),
    metrikaCounterId: text(),
    metrikaOauthTokenEncrypted: text(),
    metrikaGoalLead: text().default("ff_site_lead").notNull(),
    metrikaGoalBot: text().default("ff_bot_registered").notNull(),
    googleSpreadsheetId: text(),
    googleSheetTab: text().default("Лиды").notNull(),
    googleServiceAccountEncrypted: text(),
    notifyTelegramChatId: text(),
  },
  (table) => [
    index("FunnelLeadForm_workspaceId_idx").using(
      "btree",
      table.workspaceId.asc().nullsLast(),
    ),
    uniqueIndex("FunnelLeadForm_slug_key").using(
      "btree",
      table.slug.asc().nullsLast(),
    ),
  ],
)

export const funnelLeadSubmissionModel = pgTable(
  "FunnelLeadSubmission",
  {
    ...sharedColumns,
    workspaceId: bigintAsString()
      .notNull()
      .references(() => workspaceModel.id, {
        onDelete: "cascade",
        onUpdate: "cascade",
      }),
    formId: bigintAsString()
      .notNull()
      .references(() => funnelLeadFormModel.id, {
        onDelete: "cascade",
        onUpdate: "cascade",
      }),
    claimCode: text().notNull(),
    idempotencyKey: text(),
    name: text(),
    phone: text(),
    email: text(),
    chosenChannel: text(),
    abVariant: text(),
    consentPolicyUrl: text(),
    utmSource: text(),
    utmMedium: text(),
    utmCampaign: text(),
    utmContent: text(),
    utmTerm: text(),
    yclid: text(),
    metrikaClientId: text(),
    landingUrl: text(),
    referrerUrl: text(),
    contactId: bigintAsString().references(() => contactModel.id, {
      onDelete: "set null",
      onUpdate: "cascade",
    }),
    contactInboxId: bigintAsString().references(() => contactInboxModel.id, {
      onDelete: "set null",
      onUpdate: "cascade",
    }),
    claimedChannel: text(),
    claimedAt: timestamp(timestampConfig),
    metrikaLeadUploadedAt: timestamp(timestampConfig),
    metrikaBotUploadedAt: timestamp(timestampConfig),
    sheetsSyncedAt: timestamp(timestampConfig),
  },
  (table) => [
    uniqueIndex("FunnelLeadSubmission_claimCode_key").using(
      "btree",
      table.claimCode.asc().nullsLast(),
    ),
    index("FunnelLeadSubmission_formId_createdAt_idx").using(
      "btree",
      table.formId.asc().nullsLast(),
      table.createdAt.desc().nullsLast(),
    ),
    index("FunnelLeadSubmission_workspaceId_idx").using(
      "btree",
      table.workspaceId.asc().nullsLast(),
    ),
  ],
)
