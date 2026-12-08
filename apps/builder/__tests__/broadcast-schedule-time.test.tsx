import { NextIntlClientProvider } from "next-intl"
import { renderToStaticMarkup } from "react-dom/server"
import { expect, test } from "vitest"
import { BroadcastScheduleTime } from "@/features/broadcasts/components/broadcast-schedule-time"

const render = (timeZone: string, value: Date | string) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="ru" messages={{}} timeZone={timeZone}>
      <BroadcastScheduleTime value={value} />
    </NextIntlClientProvider>,
  )
test("renders the same scheduled date across server/browser process zones using the user's explicit zone", () => {
  const previous = process.env.TZ
  try {
    process.env.TZ = "UTC"
    const server = render("Europe/Moscow", new Date("2026-10-18T19:18:00.000Z"))
    process.env.TZ = "Pacific/Honolulu"
    const browser = render("Europe/Moscow", "2026-10-18T19:18:00.000Z")
    expect(server).toBe(browser)
    expect(server).toContain("22:18")
    expect(server).toContain("18.10.2026")
    expect(server).toContain('dateTime="2026-10-18T19:18:00.000Z"')
  } finally {
    if (previous === undefined) {
      delete process.env.TZ
    } else {
      process.env.TZ = previous
    }
  }
})
test("honors the selected user zone rather than fixing every viewer to Moscow", () => {
  expect(render("UTC", "2026-10-18T19:18:00.000Z")).toContain("19:18")
})
