import { defineRelationsPart } from "drizzle-orm"
// biome-ignore lint/performance/noNamespaceImport: drizzle schema
import * as schema from "../schema"

export const ruIntegrationRelations = defineRelationsPart(schema, (r) => ({
  ruIntegrationRuleModel: {
    workspace: r.one.workspaceModel({
      from: r.ruIntegrationRuleModel.workspaceId,
      to: r.workspaceModel.id,
      optional: false,
    }),
    events: r.many.ruIntegrationEventModel({
      from: r.ruIntegrationRuleModel.id,
      to: r.ruIntegrationEventModel.ruleId,
    }),
  },
  ruIntegrationEventModel: {
    workspace: r.one.workspaceModel({
      from: r.ruIntegrationEventModel.workspaceId,
      to: r.workspaceModel.id,
      optional: false,
    }),
    rule: r.one.ruIntegrationRuleModel({
      from: r.ruIntegrationEventModel.ruleId,
      to: r.ruIntegrationRuleModel.id,
      optional: false,
    }),
    contact: r.one.contactModel({
      from: r.ruIntegrationEventModel.contactId,
      to: r.contactModel.id,
    }),
  },
}))
