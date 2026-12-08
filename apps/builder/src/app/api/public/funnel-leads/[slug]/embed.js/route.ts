import { type NextRequest, NextResponse } from "next/server"
import { env } from "@/env"

const VALID_SLUG_RE = /^[a-z0-9-]+$/
const TRAILING_SLASH_RE = /\/$/
const MAX_SLUG_LENGTH = 80

/**
 * Serves a zero-dependency, hardened embeddable JS SDK + Shadow DOM Widget + Tilda Hook:
 * `<script src="https://bot.example.ru/api/public/funnel-leads/my-slug/embed.js" defer></script>`
 *
 * Integrations supported out of the box:
 * 1. Ready-made Shadow DOM Double-Bezel Widget:
 *    `<div data-ff-widget="my-slug" data-theme="light|dark" data-title="..." data-tg-label="..." data-max-label="..."></div>`
 * 2. Native Tilda Form Hook (Zero Block / BF forms via `tildaform:aftersuccess`):
 *    `<div data-ff-tilda="my-slug" data-channel="telegram|max"></div>` or `window.FreeFunnelLead.bindTilda()`
 * 3. Custom HTML Form / JS SDK:
 *    `<form data-ff-lead-form="my-slug">...</form>` or `window.FreeFunnelLead.submit(fields)`
 */
export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  const { slug } = await context.params

  if (
    !slug ||
    slug.length < 2 ||
    slug.length > MAX_SLUG_LENGTH ||
    !VALID_SLUG_RE.test(slug)
  ) {
    return new NextResponse("/* Invalid funnel lead form slug */", {
      status: 400,
      headers: {
        "Content-Type": "application/javascript; charset=utf-8",
        "Cache-Control": "no-store",
      },
    })
  }

  const publicOrigin = env.NEXT_PUBLIC_BUILDER_URL.replace(
    TRAILING_SLASH_RE,
    "",
  )
  const submitEndpoint = `${publicOrigin}/api/public/funnel-leads/${encodeURIComponent(slug)}`

  const js = `(function(){
  "use strict";
  var ENDPOINT = ${JSON.stringify(submitEndpoint)};
  var SLUG = ${JSON.stringify(slug)};

  function cssEscapeAttr(val) {
    if (typeof window !== "undefined" && window.CSS && typeof window.CSS.escape === "function") {
      return window.CSS.escape(val);
    }
    return String(val).replace(/[^a-zA-Z0-9_-]/g, "\\\\$&");
  }

  function safeDecode(val) {
    try {
      return decodeURIComponent(val);
    } catch (_e) {
      return val;
    }
  }

  function readCookie(name) {
    try {
      var escaped = name.replace(/[.$?*|{}()\\[\\]\\\\/+^]/g, "\\\\$&");
      var match = document.cookie.match(new RegExp("(?:^|; )" + escaped + "=([^;]*)"));
      return match ? safeDecode(match[1]) : undefined;
    } catch (_e) {
      return undefined;
    }
  }

  function generateIdempotencyKey() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    return "ff_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 12);
  }

  function isSafeHttpsUrl(url) {
    return typeof url === "string" && /^https:\\/\\//i.test(url.trim());
  }

  function collectTracking() {
    var params = new URLSearchParams(window.location.search || "");
    return {
      utmSource: params.get("utm_source") || undefined,
      utmMedium: params.get("utm_medium") || undefined,
      utmCampaign: params.get("utm_campaign") || undefined,
      utmContent: params.get("utm_content") || undefined,
      utmTerm: params.get("utm_term") || undefined,
      yclid: params.get("yclid") || readCookie("_ym_yclid") || undefined,
      metrikaClientId: readCookie("_ym_uid") || undefined,
      landingUrl: window.location.href,
      referrerUrl: document.referrer || undefined
    };
  }

  async function submitLead(fields) {
    var input = fields || {};
    var idempotencyKey = input.idempotencyKey || generateIdempotencyKey();
    var payload = Object.assign({}, collectTracking(), input, {
      idempotencyKey: idempotencyKey
    });
    try {
      var res = await fetch(ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Idempotency-Key": idempotencyKey
        },
        body: JSON.stringify(payload)
      });
      var json = await res.json();
      if (!res.ok && (!json || typeof json !== "object")) {
        return { ok: false, error: "Не удалось отправить заявку" };
      }
      return json;
    } catch (_err) {
      return { ok: false, error: "Ошибка соединения. Проверьте интернет и попробуйте снова." };
    }
  }

  function resolveBotRedirect(out, preferredChannel) {
    if (!out || !out.ok) return null;
    var candidate = (preferredChannel === "max" && out.maxUrl)
      ? out.maxUrl
      : (out.telegramUrl || out.maxUrl);
    return isSafeHttpsUrl(candidate) ? candidate.trim() : null;
  }

  function renderFormError(form, message) {
    var box = form.querySelector("[data-ff-error]");
    if (!box) {
      box = document.createElement("div");
      box.setAttribute("data-ff-error", "true");
      box.setAttribute("role", "alert");
      box.style.cssText = "margin-top:10px;padding:10px 14px;border-radius:12px;background:rgba(239,68,68,0.1);border:1px solid rgba(239,68,68,0.3);color:#dc2626;font-size:13px;line-height:1.4;";
      form.appendChild(box);
    }
    if (!message) {
      box.style.display = "none";
      box.textContent = "";
    } else {
      box.style.display = "block";
      box.textContent = message;
    }
  }

  function bindForms() {
    var escapedSlug = cssEscapeAttr(SLUG);
    var forms = document.querySelectorAll('form[data-ff-lead-form="' + escapedSlug + '"]');
    forms.forEach(function(form) {
      if (form.__ffBound) return;
      form.__ffBound = true;
      form.addEventListener("submit", function(ev) {
        ev.preventDefault();
        if (form.getAttribute("aria-busy") === "true") return;

        renderFormError(form, "");
        form.setAttribute("aria-busy", "true");
        var submitButtons = form.querySelectorAll('button[type="submit"], input[type="submit"]');
        submitButtons.forEach(function(btn) { btn.disabled = true; });

        var fd = new FormData(form);
        var data = {};
        fd.forEach(function(v, k) {
          if (typeof v === "string") data[k] = v;
        });

        submitLead(data)
          .then(function(out) {
            if (!out || !out.ok) {
              renderFormError(form, (out && out.error) ? out.error : "Не удалось отправить заявку");
              return;
            }
            var target = resolveBotRedirect(out, data.chosenChannel);
            if (target) {
              window.location.href = target;
            } else {
              renderFormError(form, "Заявка принята, но активный бот мессенджера не привязан.");
            }
          })
          .finally(function() {
            form.removeAttribute("aria-busy");
            submitButtons.forEach(function(btn) { btn.disabled = false; });
          });
      });
    });
  }

  function buildShadowStyles() {
    return [
      ":host { display: block; width: 100%; max-width: 460px; margin: 0 auto; font-family: 'Onest', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; box-sizing: border-box; }",
      "*, *::before, *::after { box-sizing: border-box; }",
      ".ff-shell { border-radius: 22px; overflow: hidden; }",
      ".ff-shell[data-theme='light'] { background: #FFFFFF; border: 1px solid rgba(17,19,21,0.08); box-shadow: 0 1px 2px rgba(0,0,0,0.03), 0 18px 40px -16px rgba(15,23,42,0.07); color: #111315; }",
      ".ff-shell[data-theme='dark'] { background: #131519; border: 1px solid rgba(255,255,255,0.09); box-shadow: 0 20px 44px -16px rgba(0,0,0,0.6); color: #F3F4F6; }",
      ".ff-core { padding: 28px; }",
      ".ff-badge { display: block; font-size: 12px; font-weight: 500; line-height: 1.4; }",
      ".ff-shell[data-theme='light'] .ff-badge { color: #3B43D6; }",
      ".ff-shell[data-theme='dark'] .ff-badge { color: #93A0FF; }",
      ".ff-title { margin: 10px 0 0; font-size: 22px; font-weight: 600; line-height: 1.16; letter-spacing: -0.025em; }",
      ".ff-sub { margin: 8px 0 0; font-size: 14px; line-height: 1.55; }",
      ".ff-shell[data-theme='light'] .ff-sub { color: #525860; }",
      ".ff-shell[data-theme='dark'] .ff-sub { color: #9CA3AF; }",
      ".ff-inputs { margin-top: 18px; display: flex; flex-direction: column; gap: 8px; }",
      ".ff-input { width: 100%; height: 46px; border-radius: 12px; padding: 0 14px; font-size: 14px; font-family: inherit; outline: none; transition: border-color 0.15s ease; }",
      ".ff-shell[data-theme='light'] .ff-input { background: #FFFFFF; color: #111315; border: 1px solid rgba(17,19,21,0.12); }",
      ".ff-shell[data-theme='dark'] .ff-input { background: #0D0F13; color: #F3F4F6; border: 1px solid rgba(255,255,255,0.12); }",
      ".ff-input:focus { border-color: #4F46E5 !important; }",
      ".ff-hp { position: absolute; left: -9999px; width: 1px; height: 1px; opacity: 0; pointer-events: none; }",
      ".ff-actions { margin-top: 16px; display: flex; flex-direction: column; gap: 8px; }",
      ".ff-btn { width: 100%; min-height: 48px; border: 0; border-radius: 13px; padding: 10px 18px; display: flex; align-items: center; justify-content: space-between; gap: 12px; color: #FFFFFF; font-family: inherit; font-size: 14px; font-weight: 500; cursor: pointer; transition: background-color 0.15s ease, transform 0.1s ease, opacity 0.2s ease; }",
      ".ff-btn:active { transform: scale(0.995); }",
      ".ff-btn:disabled { opacity: 0.6; cursor: not-allowed; }",
      ".ff-btn-tg { background: #229ED9; }",
      ".ff-btn-tg:hover { background: #1D91C8; }",
      ".ff-btn-max { background: #5B4BFF; }",
      ".ff-btn-max:hover { background: #4E3EEF; }",
      ".ff-btn-left { display: inline-flex; align-items: center; gap: 9px; }",
      ".ff-arrow { display: inline-flex; align-items: center; opacity: 0.8; flex-shrink: 0; transition: transform 0.15s ease; }",
      ".ff-btn:hover .ff-arrow { transform: translateX(2px); }",
      ".ff-err { display: none; margin-top: 12px; color: #DC2626; font-size: 13px; line-height: 1.45; }",
      ".ff-fallback { display: none; margin-top: 12px; font-size: 13px; }",
      ".ff-fallback a { color: inherit; font-weight: 500; text-decoration: underline; text-underline-offset: 3px; }"
    ].join("\\n");
  }

  function mountWidgets() {
    var escapedSlug = cssEscapeAttr(SLUG);
    var hosts = document.querySelectorAll('[data-ff-widget="' + escapedSlug + '"]');
    hosts.forEach(function(host) {
      if (host.__ffWidgetMounted) return;
      host.__ffWidgetMounted = true;

      var theme = host.getAttribute("data-theme") === "dark" ? "dark" : "light";
      var badge = host.getAttribute("data-badge") || "Мгновенный доступ";
      var title = host.getAttribute("data-title") || "Получите материалы в удобном мессенджере";
      var subtitle = host.getAttribute("data-subtitle") || "Оставьте контакты и выберите мессенджер — бот сразу отправит доступ.";
      var tgLabel = host.getAttribute("data-tg-label") || "Продолжить в Telegram";
      var maxLabel = host.getAttribute("data-max-label") || "Продолжить в MAX";
      var channels = (host.getAttribute("data-channels") || "both").toLowerCase();

      var root = host.attachShadow({ mode: "open" });
      var style = document.createElement("style");
      style.textContent = buildShadowStyles();

      var shell = document.createElement("div");
      shell.className = "ff-shell";
      shell.setAttribute("data-theme", theme);

      var core = document.createElement("div");
      core.className = "ff-core";

      var badgeEl = document.createElement("span");
      badgeEl.className = "ff-badge";
      badgeEl.textContent = badge;

      var titleEl = document.createElement("h3");
      titleEl.className = "ff-title";
      titleEl.textContent = title;

      var subEl = document.createElement("p");
      subEl.className = "ff-sub";
      subEl.textContent = subtitle;

      var inputsWrap = document.createElement("div");
      inputsWrap.className = "ff-inputs";

      var nameInput = document.createElement("input");
      nameInput.className = "ff-input";
      nameInput.type = "text";
      nameInput.placeholder = "Ваше имя";

      var phoneInput = document.createElement("input");
      phoneInput.className = "ff-input";
      phoneInput.type = "tel";
      phoneInput.placeholder = "+7 (999) 000-00-00";

      var hpInput = document.createElement("input");
      hpInput.className = "ff-hp";
      hpInput.type = "text";
      hpInput.tabIndex = -1;
      hpInput.autocomplete = "off";
      hpInput.setAttribute("aria-hidden", "true");

      inputsWrap.appendChild(nameInput);
      inputsWrap.appendChild(phoneInput);
      inputsWrap.appendChild(hpInput);

      var errEl = document.createElement("div");
      errEl.className = "ff-err";
      errEl.setAttribute("role", "alert");

      var fallbackEl = document.createElement("div");
      fallbackEl.className = "ff-fallback";
      var fallbackLink = document.createElement("a");
      fallbackLink.rel = "noopener noreferrer";
      fallbackLink.textContent = "Открыть мессенджер вручную →";
      fallbackEl.appendChild(fallbackLink);

      var actionsWrap = document.createElement("div");
      actionsWrap.className = "ff-actions";

      var arrowSvg = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>';
      var tgSvg = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M21.2 4.4L2.9 11.5C1.9 11.9 1.9 12.6 2.7 12.9L7.4 14.4L18.2 7.6C18.7 7.3 19.2 7.5 18.8 7.8L10 15.8L9.7 20.6C10.1 20.6 10.3 20.4 10.6 20.1L12.9 17.9L17.6 21.4C18.5 21.9 19.1 21.6 19.3 20.6L22.4 5.8C22.7 4.7 21.9 4.1 21.2 4.4Z" fill="currentColor"/></svg>';
      var maxSvg = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><rect x="1" y="1" width="22" height="22" rx="5" fill="rgba(255,255,255,0.18)"/><path d="M6.2 16.8V7.2H8.4L12 12.1L15.6 7.2H17.8V16.8H15.6V10.7L12.6 14.7H11.4L8.4 10.7V16.8H6.2Z" fill="currentColor"/></svg>';

      var buttons = [];

      function createChannelBtn(channel, labelText, iconMarkup, extraClass) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "ff-btn " + extraClass;
        var left = document.createElement("span");
        left.className = "ff-btn-left";
        left.innerHTML = iconMarkup;
        var lbl = document.createElement("span");
        lbl.textContent = labelText;
        left.appendChild(lbl);
        var cap = document.createElement("span");
        cap.className = "ff-arrow";
        cap.innerHTML = arrowSvg;
        btn.appendChild(left);
        btn.appendChild(cap);

        btn.addEventListener("click", function() {
          errEl.style.display = "none";
          if (phoneInput.value.trim().length < 6) {
            errEl.textContent = "Укажите корректный номер телефона";
            errEl.style.display = "block";
            return;
          }
          shell.setAttribute("aria-busy", "true");
          buttons.forEach(function(b) { b.disabled = true; });

          submitLead({
            name: nameInput.value.trim() || undefined,
            phone: phoneInput.value.trim() || undefined,
            _hp: hpInput.value || undefined,
            chosenChannel: channel
          })
            .then(function(out) {
              if (!out || !out.ok) {
                errEl.textContent = (out && out.error) ? out.error : "Не удалось отправить заявку";
                errEl.style.display = "block";
                return;
              }
              var target = resolveBotRedirect(out, channel);
              if (target) {
                fallbackLink.href = target;
                fallbackEl.style.display = "block";
                window.location.href = target;
              } else {
                errEl.textContent = "Заявка сохранена, но бот мессенджера не подключён.";
                errEl.style.display = "block";
              }
            })
            .finally(function() {
              shell.removeAttribute("aria-busy");
              buttons.forEach(function(b) { b.disabled = false; });
            });
        });

        buttons.push(btn);
        return btn;
      }

      if (channels !== "max") {
        actionsWrap.appendChild(createChannelBtn("telegram", tgLabel, tgSvg, "ff-btn-tg"));
      }
      if (channels !== "telegram") {
        actionsWrap.appendChild(createChannelBtn("max", maxLabel, maxSvg, "ff-btn-max"));
      }

      core.appendChild(badgeEl);
      core.appendChild(titleEl);
      core.appendChild(subEl);
      core.appendChild(inputsWrap);
      core.appendChild(errEl);
      core.appendChild(actionsWrap);
      core.appendChild(fallbackEl);
      shell.appendChild(core);
      root.appendChild(style);
      root.appendChild(shell);
    });
  }

  function extractTildaFields(formEl, defaultChannel) {
    var result = { chosenChannel: defaultChannel || "telegram" };
    if (!formEl || !formEl.querySelectorAll) return result;
    var inputs = formEl.querySelectorAll("input, select, textarea");
    inputs.forEach(function(el) {
      var rawName = (el.getAttribute("name") || el.getAttribute("data-tilda-rule") || "").toLowerCase();
      var val = typeof el.value === "string" ? el.value.trim() : "";
      if (!val) return;
      if ((el.type === "radio" || el.type === "checkbox") && !el.checked) return;
      if (rawName === "name" || rawName.indexOf("имя") !== -1) {
        result.name = val;
      } else if (rawName === "phone" || el.type === "tel" || rawName.indexOf("phone") !== -1) {
        if (!result.phone || val.length > result.phone.length) result.phone = val;
      } else if (rawName === "email" || el.type === "email") {
        result.email = val;
      } else if (rawName === "channel" || rawName === "chosenchannel" || rawName === "messenger") {
        if (val.toLowerCase().indexOf("max") !== -1) result.chosenChannel = "max";
        if (val.toLowerCase().indexOf("tg") !== -1 || val.toLowerCase().indexOf("telegram") !== -1) result.chosenChannel = "telegram";
      }
    });
    return result;
  }

  function bindTilda(opts) {
    var options = opts || {};
    var defaultChannel = options.channel || "telegram";
    if (document.__ffTildaBound && document.__ffTildaBound[SLUG]) return;
    document.__ffTildaBound = document.__ffTildaBound || {};
    document.__ffTildaBound[SLUG] = true;

    document.addEventListener("tildaform:aftersuccess", function(ev) {
      var formEl = (ev && ev.target && ev.target.closest) ? (ev.target.closest("form") || ev.target) : document;
      var fields = extractTildaFields(formEl, defaultChannel);
      submitLead(fields).then(function(out) {
        var target = resolveBotRedirect(out, fields.chosenChannel);
        if (target) {
          window.location.href = target;
        }
      });
    });
  }

  function autoBindTildaMarkers() {
    var escapedSlug = cssEscapeAttr(SLUG);
    var markers = document.querySelectorAll('[data-ff-tilda="' + escapedSlug + '"]');
    if (markers.length > 0) {
      var ch = markers[0].getAttribute("data-channel") || "telegram";
      bindTilda({ channel: ch });
    }
  }

  function initAll() {
    bindForms();
    mountWidgets();
    autoBindTildaMarkers();
  }

  window.FreeFunnelLead = window.FreeFunnelLead || {};
  window.FreeFunnelLead[SLUG] = {
    submit: submitLead,
    mountWidgets: mountWidgets,
    bindTilda: bindTilda
  };
  window.FreeFunnelLead.submit = submitLead;
  window.FreeFunnelLead.mountWidgets = mountWidgets;
  window.FreeFunnelLead.bindTilda = bindTilda;

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initAll);
  } else {
    initAll();
  }
})();`

  return new NextResponse(js, {
    status: 200,
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "public, max-age=300",
      "Access-Control-Allow-Origin": "*",
    },
  })
}
