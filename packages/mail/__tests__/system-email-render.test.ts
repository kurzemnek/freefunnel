import mjml2html from "mjml"
import { expect, test } from "vitest"
import {
  DEFAULT_ACCOUNT_CREDENTIALS_TEMPLATE,
  DEFAULT_FORGOT_PASSWORD_TEMPLATE,
  DEFAULT_MAGIC_LINK_TEMPLATE,
  DEFAULT_SIGNUP_TEMPLATE,
} from "../src/emails/default-templates"
import { buildResetPasswordMjml } from "../src/emails/reset-password"
import { buildSignInMagicLinkMjml } from "../src/emails/sign-in-magic-link"
import { buildAccountCredentialsMjml } from "../src/emails/sign-up-credentials"
import { buildSignUpVerificationMjml } from "../src/emails/sign-up-verification"

const TEMPLATE_VARIABLE_RE = /\{\{\w+\}\}/

const props = {
  brandName: "FreeFunnel",
  brandLogoUrl: "https://example.test/logo.svg",
  brandUrl: "https://example.test",
  subject: "Проверка письма",
  userName: "Алина <script>alert(1)</script>",
}
const actionUrl =
  "https://example.test/auth/callback?token=sample&return=dashboard"

test.each([
  buildResetPasswordMjml({ ...props, resetPasswordUrl: actionUrl }),
  buildSignInMagicLinkMjml({ ...props, magicUrl: actionUrl }),
  buildSignUpVerificationMjml({ ...props, verificationUrl: actionUrl }),
  buildAccountCredentialsMjml({
    ...props,
    loginEmail: "alina@example.test",
    initialPassword: "temporary<&>",
    signInUrl: actionUrl,
  }),
])("renders valid system email markup with an intact action URL and escaped user content", async (mjml) => {
  const { html, errors } = await mjml2html(mjml, { validationLevel: "strict" })
  expect(errors).toEqual([])
  expect(html).toContain(
    'href="https://example.test/auth/callback?token=sample&amp;return=dashboard"',
  )
  expect(html).toContain("Алина &lt;script&gt;")
  expect(html).not.toContain("<script>")
  expect(html).not.toMatch(TEMPLATE_VARIABLE_RE)
})

test.each([
  DEFAULT_SIGNUP_TEMPLATE,
  DEFAULT_FORGOT_PASSWORD_TEMPLATE,
  DEFAULT_MAGIC_LINK_TEMPLATE,
  DEFAULT_ACCOUNT_CREDENTIALS_TEMPLATE,
])("keeps the editable default template valid before variable substitution", async (mjml) => {
  const { errors } = await mjml2html(mjml, { validationLevel: "strict" })
  expect(errors).toEqual([])
})
