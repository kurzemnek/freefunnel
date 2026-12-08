ALTER TABLE "FunnelLeadForm" ADD COLUMN "kind" text DEFAULT 'embed_form' NOT NULL;--> statement-breakpoint
ALTER TABLE "FunnelLeadForm" ADD COLUMN "miniLandingConfig" jsonb;--> statement-breakpoint
ALTER TABLE "FunnelLeadForm" ADD COLUMN "vkPixelId" text;--> statement-breakpoint
ALTER TABLE "FunnelLeadForm" ADD COLUMN "viewsCount" integer DEFAULT 0 NOT NULL;