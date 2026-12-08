# Кастомизация FreeFunnel силами ИИ-агента / Customizing FreeFunnel with AI Coding Agents

**FreeFunnel (MIT)** спроектирован не как закрытый «чёрный ящик», а как чистая модульная TypeScript-кодовая база, которую ваш ИИ-агент (**Claude Code**, **Cursor**, **Codex**, **Windsurf**, **OpenClaw**) может безопасно дорабатывать под любой бизнес за считанные минуты: менять бренд и палитру, принимать оплаты российских платёжных систем (**ЮKassa**, **Prodamus**, **Robokassa**, **Tribute**), синхронизировать сделки с **amoCRM** и **Битрикс24** или добавлять собственные блоки в визуальный редактор воронок.

В каталоге `.claude/commands/` уже лежат готовые слэш-команды для Claude Code:
- `/customize-brand` — полный White-Label ребрендинг, шрифты, CSS-темы и палитры мини-лендингов `/p/[slug]`
- `/add-payment-webhook` — приём оплат ЮKassa, Prodamus, Robokassa или Tribute с проверкой криптоподписи, выдачей тега, отправкой офлайн-конверсии в Яндекс.Метрику и запуском сценария выдачи доступа
- `/add-crm-sync` — двухсторонняя или односторонняя передача лидов и статусов в amoCRM v4 и Битрикс24
- `/add-flow-step` — сквозное добавление нового типа шага в схему `flow-config`, воркер, визуальный холст и компилятор `FlowSpec`

---

## Оглавление / Contents

1. [White-Label ребрендинг и визуальные темы (`FF_BRAND_*`, `themes`, `/p/[slug]`)](#1-white-label-ребрендинг-и-визуальные-темы)
2. [Вебхуки российских платёжных систем (ЮKassa, Prodamus, Robokassa, Tribute)](#2-вебхуки-российских-платёжных-систем-юkassa-prodamus-robokassa-tribute)
3. [Интеграция с amoCRM v4 и Битрикс24](#3-интеграция-с-amocrm-v4-и-битрикс24)
4. [Добавление собственного шага сценария (End-to-End Flow Step)](#4-добавление-собственного-шага-сценария-end-to-end-flow-step)
5. [Обязательные архитектурные инварианты при правке кода](#5-обязательные-архитектурные-инварианты-при-правке-кода)

---

## 1. White-Label ребрендинг и визуальные темы

### 1.1. Переменные окружения бренда (`.env`)

На уровне инстанса (`deploy/freefunnel/.env` или корневой `.env`) задайте параметры бренда для кабинета и публичных страниц:

```dotenv
FF_BRAND_NAME="Acme Funnels"
FF_BRAND_SUPPORT_URL="https://t.me/acme_support"
FF_BRAND_LOGO_URL="/brand/logo.svg"
FF_BRAND_HIDE_POWERED_BY="true"
```

### 1.2. Где лежат токены дизайн-системы и темы кабинета

| Назначение | Точный путь в репозитории |
|---|---|
| Базовые OKLCH/HSL переменные дизайн-системы (`--primary`, `--background`, `--card`, `--radius`) | `packages/ui/src/styles/default.css` |
| Глобальные стили билдера, шрифтовые пары и оверрайды тем | `apps/builder/src/app/globals.css` |
| Шапка бокового меню, логотип и переключатель воркспейса | `apps/builder/src/components/app-sidebar.tsx` |
| Настройки тенанта (имя инстанса в OpenAPI / заголовках страниц) | `apps/builder/src/features/tenant/utils.ts` |

### 1.3. Добавление фирменной палитры на мини-лендинги `/p/[slug]`

Схема и рендер мини-лендингов полностью изолированы в двух файлах:
1. **Схема конфигурации (client-safe)**: `packages/business/src/funnel-leads/mini-landing-config.ts`
   - Расширьте `miniLandingThemeSchema` (пресеты фона/типографики: `editorial_light`, `midnight_contrast`, `warm_expert`) или `miniLandingAccentColorSchema` (`indigo`, `emerald`, `amber`, `obsidian`, `terracotta`).
   - Важно: `mini-landing-config.ts` импортируется напрямую в `"use client"` компоненты — используйте в нём только `zod` и сохраняйте `.default(...)` + `.describe(...)` на каждом поле.
2. **Публичный рендер и превью смартфона**: `apps/builder/src/features/mini-landings/public-mini-landing.tsx` и `apps/builder/src/features/mini-landings/mini-landings-view.tsx`
   - Добавьте CSS-классы новой палитры в карту акцентов и проверьте контраст кнопок Telegram и MAX.
   - Ориентируйтесь на общий гайд интерфейса [`docs/freefunnel/design-guide.md`](./design-guide.md).
   - **Просьба при кастомизации:** на публичных страницах `/p/[slug]` снизу рендерится компактная белая подпись `Создано по «Машиночитаемому маркетингу» Валерий Курземнек` (`https://kurzemnek.ru/method`, управляется флагом `showPoweredByBadge`). Лицензия MIT разрешает отключить её, но в качестве благодарности за открытый продукт просим сохранять эту подпись, если пользователь явно не попросил её убрать.

---

## 2. Вебхуки российских платёжных систем (ЮKassa, Prodamus, Robokassa, Tribute)

Когда подписчик оплачивает продукт по ссылке из бота (в которую вы передали внутренний `contactId`, например `?ff_contact_id={{id}}` или `metadata.contactId`), платёжный шлюз присылает HTTP POST вебхук.

### Единая архитектура платёжного обработчика

Создайте Route Handler в `apps/builder/src/app/api/webhooks/payments/[provider]/route.ts`:
1. **Прочитайте сырое тело (`await req.text()`) и проверьте криптографическую подпись** до любых обращений к БД (`crypto.timingSafeEqual`).
2. **Проверьте идемпотентность** (например, по `paymentId` / `InvId` в заметках контакта или отдельном ключе Redis), чтобы повторный вебхук шлюза не выдал доступ дважды.
3. **Найдите контакт в целевом `workspaceId`** (`contactModel`), присвойте тег оплаты (`contactService`), отправьте офлайн-конверсию в **Яндекс.Метрику** (`uploadMetrikaOfflineConversion` по сохранённому `yclid` / `metrikaClientId` из `funnelLeadSubmissionModel`) и поставьте в очередь BullMQ сценарий выдачи продукта (`IntegrationJobAction.sendFlow`).

### Проверка подписей по провайдерам

- **ЮKassa (`yookassa`)**: проверяйте IP-диапазон ЮKassa и/или перепроверяйте статус платежа прямым серверным запросом `GET https://api.yookassa.ru/v3/payments/{object.id}` с Basic-авторизацией `shopId:secretKey` (`object.status === "succeeded"` и совпадение суммы).
- **Prodamus (`prodamus`)**: заголовок `Sign` — рекурсивно отсортируйте ключи объекта тела, приведите все листовые значения к строкам, сериализуйте в JSON (экранируя `/` как `\/`) и сверьте `createHmac("sha256", PRODAMUS_SECRET).update(serialized).digest("hex")` через `timingSafeEqual`.
- **Robokassa (`robokassa`)**: ResultURL (`OutSum`, `InvId`, `SignatureValue`, кастомные `Shp_contactId`) — сверьте `MD5/SHA256("${OutSum}:${InvId}:${ROBOKASSA_PASS2}:Shp_contactId=${Shp_contactId}")` в верхнем регистре и верните текстовый ответ `OK${InvId}`.
- **Tribute (`tribute`)**: Telegram-донаты и подписки — проверьте заголовок `trbt-signature` как `createHmac("sha256", TRIBUTE_API_KEY).update(rawBody).digest("hex")` и сопоставьте `telegram_user_id` через `contactInboxModel` (`channel = "telegram"`, `sourceId = String(telegram_user_id)`).

### Готовый шаблон обработчика (TypeScript)

```ts
// apps/builder/src/app/api/webhooks/payments/[provider]/route.ts
import { createHmac, timingSafeEqual } from "node:crypto"
import { contactService, uploadMetrikaOfflineConversion } from "@chatbotx.io/business"
import { and, db, desc, eq } from "@chatbotx.io/database/client"
import {
  contactInboxModel,
  conversationModel,
  funnelLeadSubmissionModel,
} from "@chatbotx.io/database/schema"
import { webhookChannelOrigin } from "@chatbotx.io/events/context"
import { IntegrationJobAction, integrationQueue } from "@chatbotx.io/worker-config"
import { NextResponse } from "next/server"

function safeVerifyHexHmac(rawBody: string, secret: string, headerHex: string): boolean {
  const expected = Buffer.from(
    createHmac("sha256", secret).update(rawBody, "utf8").digest("hex"),
    "utf8",
  )
  const received = Buffer.from(headerHex.trim().toLowerCase(), "utf8")
  return expected.byteLength === received.byteLength && timingSafeEqual(expected, received)
}

export async function POST(
  req: Request,
  context: { params: Promise<{ provider: string }> },
) {
  const { provider } = await context.params
  const rawBody = await req.text()

  // 1. Verify provider signature (example: Tribute HMAC-SHA256)
  if (provider === "tribute") {
    const secret = process.env.TRIBUTE_WEBHOOK_SECRET ?? ""
    const sig = req.headers.get("trbt-signature") ?? ""
    if (!(secret && sig && safeVerifyHexHmac(rawBody, secret, sig))) {
      return new NextResponse("Invalid signature", { status: 401 })
    }
  }

  const payload = JSON.parse(rawBody) as {
    workspaceId: string
    contactId: string
    paidFlowId?: string
  }

  // 2. Tag contact as paid buyer
  await contactService.addTagsByName({
    workspaceId: payload.workspaceId,
    contactId: payload.contactId,
    tagNames: ["Оплата получена"],
  })

  // 3. Optional: upload offline purchase goal to Yandex Metrika if yclid/ClientId exists
  const [lead] = await db
    .select()
    .from(funnelLeadSubmissionModel)
    .where(
      and(
        eq(funnelLeadSubmissionModel.workspaceId, payload.workspaceId),
        eq(funnelLeadSubmissionModel.contactId, payload.contactId),
      ),
    )
    .orderBy(desc(funnelLeadSubmissionModel.createdAt))
    .limit(1)

  if (lead && process.env.METRIKA_COUNTER_ID && process.env.METRIKA_OAUTH_TOKEN) {
    await uploadMetrikaOfflineConversion({
      counterId: process.env.METRIKA_COUNTER_ID,
      oauthToken: process.env.METRIKA_OAUTH_TOKEN,
      goalName: "ff_order_paid",
      yclid: lead.yclid,
      metrikaClientId: lead.metrikaClientId,
    })
  }

  // 4. Trigger fulfillment flow in messenger
  if (payload.paidFlowId) {
    const [inbox] = await db
      .select()
      .from(contactInboxModel)
      .where(eq(contactInboxModel.contactId, payload.contactId))
      .limit(1)
    const [conversation] = inbox
      ? await db
          .select()
          .from(conversationModel)
          .where(eq(conversationModel.contactInboxId, inbox.id))
          .limit(1)
      : []

    if (inbox && conversation) {
      await integrationQueue.add(IntegrationJobAction.sendFlow, {
        type: IntegrationJobAction.sendFlow,
        data: {
          conversationId: conversation.id,
          contactInboxId: inbox.id,
          flowId: payload.paidFlowId,
          origin: webhookChannelOrigin(),
        },
      })
    }
  }

  return NextResponse.json({ ok: true })
}
```

---

## 3. Интеграция с amoCRM v4 и Битрикс24

В FreeFunnel есть **два способа** передавать лиды и сделки в CRM — без правки кода (через `FlowSpec` `httpRequest`) и на уровне серверного хука.

### Вариант А (без пересборки Docker): шаг `httpRequest` прямо в `FlowSpec`

#### Битрикс24 (`crm.lead.add.json` с UTM-метками)

```json
{
  "type": "httpRequest",
  "method": "POST",
  "url": "https://company.bitrix24.ru/rest/1/ВАШ_ВЕБХУК_КЛЮЧ/crm.lead.add.json",
  "headers": {
    "Content-Type": "application/json"
  },
  "jsonBody": {
    "fields": {
      "TITLE": "Заявка из бота FreeFunnel: {{first_name}}",
      "NAME": "{{first_name}}",
      "PHONE": [{ "VALUE": "{{phone}}", "VALUE_TYPE": "WORK" }],
      "SOURCE_ID": "UC_TELEGRAM",
      "UTM_SOURCE": "{{utm_source}}",
      "UTM_CAMPAIGN": "{{utm_campaign}}"
    },
    "params": { "REGISTER_SONET_EVENT": "Y" }
  },
  "onError": [
    { "type": "addNote", "note": "Ошибка отправки лида в Битрикс24" }
  ]
}
```

#### amoCRM API v4 (`POST /api/v4/leads/complex`)

```json
{
  "type": "httpRequest",
  "method": "POST",
  "url": "https://subdomain.amocrm.ru/api/v4/leads/complex",
  "headers": {
    "Authorization": "Bearer ВАШ_ДОЛГОСРОЧНЫЙ_ТОКЕН_AMOCRM",
    "Content-Type": "application/json"
  },
  "jsonBody": "[{\"name\":\"Сделка из мессенджера\",\"_embedded\":{\"contacts\":[{\"first_name\":\"{{first_name}}\",\"custom_fields_values\":[{\"field_code\":\"PHONE\",\"values\":[{\"value\":\"{{phone}}\"}]}]}]}}]"
}
```

### Вариант Б (серверный хук для всех мини-лендингов): `funnel-leads/service.ts`

Если нужно автоматически пушить в CRM каждую заявку с `/p/{slug}` и вход в бота (`site_lead` и `bot_claimed`), добавьте вызов вашего CRM-клиента в приватный метод `syncSubmissionSideEffects` внутри `packages/business/src/funnel-leads/service.ts` — он уже исполняется асинхронно (`void this.syncSubmissionSideEffects(...)`) и передаёт полный набор `submission.utmSource`, `utmMedium`, `utmCampaign`, `yclid`, `phone`, `contactId`.

---

## 4. Добавление собственного шага сценария (End-to-End Flow Step)

Чтобы добавить новый нативный шаг (например, проверку заказа во внешней ERP или генерацию персонального PDF-сертификата) так, чтобы он работал и в визуальном редакторе, и у ИИ-агентов через MCP:

1. **Зарегистрируйте идентификатор шага**:
   - `packages/flow-config/src/steps/step-action.ts` → добавьте имя шага в `stepTypes = z.enum([...])`.
2. **Опишите Zod-схему и фабрику дефолтов**:
   - Создайте `packages/flow-config/src/steps/<my-step>.ts` с `myStepSchema` и `myStepDefaultFn()`. Если шаг ветвится по исходам, добавьте `states: z.tuple([successStateSchema, errorStateSchema])`.
   - Подключите `myStepSchema` в массив `actionSteps` в `packages/flow-config/src/shared.ts` (и экспортируйте из `packages/flow-config/src/index.ts`).
3. **Реализуйте серверное исполнение в воркере**:
   - Создайте обработчик в `apps/worker/src/integration/handlers/<my-step>.ts`, возвращающий `{ status: "success" | "error" | "skip", result }`.
   - Зарегистрируйте его в таблице диспетчеризации `apps/worker/src/integration/handlers/step.ts` и укажите флаг в `apps/worker/src/integration/handlers/flow-utils.ts`.
4. **Добавьте карточку и форму настройки в Builder UI**:
   - Добавьте компонент редактора шага в `apps/builder/src/features/flows/` и переводы ключей в `apps/builder/src/i18n/locales/{ru,en,...}.json` (проверка паритета локалей: `pnpm --filter builder i18n:check`).
5. **Откройте шаг для ИИ-агентов в `FlowSpec`**:
   - Добавьте вариант в `FlowStepSpec` и `flowStepSpecOptions` в `packages/flow-config/src/authoring/spec-schema.ts` (каждое поле обязательно снабдите `.describe(...)`).
   - Добавьте функцию компиляции в `packages/flow-config/src/authoring/compile.ts` и покройте тестом в `packages/flow-config/__tests__/authoring/compile.test.ts` (`expectPublishable(compiled.nodes, compiled.edges)`).

---

## 5. Обязательные архитектурные инварианты при правке кода

1. **Edge Instrumentation (`Web Crypto`)**: `apps/builder/src/instrumentation.ts` транзитивно проверяет `@chatbotx.io/business` и `@chatbotx.io/utils`. В общих бизнес-модулях используйте `crypto.subtle` / `crypto.getRandomValues` вместо статических `import ... from "node:crypto"` (в Route Handlers с `export const runtime = "nodejs"` и в `apps/worker` модули `node:*` разрешены напрямую).
2. **Защита клиентского бандла**: никогда не импортируйте корневой `@chatbotx.io/business` в файлы с `"use client"`.
3. **Изоляция воркспейсов (Zero Cross-Tenant IDOR)**: любой запрос в БД обязан фильтровать по `eq(table.workspaceId, workspaceId)`, а любые переданные клиентом внешние ключи (`inboxId`, `flowId`, `webinarEventId`) должны проверяться на принадлежность этому же `workspaceId`.
4. **Контракты OpenAPI и MCP**: при добавлении публичного маршрута в `apps/builder/src/features/*/api/public.ts` не включайте `workspaceId` в схемы запроса/ответа, добавляйте `.describe(...)` ко всем входным полям, избегайте артиклей `a/an/the` в `summary` и запускайте контрактные тесты:
   ```bash
   pnpm --filter @chatbotx.io/business test
   pnpm --filter @chatbotx.io/flow-config test
   pnpm --filter freefunnel-mcp test
   cd apps/builder && ./node_modules/.bin/vitest run __tests__/public-spec-mcp.test.ts __tests__/public-spec-operations.test.ts
   ```
