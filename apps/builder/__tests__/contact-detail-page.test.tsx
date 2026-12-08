// @vitest-environment node

import { renderToStaticMarkup } from "react-dom/server"
import { beforeEach, describe, expect, test, vi } from "vitest"

const {
  mockContactFindFirst,
  mockConversationFindFirst,
  mockNotFound,
  mockRedirect,
  mockRequireContactPermissionScope,
  mockRequireContactsAccess,
} = vi.hoisted(() => ({
  mockContactFindFirst: vi.fn(),
  mockConversationFindFirst: vi.fn(),
  mockNotFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND")
  }),
  mockRedirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`)
  }),
  mockRequireContactPermissionScope: vi.fn(),
  mockRequireContactsAccess: vi.fn(),
}))

vi.mock("next/navigation", () => ({
  notFound: mockNotFound,
  redirect: mockRedirect,
}))

vi.mock("@chatbotx.io/database/client", () => ({
  db: {
    query: {
      contactModel: { findFirst: mockContactFindFirst },
      conversationModel: { findFirst: mockConversationFindFirst },
    },
  },
}))

vi.mock("@/lib/auth/require-workspace-permission", () => ({
  requireContactsAccess: mockRequireContactsAccess,
}))

vi.mock("@/features/contacts/permissions", () => ({
  maskContactEmailAndPhone: <
    T extends { email?: string | null; phoneNumber?: string | null },
  >(
    c: T,
  ) => ({
    ...c,
    email: "***",
    phoneNumber: "***",
  }),
  requireContactPermissionScope: mockRequireContactPermissionScope,
}))

const { default: ContactDetailPage } = await import(
  "../src/app/space/[workspaceId]/contacts/[contactId]/page"
)

const WORKSPACE_ID = "11756075713216512"
const CONTACT_ID = "98765432101234567"

describe("ContactDetailPage (/space/[workspaceId]/contacts/[contactId])", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockRequireContactsAccess.mockResolvedValue(undefined)
    mockRequireContactPermissionScope.mockResolvedValue({
      canViewEmailAndPhone: true,
    })
  })

  test("returns notFound when contact does not exist in workspace", async () => {
    mockContactFindFirst.mockResolvedValue(undefined)

    await expect(
      ContactDetailPage({
        params: Promise.resolve({
          workspaceId: WORKSPACE_ID,
          contactId: CONTACT_ID,
        }),
      }),
    ).rejects.toThrow("NEXT_NOT_FOUND")
  })

  test("redirects to inbox conversation when contact has a conversation", async () => {
    mockContactFindFirst.mockResolvedValue({
      id: CONTACT_ID,
      workspaceId: WORKSPACE_ID,
      fullName: "Иван Петров",
      firstName: "Иван",
      lastName: "Петров",
      phoneNumber: "+79991234567",
      email: "ivan@example.ru",
      createdAt: new Date("2026-12-01T10:00:00Z"),
      tags: [],
      contactNotes: [],
    })
    mockConversationFindFirst.mockResolvedValue({ id: "conv-42" })

    await expect(
      ContactDetailPage({
        params: Promise.resolve({
          workspaceId: WORKSPACE_ID,
          contactId: CONTACT_ID,
        }),
      }),
    ).rejects.toThrow(
      `NEXT_REDIRECT:/space/${WORKSPACE_ID}/inbox?conversationId=conv-42`,
    )
  })

  test("renders server CRM card when contact has no conversation yet", async () => {
    mockContactFindFirst.mockResolvedValue({
      id: CONTACT_ID,
      workspaceId: WORKSPACE_ID,
      fullName: "Анна Смирнова",
      firstName: "Анна",
      lastName: "Смирнова",
      phoneNumber: "+79990001122",
      email: "anna@example.ru",
      createdAt: new Date("2026-12-05T12:30:00Z"),
      tags: [
        { id: "t-1", name: "Вебинар", deletedAt: null },
        { id: "t-2", name: "Удалённый", deletedAt: new Date() },
      ],
      contactNotes: [
        {
          id: "n-1",
          text: "Оставила заявку с лендинга",
          createdAt: new Date("2026-12-05T12:31:00Z"),
        },
      ],
    })
    mockConversationFindFirst.mockResolvedValue(undefined)

    const element = await ContactDetailPage({
      params: Promise.resolve({
        workspaceId: WORKSPACE_ID,
        contactId: CONTACT_ID,
      }),
    })
    const html = renderToStaticMarkup(element)

    expect(html).toContain("Анна Смирнова")
    expect(html).toContain("+79990001122")
    expect(html).toContain("anna@example.ru")
    expect(html).toContain("Вебинар")
    expect(html).not.toContain("Удалённый")
    expect(html).toContain("Оставила заявку с лендинга")
    expect(html).toContain(`/space/${WORKSPACE_ID}/contacts`)
  })
})
