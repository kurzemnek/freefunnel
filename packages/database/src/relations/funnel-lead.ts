import { defineRelationsPart } from "drizzle-orm"
// biome-ignore lint/performance/noNamespaceImport: drizzle schema
import * as schema from "../schema"

export const funnelLeadRelations = defineRelationsPart(schema, (r) => ({
  funnelLeadFormModel: {
    workspace: r.one.workspaceModel({
      from: r.funnelLeadFormModel.workspaceId,
      to: r.workspaceModel.id,
      optional: false,
    }),
    submissions: r.many.funnelLeadSubmissionModel({
      from: r.funnelLeadFormModel.id,
      to: r.funnelLeadSubmissionModel.formId,
    }),
  },
  funnelLeadSubmissionModel: {
    workspace: r.one.workspaceModel({
      from: r.funnelLeadSubmissionModel.workspaceId,
      to: r.workspaceModel.id,
      optional: false,
    }),
    form: r.one.funnelLeadFormModel({
      from: r.funnelLeadSubmissionModel.formId,
      to: r.funnelLeadFormModel.id,
      optional: false,
    }),
    contact: r.one.contactModel({
      from: r.funnelLeadSubmissionModel.contactId,
      to: r.contactModel.id,
    }),
    contactInbox: r.one.contactInboxModel({
      from: r.funnelLeadSubmissionModel.contactInboxId,
      to: r.contactInboxModel.id,
    }),
  },
}))
