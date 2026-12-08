export const DEFAULT_WEBINAR_REMINDERS = [
  {
    id: "rem_minus_60",
    offsetMinutes: -60,
    text: "Через 1 час начинаем прямой эфир! Проверьте звук и сохраните ссылку на комнату.",
    includeRoomButton: true,
    roomButtonLabel: "Открыть комнату эфира",
  },
  {
    id: "rem_minus_15",
    offsetMinutes: -15,
    text: "До старта эфира осталось 15 минут. Заходите заранее, чтобы занять место без спешки.",
    includeRoomButton: true,
    roomButtonLabel: "Войти в вебинарную комнату",
  },
  {
    id: "rem_start_0",
    offsetMinutes: 0,
    text: "Мы в эфире! Подключайтесь прямо сейчас:",
    includeRoomButton: true,
    roomButtonLabel: "Подключиться к эфиру",
  },
  {
    id: "rem_plus_5",
    offsetMinutes: 5,
    text: "Уже разбираем главную тему эфира — заходите, пока идёт живой разбор!",
    includeRoomButton: true,
    roomButtonLabel: "Запрыгнуть в эфир",
  },
]

export const DEFAULT_WEBINAR_WARMUP = [
  {
    id: "warmup_1",
    title: "Программа и ключевой тезис",
    text: "Короткая памятка перед эфиром: разберём 3 главные ошибки, из-за которых теряются заявки, и покажем рабочую схему внедрения.",
    preferredHourLocal: 12,
  },
  {
    id: "warmup_2",
    title: "Практический кейс до эфира",
    text: "Посмотрите перед встречей реальный разбор цифр: что даёт связка сайта, мессенджеров и дожима без ручной рутины.",
    preferredHourLocal: 16,
  },
]

export const DEFAULT_WEBINAR_LATE_POLICY = {
  quietWindowStartHour: 10,
  quietWindowEndHour: 21,
  minWarmupSpacingMinutes: 120,
  compressBelowHours: 36,
  ultraLateMinutes: 90,
  welcomeText:
    "Вы зарегистрированы на эфир! Пришлю короткие материалы до встречи и напомню со ссылкой за час и за 15 минут до начала.",
  ultraLateWelcomeText:
    "Вы успели прямо к эфиру! Вот ваша прямая ссылка на вебинарную комнату:",
}
