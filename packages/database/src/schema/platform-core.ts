import { sql } from "drizzle-orm"
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
} from "drizzle-orm/pg-core"
import type { ChannelType } from "../partials"
import {
  bigintAsString,
  sharedColumns,
  timestampConfig,
} from "../partials/shared"
import { userModel } from "./auth-user"
import { workspaceModel } from "./workspace"

export { ROOT_TENANT_ID } from "../partials/shared"

export type PlatformEmailTemplateJson = {
  subject?: string
  body?: string
}

export const tenantModel = pgTable(
  "Tenant",
  {
    ...sharedColumns,
    ownerId: bigintAsString().references(() => userModel.id, {
      onDelete: "restrict",
      onUpdate: "cascade",
    }),
    status: text().default("active").notNull(),
    disabledReason: text(),
    brandName: text(),
    logoLightPath: text(),
    logoDarkPath: text(),
    faviconPath: text(),
    customCss: text(),
    customJs: text(),
    theme: text(),
    storageUrl: text(),
    policyUrl: text(),
    termsOfServiceUrl: text(),
    signupEmailTemplate: jsonb().$type<PlatformEmailTemplateJson>(),
    forgotPasswordEmailTemplate: jsonb().$type<PlatformEmailTemplateJson>(),
    magicLinkEmailTemplate: jsonb().$type<PlatformEmailTemplateJson>(),
    accountCredentialsEmailTemplate: jsonb().$type<PlatformEmailTemplateJson>(),
    hiddenChannels: jsonb().$type<ChannelType[]>(),
  },
  (table) => [
    uniqueIndex("Tenant_ownerId_key").using(
      "btree",
      table.ownerId.asc().nullsLast(),
    ),
  ],
)

export const userQuotaModel = pgTable(
  "UserQuota",
  {
    ...sharedColumns,
    userId: bigintAsString()
      .notNull()
      .references(() => userModel.id, {
        onDelete: "cascade",
      }),
    contactsLimit: integer(),
    contactsUsed: integer().default(0).notNull(),
    workspacesLimit: integer(),
    workspacesUsed: integer().default(0).notNull(),
    channelsLimit: integer(),
    channelsUsed: integer().default(0).notNull(),
    teamMembersLimit: integer(),
    teamMembersUsed: integer().default(0).notNull(),
    macLimit: integer(),
    macUsed: integer().default(0).notNull(),
    botMessagesLimit: integer(),
    botMessagesUsed: integer().default(0).notNull(),
    monthlyBotMessagesLimit: integer(),
    monthlyBotMessagesUsed: integer().default(0).notNull(),
    monthlyBotMessagesPeriodStart: timestamp(timestampConfig),
    botMessagesTopUpGranted: integer().default(0).notNull(),
    whiteLabel: boolean().default(false).notNull(),
    ssoSaml: boolean().default(false).notNull(),
    saasMode: boolean().default(false).notNull(),
    planName: text(),
    planStatus: text(),
    selectedTrialPlanId: bigintAsString(),
    periodStart: timestamp(timestampConfig),
    periodEnd: timestamp(timestampConfig),
    channelsTornDownAt: timestamp(timestampConfig),
    syncedAt: timestamp(timestampConfig).defaultNow().notNull(),
  },
  (table) => [
    unique("UserQuota_userId_key").on(table.userId),
    index("UserQuota_channelsTornDownAt_idx").using(
      "btree",
      table.channelsTornDownAt.asc().nullsLast(),
    ),
    index("UserQuota_due_expired_trial_idx")
      .using("btree", table.userId.asc().nullsLast())
      .where(sql`"channelsTornDownAt" IS NULL AND "planStatus" = 'trial'`),
  ],
)

export const workspaceUsageModel = pgTable(
  "WorkspaceUsage",
  {
    ...sharedColumns,
    workspaceId: bigintAsString()
      .notNull()
      .references(() => workspaceModel.id, {
        onDelete: "cascade",
      }),
    contactsUsed: integer().default(0).notNull(),
    channelsUsed: integer().default(0).notNull(),
    teamMembersUsed: integer().default(0).notNull(),
    botMessagesUsed: integer().default(0).notNull(),
    macUsed: integer().default(0).notNull(),
    syncedAt: timestamp(timestampConfig).defaultNow().notNull(),
  },
  (table) => [unique("WorkspaceUsage_workspaceId_key").on(table.workspaceId)],
)

export const auditLogModel = pgTable(
  "AuditLog",
  {
    ...sharedColumns,
    action: text().notNull(),
    detail: text().notNull(),
    ipAddress: text(),
    userAgent: text(),
    source: text(),
    workspaceId: bigintAsString()
      .notNull()
      .references(() => workspaceModel.id, {
        onDelete: "cascade",
        onUpdate: "cascade",
        name: "AuditLog_workspaceId_fkey",
      }),
    userId: bigintAsString().references(() => userModel.id, {
      onDelete: "set null",
      onUpdate: "cascade",
      name: "AuditLog_userId_fkey",
    }),
  },
  (table) => [
    index("AuditLog_workspaceId_createdAt_id_idx").using(
      "btree",
      table.workspaceId.asc().nullsLast(),
      table.createdAt.desc().nullsLast(),
      table.id.desc().nullsLast(),
    ),
    index("AuditLog_workspaceId_userId_createdAt_id_idx")
      .using(
        "btree",
        table.workspaceId.asc().nullsLast(),
        table.userId.asc().nullsLast(),
        table.createdAt.desc().nullsLast(),
        table.id.desc().nullsLast(),
      )
      .where(sql`"userId" IS NOT NULL`),
  ],
)

export const customDomainModel = pgTable(
  "CustomDomain",
  {
    ...sharedColumns,
    tenantId: bigintAsString()
      .notNull()
      .references(() => tenantModel.id, {
        onDelete: "cascade",
        onUpdate: "cascade",
      }),
    domain: text().notNull(),
    status: text().default("pending").notNull(),
    verifiedAt: timestamp(timestampConfig),
    cfHostnameId: text(),
    cfOwnershipValue: text(),
    cfAcmeValue: text(),
  },
  (table) => [
    uniqueIndex("CustomDomain_tenantId_key").using(
      "btree",
      table.tenantId.asc().nullsLast(),
    ),
    uniqueIndex("CustomDomain_domain_key").using(
      "btree",
      table.domain.asc().nullsLast(),
    ),
    index("CustomDomain_status_idx").using(
      "btree",
      table.status.asc().nullsLast(),
    ),
  ],
)

export const tenantHelpItemModel = pgTable(
  "TenantHelpItem",
  {
    ...sharedColumns,
    tenantId: bigintAsString()
      .notNull()
      .references(() => tenantModel.id, {
        onDelete: "cascade",
        onUpdate: "cascade",
      }),
    name: text().notNull(),
    url: text().notNull(),
    icon: text(),
    position: integer().default(0).notNull(),
  },
  (table) => [
    index("TenantHelpItem_tenantId_position_idx").using(
      "btree",
      table.tenantId.asc().nullsLast(),
      table.position.asc().nullsLast(),
    ),
  ],
)
