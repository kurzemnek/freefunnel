import { buildBrandingUrl } from "@chatbotx.io/business/branding"
import type {
  ChannelType,
  WebchatPersistentMenu,
} from "@chatbotx.io/database/partials"
import { isCommunity } from "@/env"

export { BRANDING_TITLE } from "@chatbotx.io/business/branding"

export function getBrandingUrl(channel: ChannelType, appUrl: string) {
  return buildBrandingUrl(appUrl, channel, isCommunity())
}

/**
 * Returns the caller's persistent menu entries unchanged — FreeFunnel MIT
 * edition never forcibly injects branding links into webchat menus.
 */
export function applyWebchatBranding(
  persistentMenus: WebchatPersistentMenu[],
  appUrl: string,
): WebchatPersistentMenu[]
export function applyWebchatBranding(
  persistentMenus: WebchatPersistentMenu[] | undefined,
  appUrl: string,
): WebchatPersistentMenu[] | undefined
export function applyWebchatBranding(
  persistentMenus: WebchatPersistentMenu[] | undefined,
  _appUrl: string,
): WebchatPersistentMenu[] | undefined {
  return persistentMenus
}
