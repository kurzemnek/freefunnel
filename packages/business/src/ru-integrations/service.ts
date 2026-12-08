import { and, db, desc, eq, isNull, sql } from "@chatbotx.io/database/client"
import {
  contactInboxModel,
  contactModel,
  contactNoteModel,
  contactsToTagsModel,
  flowModel,
  ruIntegrationEventModel,
  ruIntegrationRuleModel,
  tagModel,
} from "@chatbotx.io/database/schema"
import type {
  ContactModel,
  RuIntegrationRuleModel,
} from "@chatbotx.io/database/types"
import { encryptedDataSchema, encryptUtils } from "@chatbotx.io/encryption"
import { createId } from "@chatbotx.io/utils"
import { z } from "zod"
import { BaseService } from "../base.service"
import { contactInboxService } from "../contact-inbox/service"
import { conversationService } from "../conversation/service"
import { ChatbotXException } from "../errors"
import { logger } from "../logger"
import { createOutgoing } from "../message/create-outgoing"
import {
  type CrmOutboundLeadPayload,
  normalizeAmoCrmHostname,
  normalizeBitrix24EndpointUrl,
  sendAmoCrmLead,
  sendBitrix24Lead,
} from "./crm-client"
import {
  type CreateRuIntegrationRuleRequest,
  RU_CRM_PROVIDERS,
  RU_PAYMENT_PROVIDERS,
  RU_PROVIDER_META,
  type RuCrmProvider,
  type RuIntegrationEventDto,
  type RuIntegrationEventStatus,
  type RuIntegrationKind,
  type RuIntegrationProvider,
  type RuIntegrationRuleConfig,
  type RuIntegrationRuleDto,
  type RuPaymentProvider,
  ruIntegrationEventStatusSchema,
  ruIntegrationKindSchema,
  ruIntegrationProviderSchema,
  ruIntegrationRuleConfigSchema,
  type UpdateRuIntegrationRuleRequest,
} from "./schema"
import {
  buildSyntheticSignedTestWebhook,
  generateWebhookToken,
  verifyAndParseInboundPayment,
} from "./signatures"

const DIGITS_ONLY_RE = /^\d+$/
const NON_DIGITS_RE = /\D+/g

const storedSecretPayloadSchema = z.object({
  secretValue: z.string().min(1),
})

function buildSecretHint(
  provider: RuIntegrationProvider,
  secretValue: string,
): string {
  const trimmed = secretValue.trim()
  if (provider === "bitrix24") {
    try {
      const parsed = new URL(trimmed)
      return `https://${parsed.hostname}/rest/••••/`
    } catch {
      return "••••••••"
    }
  }
  if (trimmed.length >= 8) {
    return `••••${trimmed.slice(-4)}`
  }
  return "••••••••"
}

function parseRuleConfig(raw: unknown): RuIntegrationRuleConfig {
  const parsed = ruIntegrationRuleConfigSchema.safeParse(raw ?? {})
  return parsed.success ? parsed.data : {}
}

function assertProviderMatchesKind(
  kind: RuIntegrationKind,
  provider: RuIntegrationProvider,
): void {
  if (
    kind === "payment_inbound" &&
    !(RU_PAYMENT_PROVIDERS as readonly string[]).includes(provider)
  ) {
    throw new ChatbotXException(
      "Выбранная система не относится к приёму оплат",
      "badRequest",
      400,
    )
  }
  if (
    kind === "crm_outbound" &&
    !(RU_CRM_PROVIDERS as readonly string[]).includes(provider)
  ) {
    throw new ChatbotXException(
      "Выбранная система не относится к CRM",
      "badRequest",
      400,
    )
  }
}

function validateProviderConfigAndSecret(input: {
  provider: RuIntegrationProvider
  secretValue?: string | null
  config: RuIntegrationRuleConfig
}): RuIntegrationRuleConfig {
  const nextConfig: RuIntegrationRuleConfig = { ...input.config }

  if (input.provider === "bitrix24" && input.secretValue) {
    let endpoint: string
    try {
      endpoint = normalizeBitrix24EndpointUrl(input.secretValue)
    } catch (error) {
      throw new ChatbotXException(
        error instanceof Error
          ? error.message
          : "Некорректный URL вебхука Битрикс24",
        "badRequest",
        400,
      )
    }
    const parsed = new URL(endpoint)
    if (parsed.protocol !== "https:") {
      throw new ChatbotXException(
        "Вебхук Битрикс24 должен начинаться с https://",
        "badRequest",
        400,
      )
    }
  }

  if (input.provider === "amocrm") {
    if (!nextConfig.subdomain?.trim()) {
      throw new ChatbotXException(
        "Укажите поддомен amoCRM (например company.amocrm.ru)",
        "badRequest",
        400,
      )
    }
    try {
      nextConfig.subdomain = normalizeAmoCrmHostname(nextConfig.subdomain)
    } catch (error) {
      throw new ChatbotXException(
        error instanceof Error ? error.message : "Некорректный домен amoCRM",
        "badRequest",
        400,
      )
    }
  }

  if (input.secretValue) {
    nextConfig.secretHint = buildSecretHint(input.provider, input.secretValue)
  }

  return nextConfig
}

async function encryptSecretValue(
  secretValue: string,
): Promise<Record<string, unknown>> {
  const encrypted = await encryptUtils.encryptObject({
    secretValue: secretValue.trim(),
  })
  return encrypted as unknown as Record<string, unknown>
}

async function decryptSecretValue(
  encryptedBlob: Record<string, unknown> | null | undefined,
): Promise<string | null> {
  if (!encryptedBlob) {
    return null
  }
  const parsedEncrypted = encryptedDataSchema.parse(encryptedBlob)
  const decrypted = await encryptUtils.decryptObject(
    parsedEncrypted,
    storedSecretPayloadSchema,
  )
  return decrypted.secretValue
}

function toRuleDto(row: RuIntegrationRuleModel): RuIntegrationRuleDto {
  const parsedKind = ruIntegrationKindSchema.safeParse(row.kind)
  const parsedProvider = ruIntegrationProviderSchema.safeParse(row.provider)
  const config = parseRuleConfig(row.config)

  return {
    id: row.id,
    workspaceId: row.workspaceId,
    kind: parsedKind.success ? parsedKind.data : "payment_inbound",
    provider: parsedProvider.success ? parsedProvider.data : "yookassa",
    name: row.name,
    webhookToken: row.webhookToken,
    active: row.active,
    hasSecret: Boolean(row.encryptedSecret),
    secretHint: config.secretHint ?? null,
    assignTagId: row.assignTagId ?? null,
    triggerFlowId: row.triggerFlowId ?? null,
    config,
    eventsCount: row.eventsCount ?? 0,
    lastEventAt: row.lastEventAt ?? null,
    lastError: row.lastError ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export type InboundWebhookHttpResult = {
  status: number
  contentType: "text/plain; charset=utf-8" | "application/json"
  body: string
}

export class RuIntegrationService extends BaseService {
  private async assertWorkspaceReferences(
    workspaceId: string,
    refs: {
      assignTagId?: string | null
      triggerFlowId?: string | null
    },
  ): Promise<void> {
    if (refs.assignTagId) {
      const [tag] = await db
        .select({ id: tagModel.id })
        .from(tagModel)
        .where(
          and(
            eq(tagModel.id, refs.assignTagId),
            eq(tagModel.workspaceId, workspaceId),
            isNull(tagModel.deletedAt),
          ),
        )
        .limit(1)
      if (!tag) {
        throw new ChatbotXException(
          "Выбранный тег не принадлежит этому воркспейсу",
          "badRequest",
          400,
        )
      }
    }

    if (refs.triggerFlowId) {
      const [flow] = await db
        .select({ id: flowModel.id })
        .from(flowModel)
        .where(
          and(
            eq(flowModel.id, refs.triggerFlowId),
            eq(flowModel.workspaceId, workspaceId),
          ),
        )
        .limit(1)
      if (!flow) {
        throw new ChatbotXException(
          "Выбранный сценарий не принадлежит этому воркспейсу",
          "badRequest",
          400,
        )
      }
    }
  }

  async listRules(workspaceId: string): Promise<RuIntegrationRuleDto[]> {
    const rows = await db
      .select()
      .from(ruIntegrationRuleModel)
      .where(eq(ruIntegrationRuleModel.workspaceId, workspaceId))
      .orderBy(desc(ruIntegrationRuleModel.createdAt))

    return rows.map(toRuleDto)
  }

  async listRecentEvents(input: {
    workspaceId: string
    limit?: number
  }): Promise<RuIntegrationEventDto[]> {
    const cappedLimit = Math.min(Math.max(input.limit ?? 80, 1), 300)

    const rows = await db
      .select({
        event: ruIntegrationEventModel,
        ruleName: ruIntegrationRuleModel.name,
        provider: ruIntegrationRuleModel.provider,
        contactFullName: contactModel.fullName,
        contactFirstName: contactModel.firstName,
        contactPhone: contactModel.phoneNumber,
        contactEmail: contactModel.email,
      })
      .from(ruIntegrationEventModel)
      .leftJoin(
        ruIntegrationRuleModel,
        eq(ruIntegrationRuleModel.id, ruIntegrationEventModel.ruleId),
      )
      .leftJoin(
        contactModel,
        and(
          eq(contactModel.id, ruIntegrationEventModel.contactId),
          eq(contactModel.workspaceId, input.workspaceId),
        ),
      )
      .where(eq(ruIntegrationEventModel.workspaceId, input.workspaceId))
      .orderBy(desc(ruIntegrationEventModel.createdAt))
      .limit(cappedLimit)

    return rows.map((row) => {
      const parsedProvider = ruIntegrationProviderSchema.safeParse(row.provider)
      const parsedStatus = ruIntegrationEventStatusSchema.safeParse(
        row.event.status,
      )
      const contactDisplay =
        row.contactFullName?.trim() ||
        row.contactFirstName?.trim() ||
        row.contactPhone?.trim() ||
        row.contactEmail?.trim() ||
        null

      return {
        id: row.event.id,
        workspaceId: row.event.workspaceId,
        ruleId: row.event.ruleId,
        ruleName: row.ruleName ?? null,
        provider: parsedProvider.success ? parsedProvider.data : null,
        externalId: row.event.externalId,
        status: (parsedStatus.success
          ? parsedStatus.data
          : "processed") as RuIntegrationEventStatus,
        amount: row.event.amount ?? null,
        currency: row.event.currency ?? null,
        buyerIdentifier: row.event.buyerIdentifier ?? null,
        contactId: row.event.contactId ?? null,
        contactName: contactDisplay,
        summary: row.event.summary,
        createdAt: row.event.createdAt,
      }
    })
  }

  async createRule(input: {
    workspaceId: string
    data: CreateRuIntegrationRuleRequest
  }): Promise<RuIntegrationRuleDto> {
    assertProviderMatchesKind(input.data.kind, input.data.provider)

    await this.assertWorkspaceReferences(input.workspaceId, {
      assignTagId: input.data.assignTagId ?? null,
      triggerFlowId: input.data.triggerFlowId ?? null,
    })

    const rawConfig = parseRuleConfig(input.data.config)
    const validatedConfig = validateProviderConfigAndSecret({
      provider: input.data.provider,
      secretValue: input.data.secretValue,
      config: {
        ...rawConfig,
        ...(input.data.kind === "crm_outbound" &&
        rawConfig.syncPayments === undefined
          ? { syncPayments: true }
          : {}),
      },
    })

    const encryptedSecret = await encryptSecretValue(input.data.secretValue)

    const [created] = await db
      .insert(ruIntegrationRuleModel)
      .values({
        id: createId(),
        workspaceId: input.workspaceId,
        kind: input.data.kind,
        provider: input.data.provider,
        name: input.data.name.trim(),
        webhookToken: generateWebhookToken(),
        active: input.data.active ?? true,
        encryptedSecret,
        assignTagId:
          input.data.kind === "payment_inbound"
            ? (input.data.assignTagId ?? null)
            : null,
        triggerFlowId:
          input.data.kind === "payment_inbound"
            ? (input.data.triggerFlowId ?? null)
            : null,
        config: validatedConfig as Record<string, unknown>,
        eventsCount: 0,
      })
      .returning()

    if (!created) {
      throw new ChatbotXException("Не удалось сохранить подключение")
    }

    return toRuleDto(created)
  }

  async updateRule(input: {
    workspaceId: string
    data: UpdateRuIntegrationRuleRequest
  }): Promise<RuIntegrationRuleDto> {
    const [existing] = await db
      .select()
      .from(ruIntegrationRuleModel)
      .where(
        and(
          eq(ruIntegrationRuleModel.workspaceId, input.workspaceId),
          eq(ruIntegrationRuleModel.id, input.data.id),
        ),
      )
      .limit(1)

    if (!existing) {
      throw new ChatbotXException("Подключение не найдено", "notFound", 404)
    }

    const provider = ruIntegrationProviderSchema.parse(existing.provider)

    await this.assertWorkspaceReferences(input.workspaceId, {
      assignTagId:
        input.data.assignTagId === undefined
          ? existing.assignTagId
          : input.data.assignTagId,
      triggerFlowId:
        input.data.triggerFlowId === undefined
          ? existing.triggerFlowId
          : input.data.triggerFlowId,
    })

    const prevConfig = parseRuleConfig(existing.config)
    const mergedConfig: RuIntegrationRuleConfig = {
      ...prevConfig,
      ...(input.data.config ?? {}),
      secretHint: prevConfig.secretHint ?? null,
    }

    const nextSecretRaw = input.data.secretValue?.trim() || null
    const validatedConfig = validateProviderConfigAndSecret({
      provider,
      secretValue: nextSecretRaw,
      config: mergedConfig,
    })

    const encryptedSecret = nextSecretRaw
      ? await encryptSecretValue(nextSecretRaw)
      : existing.encryptedSecret

    const resolvedAssignTagId =
      input.data.assignTagId === undefined
        ? existing.assignTagId
        : input.data.assignTagId
    const resolvedTriggerFlowId =
      input.data.triggerFlowId === undefined
        ? existing.triggerFlowId
        : input.data.triggerFlowId

    const [updated] = await db
      .update(ruIntegrationRuleModel)
      .set({
        name: input.data.name?.trim() ?? existing.name,
        active: input.data.active ?? existing.active,
        encryptedSecret,
        assignTagId:
          existing.kind === "payment_inbound" ? resolvedAssignTagId : null,
        triggerFlowId:
          existing.kind === "payment_inbound" ? resolvedTriggerFlowId : null,
        config: validatedConfig as Record<string, unknown>,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(ruIntegrationRuleModel.workspaceId, input.workspaceId),
          eq(ruIntegrationRuleModel.id, existing.id),
        ),
      )
      .returning()

    if (!updated) {
      throw new ChatbotXException("Не удалось обновить подключение")
    }

    return toRuleDto(updated)
  }

  async deleteRule(input: { workspaceId: string; id: string }): Promise<void> {
    await db
      .delete(ruIntegrationRuleModel)
      .where(
        and(
          eq(ruIntegrationRuleModel.workspaceId, input.workspaceId),
          eq(ruIntegrationRuleModel.id, input.id),
        ),
      )
  }

  private async findMatchingContact(input: {
    workspaceId: string
    contactId: string | null
    telegramId: string | null
    phone: string | null
    email: string | null
  }): Promise<ContactModel | null> {
    const { workspaceId, contactId, telegramId, phone, email } = input

    // 1. Explicit contactId within workspace
    if (contactId && DIGITS_ONLY_RE.test(contactId)) {
      const [contact] = await db
        .select()
        .from(contactModel)
        .where(
          and(
            eq(contactModel.id, contactId),
            eq(contactModel.workspaceId, workspaceId),
          ),
        )
        .limit(1)
      if (contact) {
        return contact
      }
    }

    // 2. Telegram ID / channel sourceId in ContactInbox within workspace
    if (telegramId) {
      const [matchedViaInbox] = await db
        .select({ contact: contactModel })
        .from(contactInboxModel)
        .innerJoin(
          contactModel,
          eq(contactModel.id, contactInboxModel.contactId),
        )
        .where(
          and(
            eq(contactModel.workspaceId, workspaceId),
            eq(contactInboxModel.sourceId, telegramId),
          ),
        )
        .orderBy(sql`${contactInboxModel.lastMessageAt} DESC NULLS LAST`)
        .limit(1)
      if (matchedViaInbox?.contact) {
        return matchedViaInbox.contact
      }
    }

    // 3. Normalized phone number (last 10 digits for RU 10/11-digit numbers)
    if (phone) {
      const digits = phone.replace(NON_DIGITS_RE, "")
      const isRuTenOrEleven =
        digits.length === 10 ||
        (digits.length === 11 &&
          (digits.startsWith("7") || digits.startsWith("8")))

      if (isRuTenOrEleven) {
        const tail10 = digits.slice(-10)
        const [matchedByRuPhone] = await db
          .select()
          .from(contactModel)
          .where(
            and(
              eq(contactModel.workspaceId, workspaceId),
              sql`length(regexp_replace(coalesce(${contactModel.phoneNumber}, ''), '[^0-9]', '', 'g')) IN (10, 11)`,
              sql`right(regexp_replace(coalesce(${contactModel.phoneNumber}, ''), '[^0-9]', '', 'g'), 10) = ${tail10}`,
            ),
          )
          .orderBy(desc(contactModel.createdAt))
          .limit(1)
        if (matchedByRuPhone) {
          return matchedByRuPhone
        }
      } else if (digits.length >= 7) {
        const [matchedByPhone] = await db
          .select()
          .from(contactModel)
          .where(
            and(
              eq(contactModel.workspaceId, workspaceId),
              sql`regexp_replace(coalesce(${contactModel.phoneNumber}, ''), '[^0-9]', '', 'g') = ${digits}`,
            ),
          )
          .orderBy(desc(contactModel.createdAt))
          .limit(1)
        if (matchedByPhone) {
          return matchedByPhone
        }
      }
    }

    // 4. Case-insensitive email within workspace
    if (email) {
      const normalizedEmail = email.trim().toLowerCase()
      if (normalizedEmail) {
        const [matchedByEmail] = await db
          .select()
          .from(contactModel)
          .where(
            and(
              eq(contactModel.workspaceId, workspaceId),
              sql`lower(${contactModel.email}) = ${normalizedEmail}`,
            ),
          )
          .orderBy(desc(contactModel.createdAt))
          .limit(1)
        if (matchedByEmail) {
          return matchedByEmail
        }
      }
    }

    return null
  }

  private async deliverToSingleCrmRule(
    crmRule: RuIntegrationRuleModel,
    lead: CrmOutboundLeadPayload,
  ): Promise<{ externalId: string }> {
    const secret = await decryptSecretValue(crmRule.encryptedSecret)
    if (!secret) {
      throw new Error("Не задан секретный токен или URL для CRM")
    }
    const config = parseRuleConfig(crmRule.config)
    const provider = crmRule.provider as RuCrmProvider

    if (provider === "bitrix24") {
      return await sendBitrix24Lead({
        webhookUrl: secret,
        lead,
      })
    }

    return await sendAmoCrmLead({
      subdomain: config.subdomain ?? "",
      accessToken: secret,
      pipelineId: config.pipelineId ?? null,
      statusId: config.statusId ?? null,
      lead,
    })
  }

  async forwardPaymentToActiveCrmRules(input: {
    workspaceId: string
    paymentRuleName: string
    providerLabel: string
    externalOrderId: string
    amount: number | null
    amountText: string | null
    currency: string
    contact: ContactModel | null
    phone: string | null
    email: string | null
  }): Promise<void> {
    const crmRules = await db
      .select()
      .from(ruIntegrationRuleModel)
      .where(
        and(
          eq(ruIntegrationRuleModel.workspaceId, input.workspaceId),
          eq(ruIntegrationRuleModel.kind, "crm_outbound"),
          eq(ruIntegrationRuleModel.active, true),
        ),
      )

    if (crmRules.length === 0) {
      return
    }

    const buyerName =
      input.contact?.fullName?.trim() ||
      input.contact?.firstName?.trim() ||
      null
    const resolvedPhone = input.phone || input.contact?.phoneNumber || null
    const resolvedEmail = input.email || input.contact?.email || null
    const buyerIdentifier =
      resolvedPhone || resolvedEmail || buyerName || input.contact?.id || null

    for (const crmRule of crmRules) {
      const config = parseRuleConfig(crmRule.config)
      if (config.syncPayments === false) {
        continue
      }

      const crmEventExternalId = `pay_${input.externalOrderId}`
      const crmLabel =
        RU_PROVIDER_META[crmRule.provider as RuIntegrationProvider]?.label ??
        crmRule.provider

      try {
        const delivery = await this.deliverToSingleCrmRule(crmRule, {
          title: `Оплата #${input.externalOrderId} (${input.providerLabel})`,
          name: buyerName,
          phone: resolvedPhone,
          email: resolvedEmail,
          amount: input.amount,
          currency: input.currency,
          comments: `Оплата через ${input.providerLabel} (${input.paymentRuleName}), сумма: ${input.amountText ?? "0"} ${input.currency}, заказ #${input.externalOrderId}`,
        })

        await db
          .insert(ruIntegrationEventModel)
          .values({
            id: createId(),
            workspaceId: input.workspaceId,
            ruleId: crmRule.id,
            externalId: crmEventExternalId,
            status: "processed",
            amount: input.amountText,
            currency: input.currency,
            buyerIdentifier,
            contactId: input.contact?.id ?? null,
            summary: `Сделка передана в ${crmLabel} (ID #${delivery.externalId}, заказ #${input.externalOrderId})`,
          })
          .onConflictDoNothing()

        await db
          .update(ruIntegrationRuleModel)
          .set({
            eventsCount: sql`${ruIntegrationRuleModel.eventsCount} + 1`,
            lastEventAt: new Date(),
            lastError: null,
            updatedAt: new Date(),
          })
          .where(eq(ruIntegrationRuleModel.id, crmRule.id))
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : "Ошибка отправки оплаты в CRM"
        logger.warn(
          { err: error, workspaceId: input.workspaceId, crmRuleId: crmRule.id },
          "Failed to sync payment event to outbound CRM rule",
        )
        await db
          .update(ruIntegrationRuleModel)
          .set({
            lastError: message,
            updatedAt: new Date(),
          })
          .where(eq(ruIntegrationRuleModel.id, crmRule.id))
      }
    }
  }

  async handleInboundPaymentWebhook(input: {
    webhookToken: string
    method: "GET" | "POST"
    query: Record<string, string | undefined>
    headers: Record<string, string | undefined>
    payload: Record<string, unknown>
    rawBody: string
  }): Promise<InboundWebhookHttpResult> {
    const [rule] = await db
      .select()
      .from(ruIntegrationRuleModel)
      .where(
        and(
          eq(ruIntegrationRuleModel.webhookToken, input.webhookToken),
          eq(ruIntegrationRuleModel.kind, "payment_inbound"),
        ),
      )
      .limit(1)

    if (!rule?.active) {
      return {
        status: 404,
        contentType: "application/json",
        body: JSON.stringify({ ok: false, error: "Not found" }),
      }
    }

    const provider = rule.provider as RuPaymentProvider
    if (
      input.method === "GET" &&
      provider !== "robokassa" &&
      provider !== "getcourse"
    ) {
      return {
        status: 405,
        contentType: "application/json",
        body: JSON.stringify({ ok: false, error: "Method not allowed" }),
      }
    }

    const secretKey = await decryptSecretValue(rule.encryptedSecret)
    if (!secretKey) {
      return {
        status: 401,
        contentType: "application/json",
        body: JSON.stringify({ ok: false, error: "Invalid signature" }),
      }
    }

    const config = parseRuleConfig(rule.config)
    const verified = verifyAndParseInboundPayment({
      provider,
      secretKey,
      robokassaAlgorithm: config.robokassaAlgorithm,
      query: input.query,
      headers: input.headers,
      payload: input.payload,
      rawBody: input.rawBody,
    })

    if (!verified.validSignature) {
      await db
        .update(ruIntegrationRuleModel)
        .set({
          lastError:
            "Отклонено входящее уведомление: неверная подпись или секретный ключ",
          updatedAt: new Date(),
        })
        .where(eq(ruIntegrationRuleModel.id, rule.id))

      return {
        status: 401,
        contentType: "application/json",
        body: JSON.stringify({ ok: false, error: "Invalid signature" }),
      }
    }

    // Non-final notifications (e.g. T-Bank NEW or YooKassa waiting_for_capture)
    if (!verified.actionable) {
      return {
        status: 200,
        contentType: verified.ackContentType,
        body: verified.ackBody,
      }
    }

    // Fast-path idempotency check
    const [existingEvent] = await db
      .select({ id: ruIntegrationEventModel.id })
      .from(ruIntegrationEventModel)
      .where(
        and(
          eq(ruIntegrationEventModel.ruleId, rule.id),
          eq(ruIntegrationEventModel.externalId, verified.externalId),
        ),
      )
      .limit(1)

    if (existingEvent) {
      return {
        status: 200,
        contentType: verified.ackContentType,
        body: verified.ackBody,
      }
    }

    const contact = await this.findMatchingContact({
      workspaceId: rule.workspaceId,
      contactId: verified.contactId,
      telegramId: verified.telegramId,
      phone: verified.phone,
      email: verified.email,
    })

    const providerLabel = RU_PROVIDER_META[provider]?.label ?? provider
    const displayAmount = verified.amount ?? "0"
    const buyerIdentifier =
      verified.phone ||
      verified.email ||
      (verified.telegramId ? `tg:${verified.telegramId}` : null) ||
      (verified.contactId ? `id:${verified.contactId}` : null)

    const summary = contact
      ? `Оплата ${displayAmount} ${verified.currency} (${providerLabel}, заказ #${verified.externalId}) — контакт сопоставлен`
      : `Оплата ${displayAmount} ${verified.currency} (${providerLabel}, заказ #${verified.externalId}) — контакт не найден в базе`

    // Atomic idempotency claim so concurrent webhook retries never fire duplicate bot flows
    const [insertedEvent] = await db
      .insert(ruIntegrationEventModel)
      .values({
        id: createId(),
        workspaceId: rule.workspaceId,
        ruleId: rule.id,
        externalId: verified.externalId,
        status: contact ? "processed" : "unmatched",
        amount: verified.amount,
        currency: verified.currency,
        buyerIdentifier,
        contactId: contact?.id ?? null,
        summary,
      })
      .onConflictDoNothing({
        target: [
          ruIntegrationEventModel.ruleId,
          ruIntegrationEventModel.externalId,
        ],
      })
      .returning()

    if (!insertedEvent) {
      return {
        status: 200,
        contentType: verified.ackContentType,
        body: verified.ackBody,
      }
    }

    let flowDispatchError: string | null = null

    if (contact) {
      if (rule.assignTagId) {
        await db
          .insert(contactsToTagsModel)
          .values({
            contactId: contact.id,
            tagId: rule.assignTagId,
          })
          .onConflictDoNothing()
      }

      await db.insert(contactNoteModel).values({
        id: createId(),
        contactId: contact.id,
        createdById: null,
        text: `Оплата ${displayAmount} ${verified.currency} (${providerLabel}, заказ #${verified.externalId})`,
      })

      if (rule.triggerFlowId) {
        try {
          const contactInbox = await contactInboxService.findRecentByContactId({
            workspaceId: rule.workspaceId,
            contactId: contact.id,
          })
          if (contactInbox) {
            const conversation = await conversationService.findOrCreate({
              workspaceId: rule.workspaceId,
              contactId: contact.id,
              sourceId: null,
            })
            await createOutgoing({
              conversation,
              contactInbox,
              input: { flowId: rule.triggerFlowId },
            })
          }
        } catch (error) {
          logger.error(
            {
              err: error,
              workspaceId: rule.workspaceId,
              ruleId: rule.id,
              contactId: contact.id,
            },
            "Failed to dispatch post-payment bot flow",
          )
          flowDispatchError =
            "Оплата записана, но не удалось запустить сценарий бота"
        }
      }
    }

    await db
      .update(ruIntegrationRuleModel)
      .set({
        eventsCount: sql`${ruIntegrationRuleModel.eventsCount} + 1`,
        lastEventAt: new Date(),
        lastError: flowDispatchError,
        updatedAt: new Date(),
      })
      .where(eq(ruIntegrationRuleModel.id, rule.id))

    await this.forwardPaymentToActiveCrmRules({
      workspaceId: rule.workspaceId,
      paymentRuleName: rule.name,
      providerLabel,
      externalOrderId: verified.externalId,
      amount: verified.numericAmount,
      amountText: verified.amount,
      currency: verified.currency,
      contact,
      phone: verified.phone,
      email: verified.email,
    })

    return {
      status: 200,
      contentType: verified.ackContentType,
      body: verified.ackBody,
    }
  }

  async runTestEvent(input: {
    workspaceId: string
    ruleId: string
  }): Promise<{ ok: true; externalId: string; message: string }> {
    const [rule] = await db
      .select()
      .from(ruIntegrationRuleModel)
      .where(
        and(
          eq(ruIntegrationRuleModel.workspaceId, input.workspaceId),
          eq(ruIntegrationRuleModel.id, input.ruleId),
        ),
      )
      .limit(1)

    if (!rule) {
      throw new ChatbotXException("Подключение не найдено", "notFound", 404)
    }

    const secret = await decryptSecretValue(rule.encryptedSecret)
    if (!secret) {
      throw new ChatbotXException(
        "У подключения не сохранён секретный ключ или токен",
        "badRequest",
        400,
      )
    }

    const provider = ruIntegrationProviderSchema.parse(rule.provider)
    const providerLabel = RU_PROVIDER_META[provider].label
    const config = parseRuleConfig(rule.config)

    if (rule.kind === "payment_inbound") {
      const syntheticId = `test_${Date.now()}`
      const synthetic = buildSyntheticSignedTestWebhook({
        provider: provider as RuPaymentProvider,
        secretKey: secret,
        robokassaAlgorithm: config.robokassaAlgorithm,
        externalId: syntheticId,
      })

      const verified = verifyAndParseInboundPayment({
        provider: provider as RuPaymentProvider,
        secretKey: secret,
        robokassaAlgorithm: config.robokassaAlgorithm,
        query: synthetic.query,
        headers: synthetic.headers,
        payload: synthetic.payload,
        rawBody: synthetic.rawBody,
      })

      if (!(verified.validSignature && verified.actionable)) {
        const errText = "Не удалось проверить тестовую подпись"
        await db
          .update(ruIntegrationRuleModel)
          .set({ lastError: errText, updatedAt: new Date() })
          .where(eq(ruIntegrationRuleModel.id, rule.id))
        throw new ChatbotXException(errText, "badRequest", 400)
      }

      const eventExternalId = `test_${Date.now()}`
      await db.insert(ruIntegrationEventModel).values({
        id: createId(),
        workspaceId: input.workspaceId,
        ruleId: rule.id,
        externalId: eventExternalId,
        status: "processed",
        amount: verified.amount ?? "1990",
        currency: verified.currency,
        buyerIdentifier: "test@freefunnel.ru",
        contactId: null,
        summary: `Тест подписи (${providerLabel}) пройден успешно, ответ вебхука: ${verified.ackBody}`,
      })

      await db
        .update(ruIntegrationRuleModel)
        .set({
          eventsCount: sql`${ruIntegrationRuleModel.eventsCount} + 1`,
          lastEventAt: new Date(),
          lastError: null,
          updatedAt: new Date(),
        })
        .where(eq(ruIntegrationRuleModel.id, rule.id))

      return {
        ok: true,
        externalId: eventExternalId,
        message: `Подпись ${providerLabel} проверена успешно. Событие добавлено в журнал.`,
      }
    }

    // Outbound CRM real test lead
    try {
      const delivery = await this.deliverToSingleCrmRule(rule, {
        title: "Тестовая заявка FreeFunnel",
        name: "Тест FreeFunnel",
        phone: "+79990000000",
        email: "test@freefunnel.ru",
        amount: 1990,
        currency: "RUB",
        utmSource: "freefunnel_test",
        comments: `Проверка интеграции ${providerLabel} из панели FreeFunnel`,
      })

      const eventExternalId = `test_crm_${delivery.externalId}_${Date.now()}`
      await db.insert(ruIntegrationEventModel).values({
        id: createId(),
        workspaceId: input.workspaceId,
        ruleId: rule.id,
        externalId: eventExternalId,
        status: "processed",
        amount: "1990",
        currency: "RUB",
        buyerIdentifier: "test@freefunnel.ru",
        contactId: null,
        summary: `Тестовая заявка создана в ${providerLabel} (ID #${delivery.externalId})`,
      })

      await db
        .update(ruIntegrationRuleModel)
        .set({
          eventsCount: sql`${ruIntegrationRuleModel.eventsCount} + 1`,
          lastEventAt: new Date(),
          lastError: null,
          updatedAt: new Date(),
        })
        .where(eq(ruIntegrationRuleModel.id, rule.id))

      return {
        ok: true,
        externalId: delivery.externalId,
        message: `Тестовый лид создан в ${providerLabel} (ID #${delivery.externalId})`,
      }
    } catch (error) {
      const rawMessage =
        error instanceof Error ? error.message : "Не удалось подключиться к CRM"
      const friendlyMessage = rawMessage.includes("[ssrf-guard]")
        ? "Указанный адрес отклонён защитой безопасности (разрешены только публичные HTTPS-адреса CRM)"
        : rawMessage

      await db.insert(ruIntegrationEventModel).values({
        id: createId(),
        workspaceId: input.workspaceId,
        ruleId: rule.id,
        externalId: `test_err_${Date.now()}`,
        status: "failed",
        amount: null,
        currency: null,
        buyerIdentifier: "test@freefunnel.ru",
        contactId: null,
        summary: `Ошибка теста ${providerLabel}: ${friendlyMessage}`,
      })

      await db
        .update(ruIntegrationRuleModel)
        .set({
          lastError: friendlyMessage,
          updatedAt: new Date(),
        })
        .where(eq(ruIntegrationRuleModel.id, rule.id))

      throw new ChatbotXException(friendlyMessage, "badRequest", 400)
    }
  }
}

export const ruIntegrationService = new RuIntegrationService()
