import { buttonTypes } from "@chatbotx.io/flow-config"
import { beforeEach, describe, expect, test, vi } from "vitest"

const { mockPostSignedEnvelope } = vi.hoisted(() => ({
  mockPostSignedEnvelope: vi.fn(),
}))

vi.mock("../src/lib/delivery", () => ({
  postSignedEnvelope: mockPostSignedEnvelope,
}))

const { sendFlowStep } = await import(
  "../src/handlers/message/outgoing-message"
)
const { receiveMessage } = await import(
  "../src/handlers/message/incoming-message"
)

const ctx = {
  auth: {
    callbackUrl: "https://example.com/callback",
    signingSecret: "secret",
  },
} as never

const contact = { id: "contact-1", sourceId: "source-1" } as never

describe("API channel flow identity, buttons, and ref attribution", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockPostSignedEnvelope.mockResolvedValue({ messageId: "m_99" })
  })

  test("includes flow identity and preserves sendText step buttons on wire", async () => {
    await sendFlowStep({
      ctx,
      data: {
        flowId: "flow-1855",
        contact,
        quickReplies: [
          {
            id: "qr-1",
            label: "Помощь",
            buttonType: "postback",
            postback: "help",
          },
        ],
        step: {
          id: "step-room",
          nodeId: "node-evening",
          stepType: "sendText",
          text: "Через 5 минут — повтор вебинара",
          buttons: [
            {
              id: "btn-room",
              label: "Войти на вебинар",
              buttonType: buttonTypes.enum.openWebsite,
              beforeStep: { url: "https://start.bizon365.ru/room/test" },
            },
            {
              id: "btn-next",
              label: "Напомнить",
              buttonType: buttonTypes.enum.gotoNode,
            },
          ],
        },
      },
    } as never)

    const [{ envelope }] = mockPostSignedEnvelope.mock.calls[0]
    expect(envelope.flow).toEqual({
      flowId: "flow-1855",
      nodeId: "node-evening",
      stepId: "step-room",
      stepType: "sendText",
    })
    expect(envelope.message.quickReplies).toHaveLength(3)
    expect(envelope.message.quickReplies[0]).toEqual({
      id: "btn-room",
      label: "Войти на вебинар",
      buttonType: "url",
      url: "https://start.bizon365.ru/room/test",
    })
    expect(envelope.message.quickReplies[1].buttonType).toBe("postback")
    expect(envelope.message.quickReplies[2].id).toBe("qr-1")
  })

  test("extracts deep-link ref from /start payload in receiveMessage", async () => {
    const parsed = await receiveMessage({
      data: {
        integrationType: "api",
        integrationIdentifier: "inbox-1",
        payload: {
          contact: { sourceId: "tg_777" },
          message: { sourceId: "msg_1", text: "/start reg_abc123" },
        },
      },
    })
    expect(parsed.ref).toBe("reg_abc123")
  })
})
