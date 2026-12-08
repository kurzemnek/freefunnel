import { describe, expect, it } from "vitest"
import {
  computeWebinarSchedule,
  createWebinarEventRequest,
  DEFAULT_WEBINAR_LATE_POLICY,
  DEFAULT_WEBINAR_REMINDERS,
  DEFAULT_WEBINAR_WARMUP,
  localWallTimeToUtc,
  recomputeScheduleOnReschedule,
  updateWebinarEventRequest,
  webinarLatePolicySchema,
} from "../src/webinar-calendar"

describe("webinar-calendar scheduler & schema validation", () => {
  const liveStartUtc = new Date("2026-12-15T16:00:00.000Z") // 19:00 Europe/Moscow

  it("distributes multi-day warmup inside Moscow quiet hours (10:00-21:00) and schedules all reminders", () => {
    const enrolledAt = new Date("2026-12-10T09:00:00.000Z") // 5 days before start
    const schedule = computeWebinarSchedule({
      mode: "live",
      startsAt: liveStartUtc,
      enrolledAt,
      timezone: "Europe/Moscow",
      roomUrl: "https://pruffme.com/room/seva-live",
      replayStartsAt: new Date("2026-12-16T16:00:00.000Z"),
      replayRoomUrl: "https://pruffme.com/room/seva-replay",
      replayInviteText: "Запись и повтор эфира уже открыты:",
      warmupSteps: DEFAULT_WEBINAR_WARMUP,
      serviceReminders: DEFAULT_WEBINAR_REMINDERS,
      latePolicy: DEFAULT_WEBINAR_LATE_POLICY,
    })

    const pending = schedule.slots.filter((s) => s.status === "pending")
    expect(pending.length).toBe(1 + 2 + 4 + 1) // welcome + 2 warmups + 4 reminders + 1 replay

    const warmups = schedule.slots.filter((s) => s.kind === "warmup")
    for (const w of warmups) {
      expect(w.status).toBe("pending")
      const mskHour = Number(
        new Intl.DateTimeFormat("en-GB", {
          timeZone: "Europe/Moscow",
          hour: "2-digit",
          hourCycle: "h23",
        }).format(new Date(w.dueAt)),
      )
      expect(mskHour).toBeGreaterThanOrEqual(10)
      expect(mskHour).toBeLessThan(21)
    }
  })

  it("compresses warmup with >= 2h spacing for same-day registrants without colliding with -60m reminder", () => {
    // 13:30 MSK -> 5.5 hours before 19:00 MSK
    const enrolledAt = new Date("2026-12-15T10:30:00.000Z")
    const schedule = computeWebinarSchedule({
      mode: "live",
      startsAt: liveStartUtc,
      enrolledAt,
      timezone: "Europe/Moscow",
      roomUrl: "https://pruffme.com/room/seva-live",
      warmupSteps: [
        ...DEFAULT_WEBINAR_WARMUP,
        {
          id: "warmup_3",
          title: "Чек-лист до эфира",
          text: "Третий прогрев (не влезет в окно до -75m и будет пропущен)",
        },
      ],
      serviceReminders: DEFAULT_WEBINAR_REMINDERS,
      latePolicy: DEFAULT_WEBINAR_LATE_POLICY,
    })

    const warmups = schedule.slots.filter((s) => s.kind === "warmup")
    expect(warmups[0]?.status).toBe("pending")
    expect(warmups[1]?.status).toBe("pending")
    expect(warmups[2]?.status).toBe("skipped_past")

    const firstDue = warmups[0]?.dueAt ?? ""
    const secondDue = warmups[1]?.dueAt ?? ""
    const diffMinutes =
      (new Date(secondDue).getTime() - new Date(firstDue).getTime()) / 60_000
    expect(diffMinutes).toBeGreaterThanOrEqual(120)
  })

  it("switches to ultra-late direct room entry and skips past reminders when < 90m before start", () => {
    // 18:40 MSK -> 20 minutes before 19:00 MSK
    const enrolledAt = new Date("2026-12-15T15:40:00.000Z")
    const schedule = computeWebinarSchedule({
      mode: "live",
      startsAt: liveStartUtc,
      enrolledAt,
      timezone: "Europe/Moscow",
      roomUrl: "https://pruffme.com/room/seva-live",
      warmupSteps: DEFAULT_WEBINAR_WARMUP,
      serviceReminders: DEFAULT_WEBINAR_REMINDERS,
      latePolicy: DEFAULT_WEBINAR_LATE_POLICY,
    })

    expect(schedule.slots[0]?.slotKey).toBe("welcome:ultra_late")
    expect(schedule.slots[0]?.buttons?.[0]?.url).toBe(
      "https://pruffme.com/room/seva-live",
    )

    for (const w of schedule.slots.filter((s) => s.kind === "warmup")) {
      expect(w.status).toBe("skipped_past")
    }

    const rem60 = schedule.slots.find(
      (s) => s.slotKey === "reminder:rem_minus_60",
    )
    const rem15 = schedule.slots.find(
      (s) => s.slotKey === "reminder:rem_minus_15",
    )
    expect(rem60?.status).toBe("skipped_past")
    expect(rem15?.status).toBe("pending")
  })

  it("rolls autowebinar to tomorrow's local HH:mm when registrant arrives 5 minutes before today's run", () => {
    const enrolledAt = new Date("2026-12-15T15:55:00.000Z") // 18:55 MSK
    const schedule = computeWebinarSchedule({
      mode: "autowebinar",
      startsAt: liveStartUtc, // 19:00 MSK template
      enrolledAt,
      timezone: "Europe/Moscow",
      roomUrl: "https://bizon365.ru/room/auto",
      warmupSteps: DEFAULT_WEBINAR_WARMUP,
      serviceReminders: DEFAULT_WEBINAR_REMINDERS,
      latePolicy: DEFAULT_WEBINAR_LATE_POLICY,
    })

    expect(schedule.effectiveStartsAt.toISOString()).toBe(
      "2026-12-16T16:00:00.000Z",
    )
  })

  it("preserves already-sent slots on 1-click webinar reschedule and updates pending room URLs", () => {
    const enrolledAt = new Date("2026-12-10T09:00:00.000Z")
    const initial = computeWebinarSchedule({
      mode: "live",
      startsAt: liveStartUtc,
      enrolledAt,
      timezone: "Europe/Moscow",
      roomUrl: "https://old-room.example/1",
      warmupSteps: DEFAULT_WEBINAR_WARMUP,
      serviceReminders: DEFAULT_WEBINAR_REMINDERS,
      latePolicy: DEFAULT_WEBINAR_LATE_POLICY,
    })

    const existingSlots = initial.slots.map((slot) =>
      slot.slotKey === "welcome:standard" || slot.slotKey === "warmup:warmup_1"
        ? {
            ...slot,
            status: "sent" as const,
            providerMessageId: "msg-101",
            sentAt: "2026-12-10T09:01:00.000Z",
          }
        : slot,
    )

    const movedStartUtc = new Date("2026-12-20T17:00:00.000Z")
    const recomputed = recomputeScheduleOnReschedule({
      existingSlots,
      rescheduledAt: new Date("2026-12-12T10:00:00.000Z"),
      scheduleInput: {
        mode: "live",
        startsAt: movedStartUtc,
        timezone: "Europe/Moscow",
        roomUrl: "https://new-room.example/2",
        warmupSteps: DEFAULT_WEBINAR_WARMUP,
        serviceReminders: DEFAULT_WEBINAR_REMINDERS,
        latePolicy: DEFAULT_WEBINAR_LATE_POLICY,
      },
    })

    const sentSlots = recomputed.slots.filter((s) => s.status === "sent")
    expect(sentSlots).toHaveLength(2)
    expect(
      recomputed.slots.filter((s) => s.slotKey.startsWith("welcome:")),
    ).toHaveLength(1)

    const startReminder = recomputed.slots.find(
      (s) => s.slotKey === "reminder:rem_start_0",
    )
    expect(startReminder?.dueAt).toBe("2026-12-20T17:00:00.000Z")
    expect(startReminder?.buttons?.[0]?.url).toBe("https://new-room.example/2")
  })

  it("computes exact UTC wall time across DST transitions via 2-pass offset refinement and falls back safely on malformed legacy timezone", () => {
    // 2026-03-08 is US spring-forward day (EST -5h -> EDT -4h at 02:00 local / 07:00Z).
    // 03:30 local in America/New_York is EDT (-4h) = 07:30:00.000Z (a 1-pass guess at 03:30Z sees EST -5h and wrongly yields 08:30Z).
    const nyPostSpringForward = localWallTimeToUtc(
      { year: 2026, month: 3, day: 8, hour: 3, minute: 30 },
      "America/New_York",
    )
    expect(nyPostSpringForward.toISOString()).toBe("2026-03-08T07:30:00.000Z")

    // Legacy malformed timezone in DB should fall back to Europe/Moscow (+3h) instead of throwing RangeError
    const fallbackUtc = localWallTimeToUtc(
      { year: 2026, month: 12, day: 15, hour: 19, minute: 0 },
      "INVALID_LEGACY_TZ",
    )
    expect(fallbackUtc.toISOString()).toBe("2026-12-15T16:00:00.000Z")
  })

  it("enforces http/https URLs, valid IANA timezones, and quietWindowStartHour < quietWindowEndHour", () => {
    expect(
      createWebinarEventRequest.safeParse({
        name: "Test",
        slug: "test-webinar",
        startsAt: "2026-12-20T16:00:00.000Z",
        timezone: "MSK",
        roomUrl: "https://room.example.ru/1",
      }).success,
    ).toBe(false)

    expect(
      createWebinarEventRequest.safeParse({
        name: "Test",
        slug: "test-webinar",
        startsAt: "2026-12-20T16:00:00.000Z",
        timezone: "Europe/Moscow",
        roomUrl: "javascript:alert(1)",
      }).success,
    ).toBe(false)

    expect(
      webinarLatePolicySchema.safeParse({
        ...DEFAULT_WEBINAR_LATE_POLICY,
        quietWindowStartHour: 21,
        quietWindowEndHour: 10,
      }).success,
    ).toBe(false)

    const partialUpdate = updateWebinarEventRequest.parse({
      id: "987654321",
      status: "paused",
    })
    expect(partialUpdate.id).toBe("987654321")
    expect(partialUpdate.status).toBe("paused")
    expect(partialUpdate.mode).toBeUndefined()
    expect(partialUpdate.warmupSteps).toBeUndefined()
  })
})
