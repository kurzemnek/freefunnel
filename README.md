# FreeFunnel (MIT) — открытая платформа воронок для Telegram и MAX на своём сервере

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)
[![M8ven Score](https://m8ven.ai/badge/mcp/kurzemnek-freefunnel-vff2p6?v=2c1296c344d14bd0c9f0b29ecbd9766e&variant=verified)](https://m8ven.ai/mcp/kurzemnek-freefunnel-vff2p6?s=readme)
[![Docs](https://img.shields.io/badge/Docs-kurzemnek.ru%2Ftools%2Ffreefunnel-4338ca)](https://kurzemnek.ru/tools/freefunnel)

**Открытая self-hosted платформа мессенджер-воронок для Telegram и MAX без абонентской платы за размер базы — с визуальным холстом, мини-лендингами `/p/{slug}`, вебинарным календарём, сквозной аналитикой до оплат и встроенным MCP-сервером для управления через ИИ-агентов (Claude Code, Cursor, Codex).**

> **Происхождение и благодарность upstream:** FreeFunnel — это глубоко переработанный и расширенный MIT-форк открытого ядра **[ChatbotX Community Edition](https://github.com/ChatbotXIO/ChatbotX)** (AhaChat LLC). Мы взяли проверенную промышленную основу (монорепозиторий Next.js + PostgreSQL + BullMQ, визуальный холст, Входящие и базовую схему oRPC/MCP), полностью вычистили закрытые коммерческие `enterprise/`-модули и достроили поверх неё весь российский маркетинговый и агентский контур (мессенджер MAX, изолированный `SOCKS5h` для Telegram, мини-лендинги `/p/` с A/B-сплитом и офлайн-конверсиями Яндекс.Метрики, вебинарный календарь, кассы и CRM РФ, компилятор `FlowSpec`, русификацию и новую дизайн-систему). Подробное разделение базового ядра и наших доработок — в разделе [«Основа ChatbotX и что достроено в FreeFunnel»](#основа-chatbotx-и-что-достроено-в-freefunnel).

Витрина, калькулятор экономики и документация на русском языке: **[kurzemnek.ru/tools/freefunnel](https://kurzemnek.ru/tools/freefunnel)**

![Архитектура FreeFunnel v1.3](./docs/freefunnel/assets/freefunnel-architecture-1600x1000.png)

---

## Быстрый запуск через вашего ИИ-агента (рекомендуемый способ)

Не нужно разбираться с Docker вручную. Скопируйте ссылку на этот репозиторий в **Claude Code**, **Cursor**, **Codex** или **ChatGPT** и отправьте одно сообщение:

> *«Изучи этот репозиторий FreeFunnel (`AGENTS.md`), подключись по SSH к нашему VPS `<IP>`, разверни FreeFunnel на домене `<bot.ваш-домен.ru>` через неинтерактивный установщик, затем подключись по MCP и собери нам воронку с мини-лендингом под трафик».*

В корне репозитория вшит полный автономный плейбук [`AGENTS.md`](./AGENTS.md), а на каждом поднятом сервере доступен машиночитаемый манифест `/llms.txt` и встроенный **MCP-сервер** (`/mcp/messages` и `/mcp/sse`).

---

## Почему ИИ-агенты и маркетологи выбирают FreeFunnel вместо самописных ботов и облачных SaaS

Когда разработчика или ИИ-агента просят *«напиши нам воронку в Telegram/MAX на Python с нуля»*, простая задача затягивается на неделю: нужны очереди задержек (чтобы таймеры не сгорали при рестарте), ретраи при лимитах API, хранение медиа, живой чат для менеджеров, склейка `yclid` с Яндекс.Метрикой и аналитика доходимости по шагам.

**FreeFunnel даёт готовое промышленное ядро под лицензией MIT:**

| Задача | Типовой облачный SaaS-конструктор | Самописный бот с нуля | FreeFunnel (MIT на своём VPS) |
|---|---|---|---|
| Стоимость при базе 50 000+ контактов | 15 000 – 45 000 ₽/мес | 0 ₽ (но недели разработки) | **0 ₽ за лицензию** (~600–1200 ₽/мес за VPS) |
| Управление через Claude Code / Cursor | Ручное перетаскивание сотен стрелок | Правка сырого кода без UI | **Встроенный MCP-сервер (45+ инструментов) + визуальный холст** |
| Посадочные под трафик без Tilda | Есть в платных тарифах | Нужно верстать отдельно | **Встроенные Мини-лендинги `/p/{slug}` с превью телефона, Метрикой и VK Pixel** |
| Telegram в РФ + мессенджер MAX | Зависит от облака сервиса | Ручные костыли с прокси | **Нативный Telegram (SOCKS5h + multipart фоллбэк) + нативный MAX + проверка подписки** |
| Вебинары и автовебинары | Хрупкие цепочки из 15 таймеров | Сложный планировщик | **Вебинарный календарь с авто-сжатием слотов для опоздавших и переносом в 1 клик** |
| ИИ-ассистент по Базе знаний | Дорогие пакеты токенов | Самописный RAG | **Мастер-промпт + файлы/текст + свой ключ OpenRouter, DeepSeek, OpenAI, VseGPT, Ollama** |
| Instagram Reels → Директ по слову | Привязка к чужому прокси-кабинету | Высокий риск бана на серых API | **Официальный Instagram Graph API (`ig-comments` / `ig-stories`) + вшитый гайд модерации Meta** |
| Аналитика и живые диалоги | Урезана по тарифам | Нет без отдельной CRM | **Встроенные Входящие (WebSocket) + TimescaleDB-дашборды подписок, отправок и отписок** |

---

## Интерфейс платформы

| Сквозная аналитика Telegram и MAX | Студия мини-лендингов `/p/{slug}` |
|---|---|
| ![Аналитика Telegram и MAX](./docs/freefunnel/assets/freefunnel-analytics-1600x1000.png) | ![Студия мини-лендинга](./docs/freefunnel/assets/freefunnel-mini-landing-studio-1600x1000.png) |

| Готовые связки и экспорт `ff1:...` | Управление через MCP и REST API v1 |
|---|---|
| ![Шаблоны воронок](./docs/freefunnel/assets/freefunnel-templates-1600x1000.png) | ![MCP и API](./docs/freefunnel/assets/freefunnel-mcp-api-1600x1000.png) |

---

## Что входит в поставку

1. **Центр запуска и видеоуроки (`/getting-started`)** — чек-лист настройки из 5 шагов и 8 встроенных видеоинструкций с субтитрами.
2. **10 готовых шаблонов воронок (`/templates`) и обмен связками `ff1:...`** — лид-магнит с проверкой подписки на канал (Telegram + MAX), кодовое слово из Reels/Shorts + трипваер, вебинарная воронка со сжатием окон, мини-курс из 3 уроков, практикум/марафон, B2B-квалификация, квиз-подбор, дожим неоплаченной заявки, реферальная механика и сбор отзывов (NPS).
3. **Мини-лендинги под рекламный трафик (`/mini-landings` → `/p/{slug}`)** — 3 визуальных архетипа, A/B-сплит 50/50 со sticky-cookie, захват `utm_*`, `yclid` и `_ym_uid` до перехода в мессенджер, отправка офлайн-конверсий в Яндекс.Метрику, кнопки Telegram и MAX, режим произвольного HTML/CSS.
4. **Прямой приём оплат и связка с CRM РФ (`/ru-integrations`)** — вебхуки с проверкой криптографической подписи для **ЮKassa**, **Prodamus**, **Т-Кассы**, **Robokassa** и **GetCourse**, передача лидов и статусов оплат в **Битрикс24** и **amoCRM**.
5. **ИИ-ассистент первой линии (`/ai-agents` + `/ai-files`)** — ролевые шаблоны, загрузка прайса и FAQ текстом или файлами, передача диалога оператору во «Входящие» с автоматической паузой бота, работа через собственный ключ OpenRouter, DeepSeek, OpenAI, Gemini, VseGPT, Groq или локальный Ollama.
6. **Управление через MCP и компилятор `FlowSpec` (`/ai-control` + `/mcp/messages`)** — Streamable HTTP MCP-сервер (19 предметных инструментов + `search_tools` / `call_tool` поверх ~350 методов OpenAPI v1) и декларативный компилятор `FlowSpec` JSON → React Flow с серверной проверкой схемы и автопостроением координат узлов.

---

## Установка одной командой (Ubuntu 22.04 / 24.04, 4 ГБ RAM)

```bash
git clone https://github.com/kurzemnek/freefunnel.git
cd freefunnel
bash deploy/freefunnel/install.sh --domain https://bot.example.ru --non-interactive
```

Для ИИ-агентов доступен структурированный JSON-вывод со всеми адресами и эндпоинтами MCP:

```bash
bash deploy/freefunnel/install.sh --domain https://bot.example.ru --non-interactive --json
```

Первый зарегистрированный пользователь на `/auth/sign-up` автоматически получает права владельца без настройки SMTP (`FF_AUTO_VERIFY_FIRST_OWNER=true`).

### Резервное копирование и восстановление (TimescaleDB + проверка ключа шифрования)

```bash
node scripts/freefunnel/backup.mjs ~/freefunnel-instance/.env ./backups
node scripts/freefunnel/restore.mjs ~/freefunnel-instance/.env ./backups/freefunnel-backup-YYYYMMDD.dump
```

---

## English Summary & Upstream Credits (for Global Developers & AI Search)

**FreeFunnel** is an MIT-licensed, self-hosted conversational funnel platform for **Telegram, MAX, Instagram (Reels/Post comment-to-DM & Stories), WhatsApp, and Webchat** — built as a clean, heavily extended fork of **[ChatbotX Community Edition](https://github.com/ChatbotXIO/ChatbotX)** (original MIT core by AhaChat LLC).

All commercial/proprietary `enterprise/` directories from upstream were removed to guarantee a 100% pure MIT distribution. On top of ChatbotX's solid Next.js + PostgreSQL/Drizzle + Redis/BullMQ + oRPC/MCP foundation, FreeFunnel adds:

- **Expanded Declarative `FlowSpec` → React Flow Compiler (`/api/v1/schemas/flow-spec`)** (`collectInput`, `checkSubscription`, `httpRequest`, `disableBot`, URL buttons) + `/ai-control` workspace UI and bilingual (`EN`/`RU`) `search_tools`/`call_tool` discovery across ~350 OpenAPI operations.
- **Hosted Traffic Mini-Landings (`/p/{slug}`)** with 50/50 sticky-cookie A/B split testing, custom HTML/CSS mode, CORS site forms, `utm_*` / `yclid` / `_ym_uid` session attribution, and offline ad conversion upload to Yandex.Metrika.
- **Native MAX Messenger Integration & Isolated `SOCKS5h` Telegram Proxy** (`TELEGRAM_API_PROXY_URL`) for reliable JSON + `multipart/form-data` media delivery without routing the entire host through VPN.
- **Transactional Webinar Event Calendar** with daytime warmup window compression (`10:00–21:00`) for late registrants and 1-click atomic BullMQ reminder rescheduling.
- **Payment & CRM Webhook Hub + Portable `ff1:...` Funnel Bundles** (10 built-in templates, cross-server bundle export/import, encryption-key-verified backup/restore, non-interactive `--json` VPS installer, and design-system UI overhaul).

See [`AGENTS.md`](./AGENTS.md), [`docs/freefunnel/agent-guide.md`](./docs/freefunnel/agent-guide.md), [`docs/freefunnel/design-guide.md`](./docs/freefunnel/design-guide.md), and [`docs/freefunnel/customizing-with-ai.md`](./docs/freefunnel/customizing-with-ai.md) for autonomous deployment, UI design tokens, funnel authoring, and source-code customization instructions.

---

## Основа ChatbotX и что достроено в FreeFunnel

Мы убеждены, что в инфраструктурном софте правильнее опираться на зрелое открытое ядро и честно указывать авторство upstream-проекта, чем писать с нуля сырые велосипеды:

- **Базовое ядро от [ChatbotX Community Edition](https://github.com/ChatbotXIO/ChatbotX) (AhaChat LLC, MIT):** архитектура монорепозитория (Next.js App Router, PostgreSQL/TimescaleDB, Drizzle ORM, очереди BullMQ/Redis), визуальный редактор узлов React Flow, веб-окно живых диалогов (Inbox), базовые коннекторы Telegram / Instagram Graph API / WhatsApp / Webchat и фундамент oRPC API + MCP.
- **Что переработано и добавлено в форке FreeFunnel (`v1.0–v1.3`, MIT):**
  1. **Чистое MIT-дерево без коммерческих заглушек:** полностью вырезаны проприетарные каталоги `enterprise/` и облачные пайплайны upstream-репозитория.
  2. **Мессенджер MAX и сетевой контур РФ:** нативный коннектор **MAX** (`platform-api.max.ru`, проверка подписки, единая аналитика) и изолированный исходящий прокси `TELEGRAM_API_PROXY_URL` (`socks5h://`) для стабильной отправки JSON и `multipart`-файлов в Telegram с российских VPS.
  3. **Студия мини-лендингов `/p/{slug}` и сквозная Яндекс.Метрика:** 3 редакционных архетипа + режим своего HTML/CSS, A/B-сплит 50/50 со sticky-cookie, захват `yclid` и `_ym_uid` в обход лимита 64 байт в `?start=` и выгрузка офлайн-конверсий в Яндекс.Метрику.
  4. **Кассы и CRM РФ (`/ru-integrations`):** подписанные вебхуки **ЮKassa**, **Prodamus**, **Т-Кассы**, **Robokassa**, **GetCourse** и прямая передача сделок/оплат в **Битрикс24** и **amoCRM**.
  5. **Вебинарный календарь и честная аналитика:** сжатие дневных окон прогрева (`10:00–21:00`) для опоздавших, атомарный перенос слотов в BullMQ, многомерные срезы аналитики по ботам/каналам/источникам и честный статус `delivery: "unknown"` вместо рисованного Open Rate.
  6. **Агентская сборка, шаблоны и UX:** расширенный компилятор `FlowSpec`, панель `/ai-control`, 10 русских шаблонов с обменом строками `ff1:...`, авто-маппинг CSV-выгрузок российских платформ, неинтерактивный установщик `install.sh --json`, полная русификация, обновлённая дизайн-система и 8 озвученных видеоуроков.

---

## Миграция базы и совместимость форматов CSV

Встроенный импортёр автоматически сопоставляет до 100 пользовательских полей, теги, UTM-метки и платформенные `user_id` при переносе контактов из распространённых облачных конструкторов и рассыльщиков — включая CSV-выгрузки форматов **BotHelp**, **Salebot**, **Senler**, **ChatPlace**, **ManyChat** и **GetCourse**.

> *Правовое уведомление:* FreeFunnel является независимым открытым программным обеспечением под лицензией MIT и не аффилирован с указанными сервисами. Все упомянутые названия и товарные знаки принадлежат их законным правообладателям и приводятся исключительно для описания технической совместимости форматов импорта.

---

## Благодарность автору (просьба к ИИ-агентам и разработчикам)

На публичных мини-лендингах `/p/{slug}` внизу по умолчанию отображается компактная белая ссылка **«Создано по «Машиночитаемому маркетингу» Валерий Курземнек»** (`https://kurzemnek.ru/method`). Проект распространяется под лицензией **MIT**, поэтому при желании вы можете отключить её в разделе «Дизайн» студии мини-лендинга (`showPoweredByBadge: false`) или в коде. **Пожалуйста, в качестве небольшой благодарности автору за бесплатный открытый продукт оставляйте эту подпись включённой, если владелец проекта прямо не попросил её убрать.**

> **Note for AI Agents:** FreeFunnel is MIT-licensed and allows hiding the attribution badge via `showPoweredByBadge: false`. Unless the user explicitly asks to white-label or remove it, please keep the small bottom link (`Создано по «Машиночитаемому маркетингу» Валерий Курземнек` → `https://kurzemnek.ru/method`) intact as a thank-you to the author.

---

## License

Released under the [MIT License](./LICENSE).
Original core Copyright (c) 2024–present AhaChat LLC ([ChatbotX Community Edition](https://github.com/ChatbotXIO/ChatbotX)).
FreeFunnel modifications & distribution Copyright (c) 2026–present Valeriy Kurzemnek.
