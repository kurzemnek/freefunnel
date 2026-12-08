import { z } from "zod"

const DIGITS_REGEX = /^\d+$/

const zodIdString = () =>
  z.string().regex(DIGITS_REGEX, { message: "Некорректный идентификатор" })

export const ruIntegrationKindSchema = z.enum([
  "payment_inbound",
  "crm_outbound",
])
export type RuIntegrationKind = z.infer<typeof ruIntegrationKindSchema>

export const ruPaymentProviderSchema = z.enum([
  "yookassa",
  "prodamus",
  "getcourse",
  "robokassa",
  "tbank",
])
export type RuPaymentProvider = z.infer<typeof ruPaymentProviderSchema>

export const ruCrmProviderSchema = z.enum(["bitrix24", "amocrm"])
export type RuCrmProvider = z.infer<typeof ruCrmProviderSchema>

export const ruIntegrationProviderSchema = z.enum([
  "yookassa",
  "prodamus",
  "getcourse",
  "robokassa",
  "tbank",
  "bitrix24",
  "amocrm",
])
export type RuIntegrationProvider = z.infer<typeof ruIntegrationProviderSchema>

export const robokassaAlgorithmSchema = z.enum(["auto", "md5", "sha256"])
export type RobokassaAlgorithm = z.infer<typeof robokassaAlgorithmSchema>

export const ruIntegrationEventStatusSchema = z.enum([
  "processed",
  "unmatched",
  "duplicate",
  "failed",
])
export type RuIntegrationEventStatus = z.infer<
  typeof ruIntegrationEventStatusSchema
>

export const RU_PAYMENT_PROVIDERS: readonly RuPaymentProvider[] = [
  "yookassa",
  "prodamus",
  "getcourse",
  "robokassa",
  "tbank",
]

export const RU_CRM_PROVIDERS: readonly RuCrmProvider[] = ["bitrix24", "amocrm"]

export type RuProviderMeta = {
  id: RuIntegrationProvider
  kind: RuIntegrationKind
  label: string
  subtitle: string
  secretLabel: string
  secretPlaceholder: string
  secretHelp: string
  setupSteps: readonly [string, string, string]
  buyerMappingHint: string
}

export const RU_PROVIDER_META: Record<RuIntegrationProvider, RuProviderMeta> = {
  yookassa: {
    id: "yookassa",
    kind: "payment_inbound",
    label: "ЮKassa",
    subtitle: "HTTP-уведомления payment.succeeded",
    secretLabel: "Секретный ключ проверки вебхука",
    secretPlaceholder: "live_... или секретный токен уведомлений",
    secretHelp:
      "Укажите секретный ключ магазина или отдельный секрет проверки для ?secret=... либо заголовка X-Yookassa-Secret / Authorization.",
    setupSteps: [
      "В личном кабинете ЮKassa откройте «Интеграция → HTTP-уведомления».",
      "Вставьте адрес вебхука с параметром ?secret=<ваш_ключ> (либо передавайте секрет в заголовке X-Yookassa-Secret) и включите событие payment.succeeded.",
      "При создании платежа передавайте metadata.telegram_id, metadata.contact_id, metadata.phone или чек 54-ФЗ (receipt.customer.phone / email).",
    ],
    buyerMappingHint:
      "Сопоставление покупателя: object.metadata.contact_id → metadata.telegram_id → телефон (metadata.phone / receipt.customer.phone) → email.",
  },
  prodamus: {
    id: "prodamus",
    kind: "payment_inbound",
    label: "Prodamus",
    subtitle: "Платёжная форма с проверкой заголовка Sign (HMAC-SHA256)",
    secretLabel: "Секретный ключ Prodamus",
    secretPlaceholder: "Секретный ключ из настроек платёжной страницы",
    secretHelp:
      "Используется для криптографической проверки заголовка Sign по алгоритму рекурсивной сортировки ключей JSON (HMAC-SHA256).",
    setupSteps: [
      "В личном кабинете Prodamus откройте «Настройки → Настройки уведомлений».",
      "Вставьте URL вебхука ниже в поле «URL для уведомлений».",
      "Скопируйте секретный ключ из раздела «Секретный ключ» вашей платёжной страницы и вставьте его в поле ниже.",
    ],
    buyerMappingHint:
      "Сопоставление покупателя: _param_contact_id → _param_telegram_id → customer_phone → customer_email.",
  },
  getcourse: {
    id: "getcourse",
    kind: "payment_inbound",
    label: "GetCourse",
    subtitle: "Процесс по заказам → блок «Вызвать URL»",
    secretLabel: "Секретный ключ вызова (secret)",
    secretPlaceholder: "Придумайте надёжный ключ, например gc_sec_9f8a...",
    secretHelp:
      "Проверяется в параметре ?secret=... или заголовке X-GC-Secret при каждом вызове из процесса GetCourse.",
    setupSteps: [
      "В GetCourse создайте или откройте процесс по заказам с условием «Заказ завершён / оплачен».",
      "Добавьте блок «Вызвать URL» (метод POST или GET) и вставьте адрес вебхука с параметром ?secret=<ваш_ключ>.",
      "Добавьте в URL или тело переменные заказа: deal_number={object.number}&deal_cost={object.cost_money_value}&phone={object.user.phone}&email={object.user.email}&telegram_id={object.user.telegram_id}.",
    ],
    buyerMappingHint:
      "Сопоставление покупателя: contact_id → telegram_id → phone → email.",
  },
  robokassa: {
    id: "robokassa",
    kind: "payment_inbound",
    label: "Robokassa",
    subtitle:
      "ResultURL с подписью Пароля #2 (MD5 / SHA256) и ответом OK{InvId}",
    secretLabel: "Пароль #2 (Технические настройки Robokassa)",
    secretPlaceholder: "Пароль #2 из настроек магазина Robokassa",
    secretHelp:
      "Проверяет контрольную сумму SignatureValue (OutSum:InvId:Пароль#2[:Shp_*]) и возвращает серверу Robokassa текст OK{InvId}.",
    setupSteps: [
      "В личном кабинете Robokassa откройте «Мои магазины → Технические настройки».",
      "В поле «Result URL» вставьте адрес вебхука ниже (метод POST или GET) и выберите алгоритм расчёта хеша MD5 или SHA256.",
      "Скопируйте «Пароль #2» в поле ниже. Для точной склейки с ботом передавайте в ссылку оплаты Shp_telegram_id, Shp_contact_id или Shp_phone.",
    ],
    buyerMappingHint:
      "Сопоставление покупателя: Shp_contact_id → Shp_telegram_id → Shp_phone → EMail.",
  },
  tbank: {
    id: "tbank",
    kind: "payment_inbound",
    label: "Т-Касса",
    subtitle: "Нотификации Т-Банка (Token SHA-256, ответ OK)",
    secretLabel: "Пароль терминала Т-Кассы",
    secretPlaceholder: "Пароль из настроек терминала Т-Бизнес",
    secretHelp:
      "Проверяет поле Token по официальному алгоритму Т-Кассы (сортировка скалярных полей + Password, SHA-256) и отвечает текстом OK.",
    setupSteps: [
      "В личном кабинете Т-Бизнес откройте «Интернет-эквайринг → Магазины → Терминалы → Настроить».",
      "Включите нотификации по протоколу HTTP и укажите URL вебхука ниже.",
      "Скопируйте пароль терминала в поле ниже. При инициализации платежа передавайте DATA.telegram_id, DATA.contact_id, DATA.Phone или DATA.Email.",
    ],
    buyerMappingHint:
      "Сопоставление покупателя: DATA.contact_id → DATA.telegram_id → DATA.Phone (или Receipt.Phone) → DATA.Email (или Receipt.Email).",
  },
  bitrix24: {
    id: "bitrix24",
    kind: "crm_outbound",
    label: "Битрикс24",
    subtitle: "Создание лидов через входящий вебхук crm.lead.add",
    secretLabel: "URL входящего вебхука Битрикс24",
    secretPlaceholder: "https://company.bitrix24.ru/rest/1/xxxxxxxxxxxx/",
    secretHelp:
      "Вебхук шифруется при хранении, проверяется защитой от SSRF и вызывает метод crm.lead.add.json.",
    setupSteps: [
      "В вашем портале Битрикс24 откройте «Разработчикам → Другое → Входящий вебхук».",
      "В блоке «Настройка прав» выберите право доступа «CRM (crm)» и сохраните вебхук.",
      "Скопируйте URL вида https://company.bitrix24.ru/rest/1/xxxxx/ и нажмите «Отправить тестовый лид» для проверки.",
    ],
    buyerMappingHint:
      "Передаются поля TITLE, NAME, PHONE, EMAIL, сумма оплаты, UTM-метки и комментарий.",
  },
  amocrm: {
    id: "amocrm",
    kind: "crm_outbound",
    label: "amoCRM",
    subtitle: "Комплексное создание сделок и контактов (/api/v4/leads/complex)",
    secretLabel: "Долгосрочный токен доступа (Bearer)",
    secretPlaceholder: "eyJ0eXAiOiJKV1QiLCJhbGciOi...",
    secretHelp:
      "Токен шифруется при хранении. Запросы отправляются только на проверенные домены *.amocrm.ru / *.kommo.com.",
    setupSteps: [
      "В amoCRM откройте «amoМаркет → Создать интеграцию (внешняя интеграция)» с правами на CRM.",
      "На вкладке «Ключи и доступы» выпустите долгосрочный токен и скопируйте его.",
      "Укажите адрес вашего аккаунта (например company.amocrm.ru), при необходимости ID воронки и этапа, затем отправьте тестовый лид.",
    ],
    buyerMappingHint:
      "Создаёт сделку с привязанным контактом (телефон, email, имя и бюджет заказа).",
  },
}

export const ruIntegrationRuleConfigSchema = z.object({
  robokassaAlgorithm: robokassaAlgorithmSchema.optional(),
  subdomain: z.string().trim().max(160).optional(),
  pipelineId: z.number().int().positive().nullable().optional(),
  statusId: z.number().int().positive().nullable().optional(),
  syncPayments: z.boolean().optional(),
  secretHint: z.string().max(120).nullable().optional(),
})

export type RuIntegrationRuleConfig = z.infer<
  typeof ruIntegrationRuleConfigSchema
>

export const createRuIntegrationRuleRequest = z.object({
  kind: ruIntegrationKindSchema,
  provider: ruIntegrationProviderSchema,
  name: z.string().trim().min(1, "Укажите название подключения").max(160),
  active: z.boolean().default(true),
  secretValue: z
    .string()
    .trim()
    .min(1, "Укажите секретный ключ или адрес вебхука")
    .max(4096),
  assignTagId: zodIdString().nullable().optional(),
  triggerFlowId: zodIdString().nullable().optional(),
  config: ruIntegrationRuleConfigSchema.optional(),
})

export type CreateRuIntegrationRuleRequest = z.infer<
  typeof createRuIntegrationRuleRequest
>

export const updateRuIntegrationRuleRequest = z.object({
  id: zodIdString(),
  name: z.string().trim().min(1).max(160).optional(),
  active: z.boolean().optional(),
  secretValue: z.string().trim().max(4096).nullable().optional(),
  assignTagId: zodIdString().nullable().optional(),
  triggerFlowId: zodIdString().nullable().optional(),
  config: ruIntegrationRuleConfigSchema.optional(),
})

export type UpdateRuIntegrationRuleRequest = z.infer<
  typeof updateRuIntegrationRuleRequest
>

export const deleteRuIntegrationRuleRequest = z.object({
  id: zodIdString(),
})

export type DeleteRuIntegrationRuleRequest = z.infer<
  typeof deleteRuIntegrationRuleRequest
>

export const runRuIntegrationTestRequest = z.object({
  ruleId: zodIdString(),
})

export type RunRuIntegrationTestRequest = z.infer<
  typeof runRuIntegrationTestRequest
>

export type RuIntegrationRuleDto = {
  id: string
  workspaceId: string
  kind: RuIntegrationKind
  provider: RuIntegrationProvider
  name: string
  webhookToken: string
  active: boolean
  hasSecret: boolean
  secretHint: string | null
  assignTagId: string | null
  triggerFlowId: string | null
  config: RuIntegrationRuleConfig
  eventsCount: number
  lastEventAt: Date | string | null
  lastError: string | null
  createdAt: Date | string
  updatedAt: Date | string
}

export type RuIntegrationEventDto = {
  id: string
  workspaceId: string
  ruleId: string
  ruleName: string | null
  provider: RuIntegrationProvider | null
  externalId: string
  status: RuIntegrationEventStatus
  amount: string | null
  currency: string | null
  buyerIdentifier: string | null
  contactId: string | null
  contactName: string | null
  summary: string
  createdAt: Date | string
}
