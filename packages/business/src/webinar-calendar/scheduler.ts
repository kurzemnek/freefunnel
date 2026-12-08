import type {
  WebinarLatePolicy,
  WebinarReminderStep,
  WebinarScheduledSlot,
  WebinarSlotButton,
  WebinarWarmupStep,
} from "@chatbotx.io/database/schema"

const DEFAULT_FALLBACK_TIMEZONE = "Europe/Moscow"

export type WebinarScheduleInput = {
  mode: "live" | "autowebinar"
  startsAt: Date
  enrolledAt: Date
  timezone: string
  roomUrl: string
  replayStartsAt?: Date | null
  replayRoomUrl?: string | null
  replayInviteText?: string | null
  warmupSteps: Array<
    WebinarWarmupStep & {
      attachmentUrl?: string | null
      ctaUrl?: string | null
    }
  >
  serviceReminders: Array<
    WebinarReminderStep & {
      attachmentUrl?: string | null
      ctaUrl?: string | null
    }
  >
  latePolicy: WebinarLatePolicy
}

export type ComputedWebinarSchedule = {
  effectiveStartsAt: Date
  slots: WebinarScheduledSlot[]
  nextDueAt: Date | null
}

type LocalParts = {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
}

function createSafeFormatter(timeZone: string): Intl.DateTimeFormat {
  const candidate = timeZone?.trim() || DEFAULT_FALLBACK_TIMEZONE
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: candidate,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    })
  } catch {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: DEFAULT_FALLBACK_TIMEZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    })
  }
}

function getLocalParts(date: Date, timeZone: string): LocalParts {
  const formatter = createSafeFormatter(timeZone)
  const parts = formatter.formatToParts(date)
  const map: Record<string, number> = {}
  for (const part of parts) {
    if (part.type !== "literal") {
      map[part.type] = Number.parseInt(part.value, 10)
    }
  }
  return {
    year: map.year ?? 1970,
    month: map.month ?? 1,
    day: map.day ?? 1,
    hour: map.hour === 24 ? 0 : (map.hour ?? 0),
    minute: map.minute ?? 0,
    second: map.second ?? 0,
  }
}

function computeZoneOffsetMsAt(utcMs: number, timeZone: string): number {
  const observed = getLocalParts(new Date(utcMs), timeZone)
  const observedAsUtcMs = Date.UTC(
    observed.year,
    observed.month - 1,
    observed.day,
    observed.hour,
    observed.minute,
    observed.second,
  )
  // Align sub-second precision so offsetMs is an exact second/minute multiple
  const truncatedUtcMs = Math.floor(utcMs / 1000) * 1000
  return observedAsUtcMs - truncatedUtcMs
}

/**
 * Converts wall-clock local date/time in `timeZone` into a UTC `Date`
 * using 2-pass offset refinement so DST spring-forward / fall-back transitions
 * resolve accurately instead of drifting by 1 hour.
 */
export function localWallTimeToUtc(
  local: {
    year: number
    month: number
    day: number
    hour: number
    minute: number
    second?: number
  },
  timeZone: string,
): Date {
  const guessUtcMs = Date.UTC(
    local.year,
    local.month - 1,
    local.day,
    local.hour,
    local.minute,
    local.second ?? 0,
  )
  const firstOffsetMs = computeZoneOffsetMsAt(guessUtcMs, timeZone)
  const firstCandidateMs = guessUtcMs - firstOffsetMs
  const refinedOffsetMs = computeZoneOffsetMsAt(firstCandidateMs, timeZone)
  return new Date(guessUtcMs - refinedOffsetMs)
}

function addLocalDays(
  base: { year: number; month: number; day: number },
  days: number,
): { year: number; month: number; day: number } {
  const d = new Date(Date.UTC(base.year, base.month - 1, base.day + days))
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
  }
}

/**
 * Clamps a timestamp into the local quiet window `[startHour:00, endHour:00]`.
 * If earlier than `startHour`, moves to `startHour:00` the same day.
 * If at/after `endHour`, moves to `startHour:00` the next local day.
 */
export function clampToQuietWindow(
  candidate: Date,
  timeZone: string,
  quietStartHour: number,
  quietEndHour: number,
): Date {
  const parts = getLocalParts(candidate, timeZone)
  const minuteOfDay = parts.hour * 60 + parts.minute
  const startMinute = quietStartHour * 60
  const endMinute = quietEndHour * 60

  if (minuteOfDay < startMinute) {
    return localWallTimeToUtc(
      {
        year: parts.year,
        month: parts.month,
        day: parts.day,
        hour: quietStartHour,
        minute: 0,
      },
      timeZone,
    )
  }

  if (minuteOfDay >= endMinute) {
    const nextDay = addLocalDays(parts, 1)
    return localWallTimeToUtc(
      {
        ...nextDay,
        hour: quietStartHour,
        minute: 0,
      },
      timeZone,
    )
  }

  return candidate
}

export function resolveEffectiveWebinarStart(input: {
  mode: "live" | "autowebinar"
  startsAt: Date
  enrolledAt: Date
  timezone: string
}): Date {
  if (input.mode === "live") {
    return input.startsAt
  }

  // Autowebinar: runs every day at the local HH:mm of `startsAt` in `timezone`.
  const templateParts = getLocalParts(input.startsAt, input.timezone)
  const enrolledParts = getLocalParts(input.enrolledAt, input.timezone)
  const todayCandidate = localWallTimeToUtc(
    {
      year: enrolledParts.year,
      month: enrolledParts.month,
      day: enrolledParts.day,
      hour: templateParts.hour,
      minute: templateParts.minute,
    },
    input.timezone,
  )

  // Give at least 15 minutes lead time before rolling to tomorrow's autowebinar.
  if (todayCandidate.getTime() - input.enrolledAt.getTime() >= 15 * 60_000) {
    return todayCandidate
  }

  const tomorrow = addLocalDays(enrolledParts, 1)
  return localWallTimeToUtc(
    {
      ...tomorrow,
      hour: templateParts.hour,
      minute: templateParts.minute,
    },
    input.timezone,
  )
}

function resolveSlotButtons(
  buttons: WebinarSlotButton[] | undefined,
  roomUrl: string,
  ctaUrl?: string | null,
): Array<{ label: string; url: string }> | undefined {
  if (!buttons || buttons.length === 0) {
    if (ctaUrl?.trim()) {
      return [{ label: "Подробнее", url: ctaUrl.trim() }]
    }
    return
  }
  const resolved = buttons
    .map((btn) => ({
      label: btn.label,
      url: btn.useRoomUrl ? roomUrl : (btn.url ?? roomUrl),
    }))
    .filter((btn) => btn.label.trim().length > 0 && btn.url.trim().length > 0)

  return resolved.length > 0 ? resolved : undefined
}

export function computeNextDueAt(slots: WebinarScheduledSlot[]): Date | null {
  let earliestMs: number | null = null
  for (const slot of slots) {
    if (slot.status !== "pending") {
      continue
    }
    const ms = new Date(slot.dueAt).getTime()
    if (!Number.isNaN(ms) && (earliestMs === null || ms < earliestMs)) {
      earliestMs = ms
    }
  }
  return earliestMs === null ? null : new Date(earliestMs)
}

/**
 * Deterministic webinar slot planner:
 * - Multi-day registrants receive evenly spaced daily warmup inside quiet hours.
 * - Late registrants (< compressBelowHours) get compressed warmup respecting
 *   `minWarmupSpacingMinutes` (default 120m) and quiet hours (`10:00–21:00`).
 * - Ultra-late registrants (<= ultraLateMinutes) get immediate orientation +
 *   direct room button without warmup spam.
 * - Service reminders (`-60m`, `-15m`, `0m`, `+5m`) are never sent retroactively.
 */
export function computeWebinarSchedule(
  input: WebinarScheduleInput,
): ComputedWebinarSchedule {
  const tz = input.timezone || DEFAULT_FALLBACK_TIMEZONE
  const effectiveStartsAt = resolveEffectiveWebinarStart({
    mode: input.mode,
    startsAt: input.startsAt,
    enrolledAt: input.enrolledAt,
    timezone: tz,
  })

  const enrolledMs = input.enrolledAt.getTime()
  const startsMs = effectiveStartsAt.getTime()
  const minutesUntilStart = (startsMs - enrolledMs) / 60_000
  const hoursUntilStart = minutesUntilStart / 60
  const policy = input.latePolicy

  const slots: WebinarScheduledSlot[] = []
  const isUltraLate = minutesUntilStart <= policy.ultraLateMinutes

  // 1. Immediate welcome / orientation slot
  if (isUltraLate) {
    slots.push({
      slotKey: "welcome:ultra_late",
      kind: "welcome",
      title: "Быстрый вход в эфир",
      text: policy.ultraLateWelcomeText || policy.welcomeText,
      buttons: [
        {
          label: "Войти в вебинарную комнату",
          url: input.roomUrl,
        },
      ],
      dueAt: input.enrolledAt.toISOString(),
      status: "pending",
    })
  } else {
    slots.push({
      slotKey: "welcome:standard",
      kind: "welcome",
      title: "Подтверждение регистрации",
      text: policy.welcomeText,
      dueAt: input.enrolledAt.toISOString(),
      status: "pending",
    })
  }

  // 2. Warmup steps
  const spacingMs = Math.max(30, policy.minWarmupSpacingMinutes) * 60_000
  // Stop warmup at least 75 minutes before live start so it never collides with -60m reminder.
  const warmupCutoffMs = startsMs - 75 * 60_000

  if (isUltraLate) {
    for (const step of input.warmupSteps) {
      slots.push({
        slotKey: `warmup:${step.id}`,
        kind: "warmup",
        title: step.title,
        text: step.text,
        imageUrl: step.imageUrl || step.attachmentUrl || null,
        buttons: resolveSlotButtons(step.buttons, input.roomUrl, step.ctaUrl),
        dueAt: input.enrolledAt.toISOString(),
        status: "skipped_past",
      })
    }
  } else if (
    hoursUntilStart >= policy.compressBelowHours &&
    input.warmupSteps.length > 0
  ) {
    // Multi-day distribution across local days before warmupCutoffMs
    let cursorMs = enrolledMs + spacingMs
    const totalSpanMs = warmupCutoffMs - cursorMs
    const stepCount = input.warmupSteps.length

    input.warmupSteps.forEach((step, idx) => {
      const targetRatio = stepCount === 1 ? 0.35 : idx / stepCount
      const idealMs =
        totalSpanMs > 0
          ? cursorMs + Math.floor(totalSpanMs * targetRatio)
          : cursorMs
      let candidate = new Date(Math.max(cursorMs, idealMs))

      if (step.preferredHourLocal !== undefined) {
        const parts = getLocalParts(candidate, tz)
        const preferred = localWallTimeToUtc(
          {
            year: parts.year,
            month: parts.month,
            day: parts.day,
            hour: step.preferredHourLocal,
            minute: 0,
          },
          tz,
        )
        if (preferred.getTime() >= cursorMs) {
          candidate = preferred
        }
      }

      const clamped = clampToQuietWindow(
        candidate,
        tz,
        policy.quietWindowStartHour,
        policy.quietWindowEndHour,
      )

      if (clamped.getTime() <= warmupCutoffMs) {
        slots.push({
          slotKey: `warmup:${step.id}`,
          kind: "warmup",
          title: step.title,
          text: step.text,
          imageUrl: step.imageUrl || step.attachmentUrl || null,
          buttons: resolveSlotButtons(step.buttons, input.roomUrl, step.ctaUrl),
          dueAt: clamped.toISOString(),
          status: "pending",
        })
        cursorMs = clamped.getTime() + spacingMs
      } else {
        slots.push({
          slotKey: `warmup:${step.id}`,
          kind: "warmup",
          title: step.title,
          text: step.text,
          imageUrl: step.imageUrl || step.attachmentUrl || null,
          buttons: resolveSlotButtons(step.buttons, input.roomUrl, step.ctaUrl),
          dueAt: clamped.toISOString(),
          status: "skipped_past",
        })
      }
    })
  } else {
    // Compressed mode (< compressBelowHours): pack sequentially with >= minWarmupSpacingMinutes inside quiet hours
    let cursorMs = enrolledMs + spacingMs
    for (const step of input.warmupSteps) {
      const clamped = clampToQuietWindow(
        new Date(cursorMs),
        tz,
        policy.quietWindowStartHour,
        policy.quietWindowEndHour,
      )
      if (clamped.getTime() <= warmupCutoffMs) {
        slots.push({
          slotKey: `warmup:${step.id}`,
          kind: "warmup",
          title: step.title,
          text: step.text,
          imageUrl: step.imageUrl || step.attachmentUrl || null,
          buttons: resolveSlotButtons(step.buttons, input.roomUrl, step.ctaUrl),
          dueAt: clamped.toISOString(),
          status: "pending",
        })
        cursorMs = clamped.getTime() + spacingMs
      } else {
        slots.push({
          slotKey: `warmup:${step.id}`,
          kind: "warmup",
          title: step.title,
          text: step.text,
          imageUrl: step.imageUrl || step.attachmentUrl || null,
          buttons: resolveSlotButtons(step.buttons, input.roomUrl, step.ctaUrl),
          dueAt: clamped.toISOString(),
          status: "skipped_past",
        })
      }
    }
  }

  // 3. Service reminders (sorted chronologically, never sent retroactively)
  const sortedReminders = [...input.serviceReminders].sort(
    (a, b) => a.offsetMinutes - b.offsetMinutes,
  )

  for (const reminder of sortedReminders) {
    const dueMs = startsMs + reminder.offsetMinutes * 60_000
    // In ultra-late mode, if the contact just received the immediate welcome+room link,
    // skip any reminder firing within the next 3 minutes so they don't get double-pinged.
    const minLeadMs = isUltraLate ? enrolledMs + 3 * 60_000 : enrolledMs
    const isFuture = dueMs > minLeadMs

    const buttonUrl = reminder.ctaUrl?.trim() || input.roomUrl
    slots.push({
      slotKey: `reminder:${reminder.id}`,
      kind: "reminder",
      title: `Напоминание (${reminder.offsetMinutes >= 0 ? `+${reminder.offsetMinutes}` : reminder.offsetMinutes} мин)`,
      text: reminder.text,
      imageUrl: reminder.imageUrl || reminder.attachmentUrl || null,
      buttons:
        reminder.includeRoomButton === false
          ? undefined
          : [
              {
                label:
                  reminder.roomButtonLabel?.trim() ||
                  "Войти в вебинарную комнату",
                url: buttonUrl,
              },
            ],
      dueAt: new Date(dueMs).toISOString(),
      status: isFuture ? "pending" : "skipped_past",
    })
  }

  // 4. Optional evening / next-day replay slot
  if (input.replayStartsAt && input.replayInviteText?.trim()) {
    const replayMs = input.replayStartsAt.getTime()
    slots.push({
      slotKey: "replay:main",
      kind: "replay",
      title: "Повтор эфира / запись",
      text: input.replayInviteText,
      buttons: [
        {
          label: "Смотреть повтор",
          url: input.replayRoomUrl?.trim() || input.roomUrl,
        },
      ],
      dueAt: input.replayStartsAt.toISOString(),
      status: replayMs > enrolledMs ? "pending" : "skipped_past",
    })
  }

  return {
    effectiveStartsAt,
    slots,
    nextDueAt: computeNextDueAt(slots),
  }
}

/**
 * Recomputes an enrollment's schedule when the webinar date/time or room URL changes.
 * Preserves all already-`sent` slots verbatim so contacts never receive duplicate messages,
 * while updating all pending/skipped/held slots to the new `startsAt` and `roomUrl`.
 */
export function recomputeScheduleOnReschedule(args: {
  existingSlots: WebinarScheduledSlot[]
  rescheduledAt: Date
  scheduleInput: Omit<WebinarScheduleInput, "enrolledAt">
}): ComputedWebinarSchedule {
  const sentByKey = new Map<string, WebinarScheduledSlot>()
  for (const slot of args.existingSlots) {
    if (slot.status === "sent") {
      sentByKey.set(slot.slotKey, slot)
    }
  }

  const fresh = computeWebinarSchedule({
    ...args.scheduleInput,
    enrolledAt: args.rescheduledAt,
  })

  const hasAnySentWelcome = Array.from(sentByKey.keys()).some((k) =>
    k.startsWith("welcome:"),
  )

  const mergedSlots: WebinarScheduledSlot[] = []

  // Keep any already-sent welcome slot instead of queuing a second welcome on reschedule!
  if (hasAnySentWelcome) {
    for (const [key, slot] of sentByKey.entries()) {
      if (key.startsWith("welcome:")) {
        mergedSlots.push(slot)
      }
    }
  }

  for (const slot of fresh.slots) {
    if (slot.slotKey.startsWith("welcome:") && hasAnySentWelcome) {
      continue
    }
    const alreadySent = sentByKey.get(slot.slotKey)
    if (alreadySent) {
      mergedSlots.push(alreadySent)
    } else {
      mergedSlots.push(slot)
    }
  }

  return {
    effectiveStartsAt: fresh.effectiveStartsAt,
    slots: mergedSlots,
    nextDueAt: computeNextDueAt(mergedSlots),
  }
}
