CREATE TABLE "FunnelLeadForm" (
	"id" bigint PRIMARY KEY,
	"createdAt" timestamp(6) with time zone DEFAULT now() NOT NULL,
	"updatedAt" timestamp(6) with time zone DEFAULT now() NOT NULL,
	"workspaceId" bigint NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"allowedOrigins" jsonb NOT NULL,
	"telegramInboxId" bigint,
	"maxInboxId" bigint,
	"webinarEventId" bigint,
	"welcomeFlowTelegramId" bigint,
	"welcomeFlowMaxId" bigint,
	"metrikaCounterId" text,
	"metrikaOauthTokenEncrypted" text,
	"metrikaGoalLead" text DEFAULT 'ff_site_lead' NOT NULL,
	"metrikaGoalBot" text DEFAULT 'ff_bot_registered' NOT NULL,
	"googleSpreadsheetId" text,
	"googleSheetTab" text DEFAULT 'Лиды' NOT NULL,
	"googleServiceAccountEncrypted" text,
	"notifyTelegramChatId" text
);
--> statement-breakpoint
CREATE TABLE "FunnelLeadSubmission" (
	"id" bigint PRIMARY KEY,
	"createdAt" timestamp(6) with time zone DEFAULT now() NOT NULL,
	"updatedAt" timestamp(6) with time zone DEFAULT now() NOT NULL,
	"workspaceId" bigint NOT NULL,
	"formId" bigint NOT NULL,
	"claimCode" text NOT NULL,
	"idempotencyKey" text,
	"name" text,
	"phone" text,
	"email" text,
	"chosenChannel" text,
	"consentPolicyUrl" text,
	"utmSource" text,
	"utmMedium" text,
	"utmCampaign" text,
	"utmContent" text,
	"utmTerm" text,
	"yclid" text,
	"metrikaClientId" text,
	"landingUrl" text,
	"referrerUrl" text,
	"contactId" bigint,
	"contactInboxId" bigint,
	"claimedChannel" text,
	"claimedAt" timestamp(6) with time zone,
	"metrikaLeadUploadedAt" timestamp(6) with time zone,
	"metrikaBotUploadedAt" timestamp(6) with time zone,
	"sheetsSyncedAt" timestamp(6) with time zone
);
--> statement-breakpoint
CREATE TABLE "IntegrationMax" (
	"id" bigint PRIMARY KEY,
	"createdAt" timestamp(6) with time zone DEFAULT now() NOT NULL,
	"updatedAt" timestamp(6) with time zone DEFAULT now() NOT NULL,
	"auth" jsonb NOT NULL,
	"botId" text NOT NULL,
	"name" text NOT NULL,
	"workspaceId" bigint NOT NULL,
	"inboxId" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "WebinarEnrollment" (
	"id" bigint PRIMARY KEY,
	"createdAt" timestamp(6) with time zone DEFAULT now() NOT NULL,
	"updatedAt" timestamp(6) with time zone DEFAULT now() NOT NULL,
	"workspaceId" bigint NOT NULL,
	"eventId" bigint NOT NULL,
	"contactId" bigint NOT NULL,
	"contactInboxId" bigint NOT NULL,
	"channel" text NOT NULL,
	"effectiveStartsAt" timestamp(6) with time zone NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"scheduledJobs" jsonb NOT NULL,
	"nextDueAt" timestamp(6) with time zone
);
--> statement-breakpoint
CREATE TABLE "WebinarEvent" (
	"id" bigint PRIMARY KEY,
	"createdAt" timestamp(6) with time zone DEFAULT now() NOT NULL,
	"updatedAt" timestamp(6) with time zone DEFAULT now() NOT NULL,
	"workspaceId" bigint NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"mode" text DEFAULT 'live' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"startsAt" timestamp(6) with time zone NOT NULL,
	"timezone" text DEFAULT 'Europe/Moscow' NOT NULL,
	"roomUrl" text NOT NULL,
	"replayStartsAt" timestamp(6) with time zone,
	"replayRoomUrl" text,
	"replayInviteText" text,
	"warmupSteps" jsonb NOT NULL,
	"serviceReminders" jsonb NOT NULL,
	"latePolicy" jsonb NOT NULL,
	"telegramInboxId" bigint,
	"maxInboxId" bigint
);
--> statement-breakpoint
CREATE INDEX "FunnelLeadForm_workspaceId_idx" ON "FunnelLeadForm" ("workspaceId");--> statement-breakpoint
CREATE UNIQUE INDEX "FunnelLeadForm_slug_key" ON "FunnelLeadForm" ("slug");--> statement-breakpoint
CREATE UNIQUE INDEX "FunnelLeadSubmission_claimCode_key" ON "FunnelLeadSubmission" ("claimCode");--> statement-breakpoint
CREATE INDEX "FunnelLeadSubmission_formId_createdAt_idx" ON "FunnelLeadSubmission" ("formId","createdAt" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "FunnelLeadSubmission_workspaceId_idx" ON "FunnelLeadSubmission" ("workspaceId");--> statement-breakpoint
CREATE INDEX "IntegrationMax_workspaceId_idx" ON "IntegrationMax" ("workspaceId");--> statement-breakpoint
CREATE UNIQUE INDEX "IntegrationMax_inboxId_key" ON "IntegrationMax" ("inboxId");--> statement-breakpoint
CREATE UNIQUE INDEX "IntegrationMax_botId_key" ON "IntegrationMax" ("botId");--> statement-breakpoint
CREATE UNIQUE INDEX "WebinarEnrollment_eventId_contactInboxId_key" ON "WebinarEnrollment" ("eventId","contactInboxId");--> statement-breakpoint
CREATE INDEX "WebinarEnrollment_status_nextDueAt_idx" ON "WebinarEnrollment" ("status","nextDueAt");--> statement-breakpoint
CREATE INDEX "WebinarEnrollment_workspaceId_idx" ON "WebinarEnrollment" ("workspaceId");--> statement-breakpoint
CREATE INDEX "WebinarEvent_workspaceId_idx" ON "WebinarEvent" ("workspaceId");--> statement-breakpoint
CREATE UNIQUE INDEX "WebinarEvent_workspaceId_slug_key" ON "WebinarEvent" ("workspaceId","slug");--> statement-breakpoint
ALTER TABLE "FunnelLeadForm" ADD CONSTRAINT "FunnelLeadForm_workspaceId_Workspace_id_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "FunnelLeadForm" ADD CONSTRAINT "FunnelLeadForm_telegramInboxId_Inbox_id_fkey" FOREIGN KEY ("telegramInboxId") REFERENCES "Inbox"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "FunnelLeadForm" ADD CONSTRAINT "FunnelLeadForm_maxInboxId_Inbox_id_fkey" FOREIGN KEY ("maxInboxId") REFERENCES "Inbox"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "FunnelLeadForm" ADD CONSTRAINT "FunnelLeadForm_webinarEventId_WebinarEvent_id_fkey" FOREIGN KEY ("webinarEventId") REFERENCES "WebinarEvent"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "FunnelLeadForm" ADD CONSTRAINT "FunnelLeadForm_welcomeFlowTelegramId_Flow_id_fkey" FOREIGN KEY ("welcomeFlowTelegramId") REFERENCES "Flow"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "FunnelLeadForm" ADD CONSTRAINT "FunnelLeadForm_welcomeFlowMaxId_Flow_id_fkey" FOREIGN KEY ("welcomeFlowMaxId") REFERENCES "Flow"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "FunnelLeadSubmission" ADD CONSTRAINT "FunnelLeadSubmission_workspaceId_Workspace_id_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "FunnelLeadSubmission" ADD CONSTRAINT "FunnelLeadSubmission_formId_FunnelLeadForm_id_fkey" FOREIGN KEY ("formId") REFERENCES "FunnelLeadForm"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "FunnelLeadSubmission" ADD CONSTRAINT "FunnelLeadSubmission_contactId_Contact_id_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "FunnelLeadSubmission" ADD CONSTRAINT "FunnelLeadSubmission_contactInboxId_ContactInbox_id_fkey" FOREIGN KEY ("contactInboxId") REFERENCES "ContactInbox"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "IntegrationMax" ADD CONSTRAINT "IntegrationMax_workspaceId_Workspace_id_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "IntegrationMax" ADD CONSTRAINT "IntegrationMax_inboxId_Inbox_id_fkey" FOREIGN KEY ("inboxId") REFERENCES "Inbox"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "WebinarEnrollment" ADD CONSTRAINT "WebinarEnrollment_workspaceId_Workspace_id_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "WebinarEnrollment" ADD CONSTRAINT "WebinarEnrollment_eventId_WebinarEvent_id_fkey" FOREIGN KEY ("eventId") REFERENCES "WebinarEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "WebinarEnrollment" ADD CONSTRAINT "WebinarEnrollment_contactId_Contact_id_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "WebinarEnrollment" ADD CONSTRAINT "WebinarEnrollment_contactInboxId_ContactInbox_id_fkey" FOREIGN KEY ("contactInboxId") REFERENCES "ContactInbox"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "WebinarEvent" ADD CONSTRAINT "WebinarEvent_workspaceId_Workspace_id_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "WebinarEvent" ADD CONSTRAINT "WebinarEvent_telegramInboxId_Inbox_id_fkey" FOREIGN KEY ("telegramInboxId") REFERENCES "Inbox"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "WebinarEvent" ADD CONSTRAINT "WebinarEvent_maxInboxId_Inbox_id_fkey" FOREIGN KEY ("maxInboxId") REFERENCES "Inbox"("id") ON DELETE SET NULL ON UPDATE CASCADE;