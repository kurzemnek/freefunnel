import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, test } from "vitest"
import {
  renderSafeMessageText,
  stripMessagePreviewHtml,
} from "@/features/messages/lib/format-message-html"
import {
  getContactInitials,
  resolveContactInboxDisplayChannel,
  ruAccusative,
} from "@/lib/ru-feature-label"

let container: HTMLDivElement | null = null
let root: Root | null = null

function renderNodes(node: React.ReactNode) {
  container = document.createElement("div")
  document.body.appendChild(container)
  root = createRoot(container)
  act(() => {
    root?.render(<div>{node}</div>)
  })
  return container
}

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
})

afterEach(() => {
  if (root) {
    act(() => {
      root?.unmount()
    })
  }
  container?.remove()
  container = null
  root = null
})

describe("format-message-html", () => {
  test("strips Telegram/MAX inline HTML tags and tofu characters in previews", () => {
    expect(
      stripMessagePreviewHtml(
        '\uFFFD<b>Ваш гайд по автоворонкам</b><br/>Скачать: <a href="https://bot.company.ru">PDF &amp; чек-лист</a>',
      ),
    ).toBe("Ваш гайд по автоворонкам Скачать: PDF & чек-лист")
  })

  test("preserves plain non-HTML angle brackets in previews", () => {
    expect(stripMessagePreviewHtml("2 < 3 &amp; x > 1")).toBe(
      "2 < 3 &amp; x > 1",
    )
  })

  test("renders safe closed inline tags into real React elements", () => {
    const el = renderNodes(
      renderSafeMessageText(
        '<b>Гайд</b> <i>готов</i>, <u>проверьте</u> <s>старую</s> <code>PDF</code><br><a href="https://bot.company.ru/guide?x=1&amp;y=2">Открыть</a>',
      ),
    )

    expect(el.querySelector("strong")?.textContent).toBe("Гайд")
    expect(el.querySelector("em")?.textContent).toBe("готов")
    expect(el.querySelector("span.underline")?.textContent).toBe("проверьте")
    expect(el.querySelector("s")?.textContent).toBe("старую")
    expect(el.querySelector("code")?.textContent).toBe("PDF")
    expect(el.querySelector("br")).not.toBeNull()
    const anchor = el.querySelector("a")
    expect(anchor?.getAttribute("href")).toBe(
      "https://bot.company.ru/guide?x=1&y=2",
    )
    expect(anchor?.getAttribute("rel")).toBe("noopener noreferrer")
    expect(anchor?.textContent).toBe("Открыть")
  })

  test("never executes or creates elements for unsafe tags or javascript: URLs", () => {
    const el = renderNodes(
      renderSafeMessageText(
        '<b>Безопасно</b> <script>alert(1)</script> <a href="javascript:alert(1)">клик</a>',
      ),
    )

    expect(el.querySelector("script")).toBeNull()
    expect(el.querySelector("a")).toBeNull()
    expect(el.textContent).toBe(
      'Безопасно <script>alert(1)</script> <a href="javascript:alert(1)">клик</a>',
    )
  })

  test("keeps unclosed tags as plain text", () => {
    const el = renderNodes(renderSafeMessageText("<b>Незакрытый тег"))
    expect(el.querySelector("strong")).toBeNull()
    expect(el.textContent).toBe("<b>Незакрытый тег")
  })
})

describe("ru-feature-label helpers", () => {
  test("inflects Russian nominative and plural feature nouns to accusative lowercase", () => {
    expect(ruAccusative("Папка")).toBe("папку")
    expect(ruAccusative("Сценарий")).toBe("сценарий")
    expect(ruAccusative("Подписчик")).toBe("подписчика")
    expect(ruAccusative("Рассылка")).toBe("рассылку")
    expect(ruAccusative("Цепочки")).toBe("цепочку")
    expect(ruAccusative("Ссылки-редиректы")).toBe("ссылку-редирект")
    expect(ruAccusative("Ссылка с меткой")).toBe("ссылку с меткой")
    expect(ruAccusative("QR-код")).toBe("QR-код")
    expect(ruAccusative("Участник")).toBe("участника")
    expect(ruAccusative("Folder", "en")).toBe("Folder")
  })

  test("computes 2-word uppercase contact initials", () => {
    expect(getContactInitials("Олег Громов")).toBe("ОГ")
    expect(getContactInitials("Анна Хромова")).toBe("АХ")
    expect(getContactInitials("Радик Валеев")).toBe("РВ")
    expect(getContactInitials("Олег")).toBe("О")
    expect(getContactInitials("")).toBe("?")
  })

  test("infers messenger channel icon from API inbox name prefix", () => {
    expect(
      resolveContactInboxDisplayChannel({
        channel: "api",
        inbox: { channel: "api", name: "Telegram · Отдел продаж" },
      }),
    ).toBe("telegram")
    expect(
      resolveContactInboxDisplayChannel({
        channel: "api",
        inbox: { channel: "api", name: "MAX · Основной бот" },
      }),
    ).toBe("max")
    expect(
      resolveContactInboxDisplayChannel({
        channel: "api",
        inbox: { channel: "api", name: "Custom Webhook" },
      }),
    ).toBe("api")
  })
})
