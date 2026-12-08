import { buildSystemEmail } from "./base-template"
import {
  buildAccountCredentialsMjml,
  DEFAULT_ACCOUNT_CREDENTIALS_SUBJECT,
} from "./sign-up-credentials"

function buildDefaultMjml(subject: string, bodyMjml: string): string {
  return buildSystemEmail(
    {
      brandName: "{{brandName}}",
      brandLogoUrl: "{{brandLogoUrl}}",
      brandUrl: "{{brandUrl}}",
      subject,
    },
    bodyMjml,
  )
}

export const DEFAULT_SIGNUP_SUBJECT = "Подтвердите адрес электронной почты"

export const SIGNUP_BODY_MJML = `<mj-section padding="0 0 16px 0">
      <mj-column>
        <mj-text padding="0 0 8px 0">Здравствуйте, {{userName}}!</mj-text>
        <mj-text padding="0">
          Спасибо за регистрацию! Подтвердите адрес электронной почты, нажав кнопку ниже.
        </mj-text>
      </mj-column>
    </mj-section>
    <mj-section padding="0 0 16px 0">
      <mj-column>
        <mj-button href="{{verificationUrl}}" align="left">Подтвердить почту</mj-button>
        <mj-text padding="8px 0 0 0" font-size="13px" color="#888888">
          Или перейдите по ссылке: <a href="{{verificationUrl}}" style="color:#3b82f6">{{verificationUrl}}</a>
        </mj-text>
      </mj-column>
    </mj-section>
    <mj-section padding="0 0 16px 0">
      <mj-column>
        <mj-text padding="0" font-size="14px" color="#888888">
          Ссылка действительна 1 час. Если вы не регистрировались, просто проигнорируйте это письмо.
        </mj-text>
      </mj-column>
    </mj-section>`

export const DEFAULT_SIGNUP_TEMPLATE = buildDefaultMjml(
  DEFAULT_SIGNUP_SUBJECT,
  SIGNUP_BODY_MJML,
)

export const DEFAULT_FORGOT_PASSWORD_SUBJECT = "Восстановление пароля"

export const FORGOT_PASSWORD_BODY_MJML = `<mj-section padding="0 0 16px 0">
      <mj-column>
        <mj-text padding="0 0 8px 0">Здравствуйте, {{userName}}!</mj-text>
        <mj-text padding="0">
          Мы получили запрос на восстановление доступа к вашему аккаунту.
          Нажмите кнопку ниже, чтобы задать новый пароль.
        </mj-text>
      </mj-column>
    </mj-section>
    <mj-section padding="0 0 16px 0">
      <mj-column>
        <mj-button href="{{resetPasswordUrl}}" align="left">Задать новый пароль</mj-button>
        <mj-text padding="8px 0 0 0" font-size="13px" color="#888888">
          Или перейдите по ссылке: <a href="{{resetPasswordUrl}}" style="color:#3b82f6">{{resetPasswordUrl}}</a>
        </mj-text>
      </mj-column>
    </mj-section>
    <mj-section padding="0 0 16px 0">
      <mj-column>
        <mj-text padding="0" font-size="14px" color="#888888">
          Ссылка действительна 1 час. Если вы не запрашивали восстановление доступа,
          просто проигнорируйте это письмо — ваш пароль не изменится.
        </mj-text>
      </mj-column>
    </mj-section>`

export const DEFAULT_FORGOT_PASSWORD_TEMPLATE = buildDefaultMjml(
  DEFAULT_FORGOT_PASSWORD_SUBJECT,
  FORGOT_PASSWORD_BODY_MJML,
)

export const DEFAULT_MAGIC_LINK_SUBJECT = "Вход в {{brandName}}"

export const MAGIC_LINK_BODY_MJML = `<mj-section padding="0 0 16px 0">
      <mj-column>
        <mj-text padding="0 0 8px 0">Здравствуйте, {{userName}}!</mj-text>
        <mj-text padding="0">
          Нажмите кнопку ниже, чтобы войти в свой аккаунт {{brandName}}.
          Ссылка действительна 5 минут и может быть использована только один раз.
        </mj-text>
      </mj-column>
    </mj-section>
    <mj-section padding="0 0 16px 0">
      <mj-column>
        <mj-button href="{{magicUrl}}" align="left">Войти в {{brandName}}</mj-button>
        <mj-text padding="8px 0 0 0" font-size="13px" color="#888888">
          Или перейдите по ссылке: <a href="{{magicUrl}}" style="color:#3b82f6">{{magicUrl}}</a>
        </mj-text>
      </mj-column>
    </mj-section>
    <mj-section padding="0 0 16px 0">
      <mj-column>
        <mj-text padding="0" font-size="14px" color="#888888">
          Если вы не запрашивали вход, просто проигнорируйте это письмо.
        </mj-text>
      </mj-column>
    </mj-section>`

export const DEFAULT_MAGIC_LINK_TEMPLATE = buildDefaultMjml(
  DEFAULT_MAGIC_LINK_SUBJECT,
  MAGIC_LINK_BODY_MJML,
)

export const DEFAULT_ACCOUNT_CREDENTIALS_TEMPLATE = buildAccountCredentialsMjml(
  {
    brandName: "{{brandName}}",
    brandLogoUrl: "{{brandLogoUrl}}",
    brandUrl: "{{brandUrl}}",
    subject: DEFAULT_ACCOUNT_CREDENTIALS_SUBJECT,
    userName: "{{userName}}",
    loginEmail: "{{loginEmail}}",
    initialPassword: "{{initialPassword}}",
    signInUrl: "{{signInUrl}}",
  },
)
