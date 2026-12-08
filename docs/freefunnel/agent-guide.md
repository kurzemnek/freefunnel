# FreeFunnel v1.2: Руководство для ИИ-агентов (MCP, REST API v1 и FlowSpec DSL)

Инструкция описывает промышленную работу автономного ИИ-агента (Claude Code, Cursor, Codex, OpenClaw) с живым сервером **FreeFunnel (MIT)**: сборку воронок в Telegram, MAX и Instagram, установку готовых шаблонов, выпуск и обновление трафиковых мини-лендингов `/p/{slug}`, планирование вебинаров, наполнение RAG-базы знаний и чтение честной аналитики.

Если ваша задача — доработать исходный код платформы (ребрендинг, платёжные вебхуки ЮKassa/Prodamus/Robokassa/Tribute, прямая интеграция с amoCRM / Битрикс24 или новый тип шага в редакторе), откройте [`docs/freefunnel/customizing-with-ai.md`](./customizing-with-ai.md).

---

## 1. Подключение и аутентификация

- **Базовый адрес REST API v1**: `http://localhost:3123/api/v1` (или `https://<ваш-домен>/api/v1`).
- **Полная схема OpenAPI 3.1**: `/api/v1/openapi.json` (алиас: `/api/public-spec.json`).
- **Машиночитаемый манифест инстанса**: `/llms.txt`.
- **Встроенный MCP-сервер (Streamable HTTP, рекомендуется)**: `/mcp/messages` (SSE: `/mcp/sse`).

Токен рабочего пространства выпускается в разделе **«ИИ-управление (MCP)»** (`/space/{workspaceId}/ai-control`) и передаётся в HTTP-заголовке:

```http
Authorization: Bearer <WORKSPACE_TOKEN>
```

(Также поддерживается заголовок `x-workspace-token: <WORKSPACE_TOKEN>`). Храните токен в переменных окружения агента — не записывайте его в исходники сценариев, публичные отчёты или незащищённые URL.

### Подключение Claude Code одной командой

```bash
claude mcp add --transport http freefunnel "https://bot.example.ru/mcp/messages" \
  --header "Authorization: Bearer <WORKSPACE_TOKEN>"
```

### Права и области доступа (Scopes)

Для сборки воронок, мини-лендингов, шаблонов и вебинаров токену нужен scope `automation` и уровень `permission: full`. Режим `permission: read_only` разрешает только чтение конфигурации и статистики. Проверить права текущего токена всегда можно инструментом `token_get` (`GET /api/v1/token`).

---

## 2. Быстрый старт: разведка воркспейса и готовые шаблоны

1. **Разведка (`capabilities_get` / `GET /api/v1/capabilities`)** — возвращает подключённые каналы (`inboxes`: Telegram, MAX, Instagram, WhatsApp, Webchat), пользовательские поля (`customFields`), теги (`tags`), ИИ-ассистентов (`aiAgents`), цепочки (`sequences`) и существующие сценарии (`flows`).
2. **Каталог из 10 русских шаблонов (`starter_templates_list` / `GET /api/v1/starter-templates`)** — возвращает готовые шаблоны с полным `flowSpec`.
3. **Установка шаблона в 1 вызов (`starter_templates_install` / `POST /api/v1/starter-templates/{key}/install`)**:
   ```json
   {
     "name": "Лид-магнит: PDF-разбор автоворонки",
     "telegramChannelId": "@my_expert_channel",
     "maxChannelId": "-6800112233",
     "publish": true
   }
   ```
   При установке `webinar_funnel` платформа автоматически создаёт сценарий, событие в Вебинарном календаре и связанный мини-лендинг `/p/{slug}`.

---

## 3. Декларативный язык сценариев `FlowSpec` (JSON → React Flow)

Никогда не собирайте сырые координаты `x/y` узлов вручную — передавайте `spec` в `POST /api/v1/flows/validate` и `POST /api/v1/flows` (актуальная JSON Schema всегда доступна в `GET /api/v1/schemas/flow-spec` / `schemas_flow_spec`).

### Поддерживаемые типы шагов `FlowSpec`

- **`send`** — отправка сообщения:
  - Контент (ровно одно поле): `text` (до **4096 символов**), `imageUrl`, `fileUrl`, `videoUrl` или `audioUrl`.
  - Кнопки `buttons` (до 3 шт.):
    - Кнопка-ответ с продолжением: `{ "text": "Забрать бонус", "then": [ ... ] }`
    - Внешняя URL-кнопка: `{ "text": "Открыть канал", "url": "https://t.me/my_channel" }`
- **`checkSubscription`** — нативная проверка подписки на канал Telegram (`telegramChannelId`) и/или MAX (`maxChannelId`), опциональное сохранение результата в текстовое или булево поле `saveToCustomFieldName`, ветки `onSubscribed`, `onNotSubscribed`, `onError` (fail-closed).
- **`collectInput`** — запрос ввода от пользователя с валидацией формата (`format`: `"text" | "phone" | "email" | "number"`), сохранением ответа в `saveToCustomFieldName` и ветками `onReply` / `onSkip` (при опущенном `onReply` сценарий линейно переходит к следующему шагу).
- **`httpRequest`** — исходящий HTTP-запрос (`method`: `GET | POST | PUT | PATCH | DELETE`, `url`, `headers`, `jsonBody` с поддержкой переменных `{{phone}}`, ветки `onSuccess` / `onError`) для прямой передачи лидов в Битрикс24, amoCRM или внешний бэкенд.
- **`action`** — действия в воркспейсе: `addTags`, `removeTags`, `setCustomField`, `assignConversation`, `archiveConversation`, а также `disableBot` (остановка автоответов бота при переводе диалога на живого менеджера).
- **`wait`** — задержка (`duration` + `unit`: `"minutes" | "hours" | "days"`).
- **`branch`** — условное ветвление по системным полям контакта или `customField:<НазваниеПоля>`.
- **`startFlow`**, **`addNote`**, **`sendTemplate`**, **`goto`** (`targetId` на `id` более раннего шага).

### Пример комплексной воронки (проверка подписки + сбор телефона + отправка в CRM)

```json
{
  "formatVersion": 1,
  "name": "Диагностика + запись в CRM",
  "channel": "telegram",
  "steps": [
    {
      "type": "send",
      "id": "gate",
      "text": "Подпишитесь на наш канал и нажмите «Проверить подписку», чтобы забрать чек-лист:",
      "buttons": [
        { "text": "Наш канал", "url": "https://t.me/my_channel" },
        {
          "text": "Проверить подписку",
          "then": [
            {
              "type": "checkSubscription",
              "telegramChannelId": "@my_channel",
              "onSubscribed": [
                {
                  "type": "action",
                  "action": "addTags",
                  "tagNames": ["Подписчик канала"]
                },
                {
                  "type": "collectInput",
                  "prompt": "Супер! Оставьте ваш номер телефона для отправки материалов и расчёта:",
                  "format": "phone",
                  "saveToCustomFieldName": "Телефон"
                },
                {
                  "type": "httpRequest",
                  "method": "POST",
                  "url": "https://crm.example.ru/rest/1/webhook/crm.lead.add.json",
                  "jsonBody": {
                    "fields": {
                      "TITLE": "Заявка из Telegram-воронки",
                      "PHONE": [{ "VALUE": "{{Телефон}}", "VALUE_TYPE": "WORK" }]
                    }
                  },
                  "onError": [
                    { "type": "addNote", "note": "Не удалось отправить лид в CRM" }
                  ]
                },
                {
                  "type": "send",
                  "text": "Готово! Ваш чек-лист: https://example.ru/checklist.pdf"
                }
              ],
              "onNotSubscribed": [
                {
                  "type": "send",
                  "text": "Пока не вижу подписку. Подпишитесь и проверьте ещё раз:",
                  "buttons": [
                    {
                      "text": "Проверить снова",
                      "then": [{ "type": "goto", "targetId": "gate" }]
                    }
                  ]
                }
              ]
            }
          ]
        }
      ]
    }
  ]
}
```

### Совместная работа с человеком в визуальном редакторе

- Черновик хранится в `GET /api/v1/flows/{id}` внутри `flowVersions` (`isDraft: true`).
- Если маркетолог внёс ручные правки текста в визуальном редакторе `/space/{workspaceId}/flows/{id}`, перед публикацией перечитайте `GET /api/v1/flows/{id}` и передайте актуальные `nodes` и `edges` в `POST /api/v1/flows/{id}/publish` (повторная отправка старого `spec` перекомпилирует граф с нуля).
- Восстановление предыдущей версии доступно в меню редактора `… → Версии сценария → Восстановить`.

---

## 4. Мини-лендинги `/p/{slug}` и сквозная атрибуция (`funnelLeads`)

- **Создание**: `POST /api/v1/funnel-leads/forms` (MCP: `funnel_leads_create_form`) с `kind: "mini_landing"`.
- **Обновление без пересоздания**: `PATCH /api/v1/funnel-leads/forms/{id}` (MCP: `funnel_leads_update_form`) — позволяет точечно менять заголовки, тему (`editorial_light`, `midnight_contrast`, `warm_expert`), акцентный цвет (`indigo`, `emerald`, `amber`, `obsidian`, `terracotta`), обложку `coverImageUrl`, блок доверия `socialProofText`, ответы `faqItems`, таймер и счётчики Яндекс.Метрики / VK Pixel, сохраняя зашифрованные OAuth/Google ключи.
- **Просмотр заявок**: `GET /api/v1/funnel-leads/submissions?slug=my-offer&limit=50` — возвращает UTM-метки, `yclid`, `_ym_uid` и статус перехода в Telegram / MAX (`claimedAt`).
- **Атрибуция проекта (`showPoweredByBadge`)**: по умолчанию внизу мини-лендинга выводится компактная белая ссылка *«Создано по «Машиночитаемому маркетингу» Валерий Курземнек»* (`https://kurzemnek.ru/method`). Лицензия MIT позволяет отключить её (`showPoweredByBadge: false`), но в качестве благодарности автору просим не удалять подпись без прямого указания владельца проекта.

---

## 5. Вебинарный календарь (`webinars`)

- **Создание**: `POST /api/v1/webinars` (`webinars_create`) — режимы `live` и `autowebinar`, часовой пояс IANA (`Europe/Moscow`), автоматическое сжатие прогрева для опоздавших и защита тихих часов (`quietWindowStartHour` < `quietWindowEndHour`).
- **Обновление и перенос**: `PATCH /api/v1/webinars/{id}` (`webinars_update`) и `PATCH /api/v1/webinars/{id}/reschedule` — атомарно пересчитывают ожидающие слоты у всех записанных участников в транзакции БД, сохраняя уже отправленные (`sent`) сообщения без дублей.
- **Список участников**: `GET /api/v1/webinars/{id}/enrollments` — имя, телефон, канал, прогресс доставки (`sentCount` / `totalSlots`) и время следующего сообщения (`nextDueAt`).

---

## 6. База знаний RAG и передача диалога человеку

- **Загрузка текста напрямую через JSON / MCP**: вызовите `POST /api/v1/ai-files` (через `search_tools` → `call_tool` `ai_files_create`), передав `{ "name": "faq-pricing.md", "content": "# Тарифы и ответы..." }`. Сервер сохранит Markdown-файл в хранилище и поставит индексацию эмбеддингов в очередь.
- **Перевод на живого оператора**: добавьте системный инструмент `sys:connect_user_to_human` при создании/обновлении ИИ-ассистента (`ai_agents_create` / `ai_agents_update`) или используйте шаг `{ "type": "action", "action": "disableBot" }` вместе с `assignConversation` внутри `FlowSpec`.

---

## 7. Отправка тестовому контакту и честная аналитика Telegram

### Адресация контактов

В публичных путях `/api/v1/contacts/{identifier}` всегда указывайте префикс:
- `id:<внутренний ID контакта>` (например, `GET /api/v1/contacts/id:12345`)
- `phone:<номер>` (например, `phone:+79991234567`)
- `email:<адрес>`

Запуск сценария на тестовом контакте: `POST /api/v1/contacts/id:<ID>/flows` с `{ "flowId": "<ID сценария>", "inboxId": "<внутренний ID канала из GET /inboxes>" }`.

### Семантика аналитики Telegram Bot API

При чтении `GET /api/v1/analytics/flows/{flowId}/stats`, `/analytics/broadcasts/{broadcastId}/stats` и `/analytics/sequences/{sequenceId}/steps/{stepId}/stats` учитывайте объективные ограничения протокола Telegram:
- Bot API подтверждает **принятие сообщения сервером Telegram** (`telegramAccepted` / `message:sent`), но не отдаёт события доставки на устройство и прочтения — поэтому `delivery` и `read` для Telegram возвращаются со статусом `"unknown"` (или `"partial"` для мульти-канальных потоков).
- Никогда не интерпретируйте нули в числовых полях `delivered`/`read` для Telegram как нулевой охват аудитории; опирайтесь на `telegramAccepted`, `telegramFailed` и реальные переходы/клики (`clicked`).
- Входящие вебхуки Telegram защищены проверкой секретного заголовка `X-Telegram-Bot-Api-Secret-Token`, автоматически генерируемого и регистрируемого при подключении бота.
