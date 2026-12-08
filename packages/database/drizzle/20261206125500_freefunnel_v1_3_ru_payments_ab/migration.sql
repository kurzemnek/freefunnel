CREATE TABLE "RuIntegrationEvent" (
	"id" bigint PRIMARY KEY,
	"createdAt" timestamp(6) with time zone DEFAULT now() NOT NULL,
	"updatedAt" timestamp(6) with time zone DEFAULT now() NOT NULL,
	"workspaceId" bigint NOT NULL,
	"ruleId" bigint NOT NULL,
	"externalId" text NOT NULL,
	"status" text NOT NULL,
	"amount" text,
	"currency" text,
	"buyerIdentifier" text,
	"contactId" bigint,
	"summary" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "RuIntegrationRule" (
	"id" bigint PRIMARY KEY,
	"createdAt" timestamp(6) with time zone DEFAULT now() NOT NULL,
	"updatedAt" timestamp(6) with time zone DEFAULT now() NOT NULL,
	"workspaceId" bigint NOT NULL,
	"kind" text NOT NULL,
	"provider" text NOT NULL,
	"name" text NOT NULL,
	"webhookToken" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"encryptedSecret" jsonb,
	"assignTagId" bigint,
	"triggerFlowId" bigint,
	"config" jsonb DEFAULT '{}' NOT NULL,
	"eventsCount" integer DEFAULT 0 NOT NULL,
	"lastEventAt" timestamp(6) with time zone,
	"lastError" text
);
--> statement-breakpoint
ALTER TABLE "FunnelLeadForm" ADD COLUMN "viewsVariantB" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "FunnelLeadSubmission" ADD COLUMN "abVariant" text;--> statement-breakpoint
CREATE UNIQUE INDEX "RuIntegrationEvent_ruleId_externalId_key" ON "RuIntegrationEvent" ("ruleId","externalId");--> statement-breakpoint
CREATE INDEX "RuIntegrationEvent_workspaceId_createdAt_idx" ON "RuIntegrationEvent" ("workspaceId","createdAt" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "RuIntegrationRule_webhookToken_key" ON "RuIntegrationRule" ("webhookToken");--> statement-breakpoint
CREATE INDEX "RuIntegrationRule_workspaceId_idx" ON "RuIntegrationRule" ("workspaceId");--> statement-breakpoint
ALTER TABLE "RuIntegrationEvent" ADD CONSTRAINT "RuIntegrationEvent_workspaceId_Workspace_id_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "RuIntegrationEvent" ADD CONSTRAINT "RuIntegrationEvent_ruleId_RuIntegrationRule_id_fkey" FOREIGN KEY ("ruleId") REFERENCES "RuIntegrationRule"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "RuIntegrationEvent" ADD CONSTRAINT "RuIntegrationEvent_contactId_Contact_id_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "RuIntegrationRule" ADD CONSTRAINT "RuIntegrationRule_workspaceId_Workspace_id_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "RuIntegrationRule" ADD CONSTRAINT "RuIntegrationRule_assignTagId_Tag_id_fkey" FOREIGN KEY ("assignTagId") REFERENCES "Tag"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "RuIntegrationRule" ADD CONSTRAINT "RuIntegrationRule_triggerFlowId_Flow_id_fkey" FOREIGN KEY ("triggerFlowId") REFERENCES "Flow"("id") ON DELETE SET NULL ON UPDATE CASCADE;