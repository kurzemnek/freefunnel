// @vitest-environment node

import { describe, expect, test } from "vitest"
import { resolveLocalizedNodeTitle } from "../src/features/flows/react-flow/nodes/localize-node-title"

describe("resolveLocalizedNodeTitle", () => {
  test("translates default English DSL node titles using localized label", () => {
    expect(
      resolveLocalizedNodeTitle("Send Message", "Отправить сообщение"),
    ).toBe("Отправить сообщение")
    expect(
      resolveLocalizedNodeTitle("Send Message #2", "Отправить сообщение"),
    ).toBe("Отправить сообщение #2")
    expect(resolveLocalizedNodeTitle("Condition", "Условие")).toBe("Условие")
  })

  test("preserves user-authored custom node names", () => {
    expect(
      resolveLocalizedNodeTitle("Приветствие", "Отправить сообщение"),
    ).toBe("Приветствие")
    expect(
      resolveLocalizedNodeTitle("Пост 1 · Программа", "Отправить сообщение"),
    ).toBe("Пост 1 · Программа")
  })
})
