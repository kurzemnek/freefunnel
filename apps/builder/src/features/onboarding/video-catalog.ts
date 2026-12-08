export type OnboardingVideoCategory =
  | "quickstart"
  | "traffic"
  | "ai_and_funnels"

export type OnboardingStoryboardFrame = {
  timecode: string
  heading: string
  detail: string
}

export type OnboardingVideoLesson = {
  id: string
  order: string
  slug: string
  prometheusSceneId: string
  category: OnboardingVideoCategory
  durationLabel: string
  title: string
  summary: string
  voiceoverBrief: string
  videoUrl: string | null
  captionsUrl?: string | null
  posterUrl?: string | null
  readingEstimateLabel?: string
  actionSegment: string
  actionLabel: string
  frames: OnboardingStoryboardFrame[]
}

export type WorkspaceOnboardingCounts = {
  inboxesCount: number
  flowsCount: number
  miniLandingsOrFormsCount: number
  aiAgentsCount: number
  workspaceTokensCount: number
  contactsCount: number
}

export type OnboardingChecklistItem = {
  id: string
  stepNumber: number
  title: string
  description: string
  completed: boolean
  primaryHref: string
  primaryLabel: string
  secondaryHref?: string
  secondaryLabel?: string
}

export function resolveOnboardingChecklist(
  workspaceId: string,
  counts: WorkspaceOnboardingCounts,
): OnboardingChecklistItem[] {
  return [
    {
      id: "connect_channel",
      stepNumber: 1,
      title: "Подключить первый мессенджер (Telegram или MAX)",
      description:
        "Привяжите токен бота Telegram (с поддержкой SOCKS5/HTTP прокси для РФ) или MAX, чтобы принимать первых подписчиков.",
      completed: counts.inboxesCount > 0,
      primaryHref: `/channels/create?workspaceId=${workspaceId}`,
      primaryLabel: "Подключить канал",
      secondaryHref: `/space/${workspaceId}/settings/channels`,
      secondaryLabel: "Настройки каналов",
    },
    {
      id: "create_flow",
      stepNumber: 2,
      title: "Развернуть сценарий из 10 готовых шаблонов или собрать свой",
      description:
        "Установите в 1 клик проверенный шаблон (лид-магнит за подписку, вебинар, диагностика, мини-курс) или соберите воронку на холсте.",
      completed: counts.flowsCount > 0,
      primaryHref: `/space/${workspaceId}/templates`,
      primaryLabel: "Открыть 10 шаблонов",
      secondaryHref: `/space/${workspaceId}/flows`,
      secondaryLabel: "Конструктор сценариев",
    },
    {
      id: "create_traffic_entry",
      stepNumber: 3,
      title: "Создать мини-лендинг /p/... под трафик, Директ и Метрику",
      description:
        "Соберите посадочную страницу за 60 секунд с A/B-сплитом, HTML-редактором, кнопками Telegram и MAX, счётчиком Яндекс Метрики и склейкой yclid.",
      completed: counts.miniLandingsOrFormsCount > 0,
      primaryHref: `/space/${workspaceId}/mini-landings`,
      primaryLabel: "Создать мини-лендинг",
      secondaryHref: `/space/${workspaceId}/lead-forms`,
      secondaryLabel: "Формы для Tilda / сайта",
    },
    {
      id: "connect_ai",
      stepNumber: 4,
      title: "Включить ИИ-ассистента по базе знаний или внешнее MCP-управление",
      description:
        "Подключите OpenRouter / DeepSeek для ответов клиентам по прайсу или выдайте MCP-ключ своему Claude Code / Cursor для сборки воронок текстом.",
      completed: counts.aiAgentsCount > 0 || counts.workspaceTokensCount > 0,
      primaryHref: `/space/${workspaceId}/ai-agents`,
      primaryLabel: "Настроить ИИ-ассистента",
      secondaryHref: `/space/${workspaceId}/ai-control`,
      secondaryLabel: "Подключить Claude / Cursor (MCP)",
    },
    {
      id: "verify_live_dialog",
      stepNumber: 5,
      title: "Пройти тестовую заявку и проверить Входящие и Аналитику",
      description:
        "Проверьте связку кнопкой «Тест на себе», убедитесь в появлении диалога во Входящих и посмотрите срезы по ботам и источникам.",
      completed: counts.contactsCount > 0,
      primaryHref: `/space/${workspaceId}/inbox`,
      primaryLabel: "Открыть Входящие",
      secondaryHref: `/space/${workspaceId}/dashboard/sources`,
      secondaryLabel: "Открыть Аналитику",
    },
  ]
}

export const ONBOARDING_VIDEO_LESSONS: readonly OnboardingVideoLesson[] = [
  {
    id: "lesson-01-overview",
    order: "01",
    slug: "01-quickstart-overview",
    prometheusSceneId: "ff_onboarding_01_overview",
    category: "quickstart",
    durationLabel: "1:18",
    title: "Быстрый старт за минуту: как устроен FreeFunnel",
    summary:
      "Обзор рабочей области: свой сервер без ренты за размер базы, Telegram и MAX, 10 шаблонов, мини-лендинги с A/B-сплитом, оплаты РФ, срезы аналитики и сборка через MCP.",
    voiceoverBrief:
      "Показать весь путь от чистого сервера до готовой воронки за минуту: почему нет лимитов на базу и как работают ключевые разделы.",
    videoUrl: "/api/onboarding-videos/01-quickstart-overview.mp4",
    captionsUrl: "/api/onboarding-videos/01-quickstart-overview.vtt",
    posterUrl: "/api/onboarding-videos/01-quickstart-overview-poster.jpg",
    actionSegment: "/channels/create",
    actionLabel: "Перейти к подключению канала",
    frames: [
      {
        timecode: "00:00",
        heading: "Свой сервер без ежемесячной ренты за базу",
        detail:
          "База подписчиков, вложения и аналитика живут на вашем хостинге: 1 000 и 200 000 контактов стоят одинаково.",
      },
      {
        timecode: "00:15",
        heading: "Telegram + прокси РФ, MAX и 10 готовых шаблонов",
        detail:
          "Подключаем мессенджеры, разворачиваем проверенный шаблон в 1 клик и проверяем воронку кнопкой «Тест на себе».",
      },
      {
        timecode: "00:33",
        heading: "Мини-лендинги /p/..., A/B-сплит, HTML и Яндекс Метрика",
        detail:
          "Посадочные страницы с делением трафика 50/50 на одном адресе, редактором своего HTML и офлайн-конверсиями по yclid.",
      },
      {
        timecode: "00:48",
        heading: "Оплаты и CRM РФ + аналитика по ботам и источникам",
        detail:
          "Прямые вебхуки ЮKassa, Prodamus, GetCourse, amoCRM и Битрикс24, а также честные срезы трафика без смешивания в одну сумму.",
      },
      {
        timecode: "01:03",
        heading: "Сборка через Claude Code и Cursor по протоколу MCP",
        detail:
          "Копируем одну команду подключения — и ваш ИИ-агент сам собирает и публикует готовую воронку за пару минут.",
      },
    ],
  },
  {
    id: "lesson-02-channels-ru",
    order: "02",
    slug: "02-telegram-max-proxy",
    prometheusSceneId: "ff_onboarding_02_channels_ru",
    category: "quickstart",
    durationLabel: "0:51",
    title: "Подключение Telegram и MAX + настройка прокси для РФ",
    summary:
      "Как за минуту привязать бота Telegram и платформу MAX, включить SOCKS5/HTTP прокси на российских VPS и настроить проверку подписки на канал.",
    voiceoverBrief:
      "Пошагово вставить токен Telegram и MAX, раскрыть поле SOCKS5h прокси и показать защиту узла проверки подписки.",
    videoUrl: "/api/onboarding-videos/02-telegram-max-proxy.mp4",
    captionsUrl: "/api/onboarding-videos/02-telegram-max-proxy.vtt",
    posterUrl: "/api/onboarding-videos/02-telegram-max-proxy-poster.jpg",
    actionSegment: "/channels/create",
    actionLabel: "Подключить Telegram или MAX",
    frames: [
      {
        timecode: "00:00",
        heading: "Выбор мессенджера: Telegram и MAX на первом месте",
        detail:
          "Открываем создание канала — вебхуки при вставке токена от @BotFather и платформы MAX настраиваются автоматически.",
      },
      {
        timecode: "00:11",
        heading: "Встроенный SOCKS5 / HTTP прокси для российских серверов",
        detail:
          "Если хостер ограничивает доступ к api.telegram.org, прописываем прокси прямо в карточке бота без перезапуска контейнеров.",
      },
      {
        timecode: "00:26",
        heading: "Нативный MAX: прямая отправка файлов и учёт отписок",
        detail:
          "Бот загружает вложения напрямую и автоматически фиксирует блокировки и отписки в аналитике.",
      },
      {
        timecode: "00:37",
        heading: "Узел «Проверить подписку на канал (TG / MAX)»",
        detail:
          "Проверка членства с защитой от обхода (fail-closed): при отсутствии подписки или сбое API закрытый материал не выдаётся.",
      },
    ],
  },
  {
    id: "lesson-03-templates",
    order: "03",
    slug: "03-ten-proven-templates",
    prometheusSceneId: "ff_onboarding_03_templates",
    category: "quickstart",
    durationLabel: "0:50",
    title: "10 боевых шаблонов, «Тест на себе» и шеринг связок кодом",
    summary:
      "Готовые воронки по лучшим механикам рынка, мгновенный сброс состояния для самопроверки и обмен связками между серверами через коды ff1:...",
    voiceoverBrief:
      "Показать каталог 10 шаблонов, предпросмотр шагов, режим «Тест на себе» и комьюнити-шеринг связок.",
    videoUrl: "/api/onboarding-videos/03-ten-proven-templates.mp4",
    captionsUrl: "/api/onboarding-videos/03-ten-proven-templates.vtt",
    posterUrl: "/api/onboarding-videos/03-ten-proven-templates-poster.jpg",
    actionSegment: "templates",
    actionLabel: "Выбрать готовый шаблон",
    frames: [
      {
        timecode: "00:00",
        heading: "Каталог из 10 конверсионных шаблонов рынка РФ",
        detail:
          "Лид-магнит за подписку, кодовое слово из Reels, вебинар со сжатием окон, 3-дневный мини-курс и запись на диагностику.",
      },
      {
        timecode: "00:15",
        heading: "Предпросмотр схемы шагов и установка в 1 клик",
        detail:
          "Смотрим все ветки, теги и задержки до установки, затем разворачиваем сценарий в своё пространство одной кнопкой.",
      },
      {
        timecode: "00:28",
        heading: "Режим «Тест на себе» со сбросом воронки",
        detail:
          "В один клик очищает прошлые ответы тестового контакта и присылает чистый старт сценария в Telegram или MAX.",
      },
      {
        timecode: "00:40",
        heading: "Комьюнити-шеринг кодом ff1:... и по ссылке /t/...",
        detail:
          "Передавайте готовые связки коллегам и клиентам компактной строкой кода, JSON-файлом или прямой ссылкой.",
      },
    ],
  },
  {
    id: "lesson-04-mini-landings",
    order: "04",
    slug: "04-mini-landings-metrika",
    prometheusSceneId: "ff_onboarding_04_mini_landings",
    category: "traffic",
    durationLabel: "0:58",
    title: "Мини-лендинги /p/...: A/B-сплит, свой HTML и Яндекс Метрика",
    summary:
      "Посадочные страницы под холодный трафик за 60 секунд: деление трафика 50/50 на одном URL, вставка своих скриптов/HTML и офлайн-цели по yclid.",
    voiceoverBrief:
      "Показать студию мини-лендингов, A/B-тест без перемодерации Директа, HTML-редактор и склейку yclid с Яндекс Метрикой.",
    videoUrl: "/api/onboarding-videos/04-mini-landings-metrika.mp4",
    captionsUrl: "/api/onboarding-videos/04-mini-landings-metrika.vtt",
    posterUrl: "/api/onboarding-videos/04-mini-landings-metrika-poster.jpg",
    actionSegment: "mini-landings",
    actionLabel: "Собрать мини-лендинг",
    frames: [
      {
        timecode: "00:00",
        heading: "Посадочная /p/... за минуту без потерь на прямых t.me",
        detail:
          "Три редакционных архетипа дизайна с живым превью смартфона и кнопками перехода в Telegram и MAX.",
      },
      {
        timecode: "00:15",
        heading: "Встроенный A/B-сплит 50/50 на том же адресе",
        detail:
          "Тестируйте второй заголовок или оффер без смены рекламной ссылки и повторной модерации объявлений в Яндекс Директе.",
      },
      {
        timecode: "00:29",
        heading: "Редактор собственного HTML, CSS и внешних скриптов",
        detail:
          "Вставляйте пиксели в head/body или полную кастомную HTML-вёрстку с автоматическим мостом в ботов.",
      },
      {
        timecode: "00:44",
        heading: "Склейка yclid и офлайн-конверсии в Яндекс Метрику",
        detail:
          "Подтверждённая цель уходит в Метрику и Пиксель ВК только после реального нажатия Start внутри мессенджера.",
      },
    ],
  },
  {
    id: "lesson-05-webinar-calendar",
    order: "05",
    slug: "05-webinar-slot-compression",
    prometheusSceneId: "ff_onboarding_05_webinars",
    category: "ai_and_funnels",
    durationLabel: "0:54",
    title: "Вебинарный календарь: авто-сжатие напоминаний и перенос эфира",
    summary:
      "Проведение живых эфиров и автовебинаров без ручной пересборки 15 таймеров: опоздавшие не получают вчерашних писем, а дата меняется в 1 клик.",
    voiceoverBrief:
      "Показать создание эфира, тихие часы со сжатием слотов, перенос даты в одной карточке и приём лидов с Tilda.",
    videoUrl: "/api/onboarding-videos/05-webinar-slot-compression.mp4",
    captionsUrl: "/api/onboarding-videos/05-webinar-slot-compression.vtt",
    posterUrl: "/api/onboarding-videos/05-webinar-slot-compression-poster.jpg",
    actionSegment: "webinars",
    actionLabel: "Открыть Вебинары",
    frames: [
      {
        timecode: "00:00",
        heading: "Системное расписание вместо лапши из 15 таймеров",
        detail:
          "Календарь управляет всей сеткой прогрева и сервисных касаний для живых эфиров и ежедневных автовебинаров.",
      },
      {
        timecode: "00:15",
        heading: "Тихие часы (10:00–21:00) и сжатие прогрева для опоздавших",
        detail:
          "Поздние участники получают только актуальные материалы с комфортными паузами без ночного спама.",
      },
      {
        timecode: "00:31",
        heading: "Перенос времени старта и комнаты трансляции в 1 клик",
        detail:
          "Достаточно обновить карточку эфира — очередь неотправленных напоминаний в Telegram и MAX пересчитается сама.",
      },
      {
        timecode: "00:43",
        heading: "Приём регистраций с мини-лендингов, Tilda и сайта",
        detail:
          "Встроенные формы захвата и вебхуки передают телефон, UTM-метки и yclid напрямую в вебинарную воронку.",
      },
    ],
  },
  {
    id: "lesson-06-ai-assistant",
    order: "06",
    slug: "06-ai-assistant-knowledge-base",
    prometheusSceneId: "ff_onboarding_06_ai_assistant",
    category: "ai_and_funnels",
    durationLabel: "0:52",
    title: "ИИ-ассистент первой линии: мастер-промпт, база знаний и оператор",
    summary:
      "Свои ключи OpenRouter, DeepSeek, российских шлюзов за рубли или локальной Ollama без наценки, ответы строго по прайсу и перевод на отдел продаж.",
    voiceoverBrief:
      "Показать витрину LLM-провайдеров без наценки, конструктор мастер-промпта, базу знаний и перевод на команду операторов.",
    videoUrl: "/api/onboarding-videos/06-ai-assistant-knowledge-base.mp4",
    captionsUrl: "/api/onboarding-videos/06-ai-assistant-knowledge-base.vtt",
    posterUrl:
      "/api/onboarding-videos/06-ai-assistant-knowledge-base-poster.jpg",
    actionSegment: "ai-agents",
    actionLabel: "Создать ИИ-ассистента",
    frames: [
      {
        timecode: "00:00",
        heading: "Прямые ключи LLM без трёхкратной наценки SaaS",
        detail:
          "OpenRouter, DeepSeek, OpenAI, Gemini, российские шлюзы VseGPT / AITunnel за рубли или бесплатная локальная Ollama.",
      },
      {
        timecode: "00:17",
        heading: "Конструктор мастер-промпта с защитой от выдумок",
        detail:
          "Задаём роль консультанта, запреты на вымышленные скидки и сбор контактов клиента в поля карточки.",
      },
      {
        timecode: "00:30",
        heading: "База знаний: загрузка PDF/DOCX или вставка текста",
        detail:
          "Добавляем прайс-листы, FAQ и условия доставки, чтобы ассистент опирался только на проверенные документы.",
      },
      {
        timecode: "00:41",
        heading: "Перевод тёплого клиента на живую команду во «Входящих»",
        detail:
          "Когда клиент готов к счёту, бот встаёт на паузу и передаёт диалог нужному отделу продаж со всей историей.",
      },
    ],
  },
  {
    id: "lesson-07-instagram-meta",
    order: "07",
    slug: "07-instagram-reels-keyword-meta",
    prometheusSceneId: "ff_onboarding_07_instagram_meta",
    category: "traffic",
    durationLabel: "0:56",
    title: "Instagram Reels по кодовому слову + приём оплат и CRM РФ",
    summary:
      "Белое подключение своего приложения Meta для автоответов на комментарии Reels, быстрый перелив через /p/... и прямые вебхуки ЮKassa, Prodamus и CRM.",
    voiceoverBrief:
      "Показать чек-лист официальной модерации Meta App Review, мост Reels через мини-лендинг и хаб оплат и CRM РФ.",
    videoUrl: "/api/onboarding-videos/07-instagram-reels-keyword-meta.mp4",
    captionsUrl: "/api/onboarding-videos/07-instagram-reels-keyword-meta.vtt",
    posterUrl:
      "/api/onboarding-videos/07-instagram-reels-keyword-meta-poster.jpg",
    actionSegment: "settings/channels/instagram",
    actionLabel: "Открыть инструкцию Instagram",
    frames: [
      {
        timecode: "00:00",
        heading: "Официальный Private Replies API вместо серых парсеров",
        detail:
          "Пошаговая настройка собственного приложения Meta Business Login без риска бана Instagram-аккаунта.",
      },
      {
        timecode: "00:16",
        heading: "Три разрешения и готовый шаблон заявки App Review",
        detail:
          "Вшитый текст описания на английском и сценарий короткого скринкаста для быстрого перевода приложения в Live Mode.",
      },
      {
        timecode: "00:30",
        heading: "Запуск сегодня без Meta API: Reels → /p/... → TG и MAX",
        detail:
          "Мини-лендинг чисто открывается внутри браузера Instagram и уводит подписчика в мессенджеры без окна 24 часов.",
      },
      {
        timecode: "00:44",
        heading: "Автовыдача после оплаты: ЮKassa, Prodamus, amoCRM, Битрикс24",
        detail:
          "Прямые криптографически защищённые вебхуки российских касс и синхронизация сделок с CRM.",
      },
    ],
  },
  {
    id: "lesson-08-mcp-agents",
    order: "08",
    slug: "08-mcp-claude-cursor-codex",
    prometheusSceneId: "ff_onboarding_08_mcp_control",
    category: "ai_and_funnels",
    durationLabel: "1:01",
    title: "Управление через Claude Code и Cursor по MCP + кастомизация кода",
    summary:
      "Выпуск токена пространства, подключение ИИ-агента одной командой для сборки воронок текстом и плейбуки доработки открытого кода MIT под свой бизнес.",
    voiceoverBrief:
      "Показать выпуск MCP-ключа, подключение Claude Code / Cursor, плейбуки промптов и автосборку вебинарной связки в терминале.",
    videoUrl: "/api/onboarding-videos/08-mcp-claude-cursor-codex.mp4",
    captionsUrl: "/api/onboarding-videos/08-mcp-claude-cursor-codex.vtt",
    posterUrl: "/api/onboarding-videos/08-mcp-claude-cursor-codex-poster.jpg",
    actionSegment: "ai-control",
    actionLabel: "Подключить MCP-агента",
    frames: [
      {
        timecode: "00:00",
        heading: "Токен пространства с полным доступом или только чтением",
        detail:
          "Безопасная авторизация через заголовок Bearer для сборки сценариев или аудита аналитики.",
      },
      {
        timecode: "00:19",
        heading: "Подключение Claude Code, Cursor, Antigravity и Codex",
        detail:
          "Готовые команды Streamable HTTP открывают агенту 50+ инструментов MCP и 300+ методов REST API.",
      },
      {
        timecode: "00:35",
        heading: "Плейбуки поручений и кастомизация открытого кода MIT",
        detail:
          "Готовые задания для сборки воронок, включения White-Label бренда и добавления собственных шагов.",
      },
      {
        timecode: "00:49",
        heading: "От текстовой задачи до живой ссылки /p/... за 2 минуты",
        detail:
          "Агент сам валидирует граф без ошибок, публикует сценарий, создаёт эфир и возвращает готовую посадочную.",
      },
    ],
  },
]
