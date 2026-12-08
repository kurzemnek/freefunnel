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
import { flowModel } from "./flow"
import { tagModel } from "./tag"
import { workspaceModel } from "./workspace"

export const ruIntegrationRuleModel = pgTable(
  "RuIntegrationRule",
  {
    ...sharedColumns,
    workspaceId: bigintAsString()
      .notNull()
      .references(() => workspaceModel.id, {
        onDelete: "cascade",
        onUpdate: "cascade",
      }),
    kind: text().notNull(), // "payment_inbound" | "crm_outbound"
    provider: text().notNull(), // "yookassa" | "prodamus" | "robokassa" | "getcourse" | "tbank" | "amocrm" | "bitrix24"
    name: text().notNull(),
    webhookToken: text().notNull(),
    active: boolean().default(true).notNull(),
    encryptedSecret: jsonb().$type<Record<string, unknown> | null>(),
    assignTagId: bigintAsString().references(() => tagModel.id, {
      onDelete: "set null",
      onUpdate: "cascade",
    }),
    triggerFlowId: bigintAsString().references(() => flowModel.id, {
      onDelete: "set null",
      onUpdate: "cascade",
    }),
    config: jsonb().$type<Record<string, unknown>>().default({}).notNull(),
    eventsCount: integer().default(0).notNull(),
    lastEventAt: timestamp(timestampConfig),
    lastError: text(),
  },
  (table) => [
    uniqueIndex("RuIntegrationRule_webhookToken_key").using(
      "btree",
      table.webhookToken.asc().nullsLast(),
    ),
    index("RuIntegrationRule_workspaceId_idx").using(
      "btree",
      table.workspaceId.asc().nullsLast(),
    ),
  ],
)

export const ruIntegrationEventModel = pgTable(
  "RuIntegrationEvent",
  {
    ...sharedColumns,
    workspaceId: bigintAsString()
      .notNull()
      .references(() => workspaceModel.id, {
        onDelete: "cascade",
        onUpdate: "cascade",
      }),
    ruleId: bigintAsString()
      .notNull()
      .references(() => ruIntegrationRuleModel.id, {
        onDelete: "cascade",
        onUpdate: "cascade",
      }),
    externalId: text().notNull(),
    status: text().notNull(), // "processed" | "unmatched" | "duplicate" | "failed"
    amount: text(),
    currency: text(),
    buyerIdentifier: text(),
    contactId: bigintAsString().references(() => contactModel.id, {
      onDelete: "set null",
      onUpdate: "cascade",
    }),
    summary: text().notNull(),
  },
  (table) => [
    uniqueIndex("RuIntegrationEvent_ruleId_externalId_key").using(
      "btree",
      table.ruleId.asc().nullsLast(),
      table.externalId.asc().nullsLast(),
    ),
    index("RuIntegrationEvent_workspaceId_createdAt_idx").using(
      "btree",
      table.workspaceId.asc().nullsLast(),
      table.createdAt.desc().nullsLast(),
    ),
  ],
)
