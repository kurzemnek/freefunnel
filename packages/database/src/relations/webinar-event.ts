import { defineRelationsPart } from "drizzle-orm"
// biome-ignore lint/performance/noNamespaceImport: drizzle schema
import * as schema from "../schema"

export const webinarEventRelations = defineRelationsPart(schema, (r) => ({
  webinarEventModel: {
    workspace: r.one.workspaceModel({
      from: r.webinarEventModel.workspaceId,
      to: r.workspaceModel.id,
      optional: false,
    }),
    enrollments: r.many.webinarEnrollmentModel({
      from: r.webinarEventModel.id,
      to: r.webinarEnrollmentModel.eventId,
    }),
  },
  webinarEnrollmentModel: {
    workspace: r.one.workspaceModel({
      from: r.webinarEnrollmentModel.workspaceId,
      to: r.workspaceModel.id,
      optional: false,
    }),
    event: r.one.webinarEventModel({
      from: r.webinarEnrollmentModel.eventId,
      to: r.webinarEventModel.id,
      optional: false,
    }),
    contact: r.one.contactModel({
      from: r.webinarEnrollmentModel.contactId,
      to: r.contactModel.id,
      optional: false,
    }),
    contactInbox: r.one.contactInboxModel({
      from: r.webinarEnrollmentModel.contactInboxId,
      to: r.contactInboxModel.id,
      optional: false,
    }),
  },
}))
