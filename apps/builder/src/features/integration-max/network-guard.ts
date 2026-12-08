import { assertPublicUrl } from "@chatbotx.io/business"
import { ChatbotXException } from "@chatbotx.io/business/errors"
import { isBlockedMaxMetadataOrInternalHost } from "./schema/request"

export async function validateMaxNetworkInputs(input: {
  proxyUrl?: string
  apiBaseUrl?: string
}): Promise<void> {
  if (input.apiBaseUrl) {
    const parsedApi = new URL(input.apiBaseUrl)
    if (parsedApi.protocol.toLowerCase() !== "https:") {
      throw new ChatbotXException(
        "Для API-сервера разрешён только протокол https://",
        "validationError",
        400,
      )
    }
    if (isBlockedMaxMetadataOrInternalHost(parsedApi.hostname)) {
      throw new ChatbotXException(
        "Указанный адрес API-сервера заблокирован политикой безопасности",
        "validationError",
        400,
      )
    }
    if (process.env.FF_ALLOW_PRIVATE_API_BASE_URL !== "true") {
      try {
        await assertPublicUrl(input.apiBaseUrl, "MAX API base URL")
      } catch {
        throw new ChatbotXException(
          "Для API-сервера разрешены только публичные HTTPS-адреса",
          "validationError",
          400,
        )
      }
    }
  }

  if (input.proxyUrl) {
    const parsedProxy = new URL(input.proxyUrl)
    const proxyHost = parsedProxy.hostname.toLowerCase().replace(/^\[|\]$/g, "")
    if (isBlockedMaxMetadataOrInternalHost(proxyHost)) {
      throw new ChatbotXException(
        "Адрес прокси недопустим (внутренние сервисы и метаданные запрещены)",
        "validationError",
        400,
      )
    }
    const allowPrivateProxy =
      process.env.FF_ALLOW_PRIVATE_PROXY !== "false" ||
      proxyHost === "172.18.0.1"
    if (!allowPrivateProxy) {
      const httpProbeUrl = `http://${parsedProxy.host}`
      try {
        await assertPublicUrl(httpProbeUrl, "MAX proxy URL")
      } catch {
        throw new ChatbotXException(
          "Приватные адреса прокси отключены политикой сервера",
          "validationError",
          400,
        )
      }
    }
  }
}
