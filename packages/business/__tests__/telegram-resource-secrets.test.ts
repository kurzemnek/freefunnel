import { expect, test } from "vitest"
import { integrationTelegramResource } from "../src/integration-telegram/schema"

test("public Telegram resource strips bot and webhook credentials while retaining channel identity", () => {
  const data = integrationTelegramResource.parse({
    id: "1",
    inboxId: "2",
    workspaceId: "3",
    createdAt: new Date(),
    updatedAt: new Date(),
    botId: "bot-1",
    name: "qa",
    auth: {
      secretText: "private-bot-token",
      metadata: { webhookSecretToken: "private-webhook-secret" },
    },
  })
  expect(data).toMatchObject({
    id: "1",
    inboxId: "2",
    workspaceId: "3",
    botId: "bot-1",
    name: "qa",
  })
  expect(data).not.toHaveProperty("auth")
  expect(JSON.stringify(data)).not.toContain("private-")
})
