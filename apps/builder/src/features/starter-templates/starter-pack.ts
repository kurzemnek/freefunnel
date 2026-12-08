import type { FlowSpec } from "@chatbotx.io/flow-config"
import { z } from "zod"

export const starterTemplateKeySchema = z.enum([
  "lead_magnet_subscription",
  "reels_keyword_tripwire",
  "webinar_funnel",
  "mini_course_3_lessons",
  "challenge_5_days",
  "b2b_diagnostics",
  "quiz_segmentation",
  "abandoned_checkout",
  "referral_points",
  "nps_review_guard",
])

export type StarterTemplateKey = z.infer<typeof starterTemplateKeySchema>

export type StarterTemplateCategory =
  | "lead_magnets"
  | "webinars_courses"
  | "sales_diagnostics"
  | "retention_nps"

export type StarterTemplateDescriptor = {
  key: StarterTemplateKey
  category: StarterTemplateCategory
  sourceInspiration: string
  title: string
  subtitle: string
  badges: string[]
  flowSpec: FlowSpec
  createsWebinarAndLeadForm?: boolean
}

export const RUSSIAN_STARTER_TEMPLATES: readonly StarterTemplateDescriptor[] = [
  {
    key: "lead_magnet_subscription",
    category: "lead_magnets",
    sourceInspiration: "Проверка подписки · TG / MAX",
    title: "Лид-магнит за подписку на канал (Telegram + MAX)",
    subtitle:
      "Проверяет членство в канале через нативный шаг «Проверить подписку», ставит тег и выдаёт материал. При отсутствии подписки вежливо возвращает к проверке.",
    badges: ["Telegram + MAX", "Проверка подписки", "Лид-магнит"],
    flowSpec: {
      formatVersion: 1,
      name: "Шаблон: Лид-магнит за подписку (TG + MAX)",
      steps: [
        {
          type: "send",
          id: "gate_prompt",
          text: "Привет! Чтобы забрать PDF-разбор, подпишитесь на наш основной канал и нажмите кнопку проверки ниже:",
          buttons: [
            {
              text: "Проверить подписку",
              // biome-ignore lint/suspicious/noThenProperty: FlowSpec DSL property
              then: [
                {
                  type: "checkSubscription",
                  telegramChannelId: "@your_channel",
                  maxChannelId: "-6800000000",
                  onSubscribed: [
                    {
                      type: "action",
                      action: "addTags",
                      tagNames: ["Подписчик канала", "Получил лид-магнит"],
                    },
                    {
                      type: "send",
                      text: "Подписка подтверждена! Вот ваш материал:\nhttps://example.ru/lead-magnet.pdf\n\nХотите короткий разбор вашей воронки на 15 минут?",
                      buttons: [
                        {
                          text: "Записаться",
                          // biome-ignore lint/suspicious/noThenProperty: FlowSpec DSL property
                          then: [
                            {
                              type: "action",
                              action: "addTags",
                              tagNames: ["Тёплый лид"],
                            },
                            {
                              type: "send",
                              text: "Отлично! Напишите одним сообщением нишу и ссылку на ваш проект — вернёмся со слотами времени.",
                            },
                          ],
                        },
                      ],
                    },
                  ],
                  onNotSubscribed: [
                    {
                      type: "send",
                      text: "Пока не вижу вас среди подписчиков канала. Подпишитесь и нажмите кнопку ниже:",
                      buttons: [
                        {
                          text: "Проверить снова",
                          // biome-ignore lint/suspicious/noThenProperty: FlowSpec DSL property
                          then: [{ type: "goto", targetId: "gate_prompt" }],
                        },
                      ],
                    },
                  ],
                  onError: [
                    {
                      type: "action",
                      action: "addTags",
                      tagNames: ["Ошибка проверки канала"],
                    },
                    {
                      type: "send",
                      text: "Секунду, сервис проверки обновляется. Попробуйте нажать кнопку через минуту!",
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
  },
  {
    key: "reels_keyword_tripwire",
    category: "lead_magnets",
    sourceInspiration: "Кодовое слово + трипваер",
    title: "Кодовое слово из Reels / Shorts → Гайд + трипваер",
    subtitle:
      "Выдаёт обещанный материал по кодовому слову, через 2 часа уточняет внедрение и переводит холодного зрителя в недорогой стартовый продукт.",
    badges: ["Reels / Shorts", "Трипваер", "Автодожим 2ч"],
    flowSpec: {
      formatVersion: 1,
      name: "Шаблон: Кодовое слово Reels → Гайд + трипваер",
      steps: [
        {
          type: "action",
          action: "addTags",
          tagNames: ["Вход с Reels", "Скачал гайд"],
        },
        {
          type: "send",
          text: "Держите обещанный гайд из ролика:\nhttps://example.ru/reels-guide.pdf\n\nСохраните себе, а через пару часов пришлю короткий пример, как внедрить его за 1 вечер.",
        },
        {
          type: "wait",
          duration: 2,
          unit: "hours",
        },
        {
          type: "send",
          text: "Удалось открыть материал? Мы собрали готовый практикум на 40 минут с шаблонами под ключ за 1 490 ₽ вместо 4 900 ₽ (цена действует для подписчиков бота).",
          buttons: [
            {
              text: "Забрать практикум",
              // biome-ignore lint/suspicious/noThenProperty: FlowSpec DSL property
              then: [
                {
                  type: "action",
                  action: "addTags",
                  tagNames: ["Интерес к трипваеру"],
                },
                {
                  type: "send",
                  text: "Отлично! Вот персональная ссылка на доступ со скидкой: https://example.ru/pay-tripwire",
                },
              ],
            },
            {
              text: "Задать вопрос",
              // biome-ignore lint/suspicious/noThenProperty: FlowSpec DSL property
              then: [
                {
                  type: "send",
                  text: "Напишите ваш вопрос ответным сообщением — подключу специалиста.",
                },
              ],
            },
          ],
        },
      ],
    },
  },
  {
    key: "webinar_funnel",
    category: "webinars_courses",
    sourceInspiration: "Эфир + мини-лендинг /p/",
    title: "Вебинарная воронка со сжатием окон + мини-лендинг",
    subtitle:
      "Разворачивает готовый эфир в Вебинарном календаре (прогрев 10:00–21:00, напоминания -60/-15/0/+5 мин), мини-лендинг /p/... с Метрикой и сценарий дожима после эфира.",
    badges: ["Вебинарный календарь", "Мини-лендинг /p/", "Яндекс Метрика"],
    createsWebinarAndLeadForm: true,
    flowSpec: {
      formatVersion: 1,
      name: "Шаблон: Дожим после вебинара на диагностику",
      steps: [
        {
          type: "send",
          text: "Спасибо, что были с нами на эфире! Какой следующий шаг вам сейчас ближе?",
          buttons: [
            {
              text: "Внедрить под ключ",
              // biome-ignore lint/suspicious/noThenProperty: FlowSpec DSL property
              then: [
                {
                  type: "action",
                  action: "addTags",
                  tagNames: ["Вебинар: заявка под ключ"],
                },
                {
                  type: "send",
                  text: "Принято! Оставьте удобный номер телефона — подключим ведущего специалиста сегодня.",
                },
              ],
            },
            {
              text: "Скачать слайды",
              // biome-ignore lint/suspicious/noThenProperty: FlowSpec DSL property
              then: [
                {
                  type: "action",
                  action: "addTags",
                  tagNames: ["Вебинар: скачал слайды"],
                },
                {
                  type: "send",
                  text: "Держите слайды и чек-лист эфира: https://example.ru/webinar-slides.pdf",
                },
              ],
            },
          ],
        },
      ],
    },
  },
  {
    key: "mini_course_3_lessons",
    category: "webinars_courses",
    sourceInspiration: "Автоворонка из 3 уроков",
    title: "Мини-курс из 3 уроков в боте с контролем просмотра",
    subtitle:
      "Выдаёт следующий урок сразу по кнопке «Урок изучен», сегментирует доходимость тегами и переводит выпускников на основной продукт.",
    badges: ["3 урока", "Контроль прогресса", "Онлайн-школа"],
    flowSpec: {
      formatVersion: 1,
      name: "Шаблон: Мини-курс из 3 уроков с дожимом",
      steps: [
        {
          type: "action",
          action: "addTags",
          tagNames: ["Мини-курс: Урок 1"],
        },
        {
          type: "send",
          text: "Урок 1 из 3: Главные ошибки, которые сжигают рекламный бюджет.\nСмотреть (7 минут): https://example.ru/lesson-1\n\nКогда посмотрите, жмите кнопку ниже — сразу открою 2-й урок:",
          buttons: [
            {
              text: "Открыть урок 2",
              // biome-ignore lint/suspicious/noThenProperty: FlowSpec DSL property
              then: [
                {
                  type: "action",
                  action: "addTags",
                  tagNames: ["Мини-курс: Урок 2"],
                },
                {
                  type: "send",
                  text: "Урок 2 из 3: Схема окупаемой связки в мессенджере.\nСмотреть (9 минут): https://example.ru/lesson-2",
                  buttons: [
                    {
                      text: "Открыть финал",
                      // biome-ignore lint/suspicious/noThenProperty: FlowSpec DSL property
                      then: [
                        {
                          type: "action",
                          action: "addTags",
                          tagNames: ["Мини-курс: Финал"],
                        },
                        {
                          type: "send",
                          text: "Урок 3 из 3: Пошаговый план внедрения на ваши цифры.\nСмотреть: https://example.ru/lesson-3\n\nДля участников практикума открыта запись на личный разбор:",
                          buttons: [
                            {
                              text: "Хочу на разбор",
                              // biome-ignore lint/suspicious/noThenProperty: FlowSpec DSL property
                              then: [
                                {
                                  type: "action",
                                  action: "addTags",
                                  tagNames: ["Мини-курс: Заявка"],
                                },
                                {
                                  type: "send",
                                  text: "Супер! Напишите ваш телефон и удобное время завтра — куратор свяжется с вами.",
                                },
                              ],
                            },
                          ],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
  },
  {
    key: "challenge_5_days",
    category: "webinars_courses",
    sourceInspiration: "Практикум с заданиями",
    title: "Практикум / Марафон с выдачей заданий и бонусов",
    subtitle:
      "Знакомит участника с правилами марафона, выдаёт стартовое задание и фиксирует сдачу отчёта для розыгрыша гранта или спеццены.",
    badges: ["Марафон", "Домашние задания", "Вовлечение"],
    flowSpec: {
      formatVersion: 1,
      name: "Шаблон: Марафон с проверкой задания",
      steps: [
        {
          type: "action",
          action: "addTags",
          tagNames: ["Участник практикума"],
        },
        {
          type: "send",
          text: "Добро пожаловать на практикум! За выполнение стартового задания вы открываете бонусный модуль.\n\nЗадание №1: выберите вашу текущую точку А:",
          buttons: [
            {
              text: "Запускаюсь с нуля",
              // biome-ignore lint/suspicious/noThenProperty: FlowSpec DSL property
              then: [
                {
                  type: "action",
                  action: "addTags",
                  tagNames: ["Сегмент: Старт с нуля"],
                },
                {
                  type: "send",
                  text: "Зачтено! Ваш бонусный шаблон для быстрого старта: https://example.ru/starter-kit.pdf",
                },
              ],
            },
            {
              text: "Уже есть продажи",
              // biome-ignore lint/suspicious/noThenProperty: FlowSpec DSL property
              then: [
                {
                  type: "action",
                  action: "addTags",
                  tagNames: ["Сегмент: Масштабирование"],
                },
                {
                  type: "send",
                  text: "Зачтено! Держите калькулятор масштабирования трафика: https://example.ru/scale-calc.pdf",
                },
              ],
            },
          ],
        },
      ],
    },
  },
  {
    key: "b2b_diagnostics",
    category: "sales_diagnostics",
    sourceInspiration: "B2B-квалификация → Inbox",
    title: "Квалификация и запись на диагностику (B2B / Эксперты)",
    subtitle:
      "Сегментирует входящий трафик за 2 клика без длинных анкет, ставит теги приоритета и передаёт карточку во «Входящие» менеджеру.",
    badges: ["Квалификация", "B2B и услуги", "Передача в Inbox"],
    flowSpec: {
      formatVersion: 1,
      name: "Шаблон: Запись на диагностику (B2B)",
      steps: [
        {
          type: "send",
          text: "Здравствуйте! Разберём вашу задачу на короткой 20-минутной сессии. Какой у вас сейчас основной фокус?",
          buttons: [
            {
              text: "Больше заявок",
              // biome-ignore lint/suspicious/noThenProperty: FlowSpec DSL property
              then: [
                {
                  type: "action",
                  action: "addTags",
                  tagNames: ["Запрос: лидогенерация"],
                },
                {
                  type: "send",
                  text: "Отлично. Напишите в ответ ссылку на сайт/канал и примерный бюджет в месяц — подготовим расчёт к созвону.",
                },
              ],
            },
            {
              text: "Автоворонка и CRM",
              // biome-ignore lint/suspicious/noThenProperty: FlowSpec DSL property
              then: [
                {
                  type: "action",
                  action: "addTags",
                  tagNames: ["Запрос: автоматизация"],
                },
                {
                  type: "send",
                  text: "Понял задачу! Напишите, какую CRM используете сейчас и удобный номер телефона для связи.",
                },
              ],
            },
          ],
        },
      ],
    },
  },
  {
    key: "quiz_segmentation",
    category: "sales_diagnostics",
    sourceInspiration: "Сегментация в 2 клика",
    title: "Квиз-подбор решения за 60 секунд с персональным расчётом",
    subtitle:
      "Проводит клиента по двум быстрым вопросам в кнопках, присваивает сегмент и фиксирует заявку на персональный расчёт стоимости.",
    badges: ["Квиз в мессенджере", "Высокая конверсия", "Сегментация"],
    flowSpec: {
      formatVersion: 1,
      name: "Шаблон: Квиз-подбор за 60 секунд",
      steps: [
        {
          type: "send",
          text: "Подберём оптимальную комплектацию за 2 вопроса и закрепим скидку 10%.\n\nВопрос 1 из 2: Для какой задачи подбираете решение?",
          buttons: [
            {
              text: "Для себя / команды",
              // biome-ignore lint/suspicious/noThenProperty: FlowSpec DSL property
              then: [
                {
                  type: "action",
                  action: "addTags",
                  tagNames: ["Квиз: Инхаус"],
                },
                {
                  type: "send",
                  text: "Вопрос 2 из 2: В какие сроки планируете запуск?",
                  buttons: [
                    {
                      text: "На этой неделе",
                      // biome-ignore lint/suspicious/noThenProperty: FlowSpec DSL property
                      then: [
                        {
                          type: "action",
                          action: "addTags",
                          tagNames: ["Срочный запуск"],
                        },
                        {
                          type: "send",
                          text: "Готово! За вами закреплена скидка 10%. Напишите ваш номер телефона — пришлём смету сюда в чат за 10 минут.",
                        },
                      ],
                    },
                    {
                      text: "В течение месяца",
                      // biome-ignore lint/suspicious/noThenProperty: FlowSpec DSL property
                      then: [
                        {
                          type: "send",
                          text: "Принято! Держите сравнение комплектаций: https://example.ru/packages.pdf — и напишите, если нужен точный расчёт.",
                        },
                      ],
                    },
                  ],
                },
              ],
            },
            {
              text: "Под проект клиента",
              // biome-ignore lint/suspicious/noThenProperty: FlowSpec DSL property
              then: [
                {
                  type: "action",
                  action: "addTags",
                  tagNames: ["Квиз: Агентство / Подрядчик"],
                },
                {
                  type: "send",
                  text: "Для агентств и интеграторов действуют партнёрские условия. Оставьте контакт для подключения партнёрского кабинета!",
                },
              ],
            },
          ],
        },
      ],
    },
  },
  {
    key: "abandoned_checkout",
    category: "sales_diagnostics",
    sourceInspiration: "Возврат неоплаченных заявок",
    title: "Дожим неоплаченной заявки и разбор частых сомнений",
    subtitle:
      "Мягко напоминает о незавершённой оплате через 30 минут, снимает вопросы по рассрочке/гарантии и зовёт живого менеджера.",
    badges: ["Возврат выручки", "Отработка возражений", "Дожим 30 мин"],
    flowSpec: {
      formatVersion: 1,
      name: "Шаблон: Дожим неоплаченной заявки",
      steps: [
        {
          type: "wait",
          duration: 30,
          unit: "minutes",
        },
        {
          type: "send",
          text: "Заметил, что вы открывали страницу оформления, но оплата пока не завершилась. Подскажите, возникла техническая заминка или остался вопрос по составу?",
          buttons: [
            {
              text: "Нужна рассрочка",
              // biome-ignore lint/suspicious/noThenProperty: FlowSpec DSL property
              then: [
                {
                  type: "action",
                  action: "addTags",
                  tagNames: ["Запрос рассрочки"],
                },
                {
                  type: "send",
                  text: "Да, доступна беспроцентная разбивка платежа. Сейчас подключу менеджера со ссылкой на оформление без переплат!",
                },
              ],
            },
            {
              text: "Оплата по счёту ИП",
              // biome-ignore lint/suspicious/noThenProperty: FlowSpec DSL property
              then: [
                {
                  type: "action",
                  action: "addTags",
                  tagNames: ["Счёт для юрлица"],
                },
                {
                  type: "send",
                  text: "Без проблем! Пришлите ИНН ответным сообщением — подготовим счёт и закрывающие документы.",
                },
              ],
            },
            {
              text: "Повторить ссылку",
              // biome-ignore lint/suspicious/noThenProperty: FlowSpec DSL property
              then: [
                {
                  type: "send",
                  text: "Держите прямую резервную ссылку на оплату: https://example.ru/checkout",
                },
              ],
            },
          ],
        },
      ],
    },
  },
  {
    key: "referral_points",
    category: "retention_nps",
    sourceInspiration: "Реферальная механика",
    title: "Бонус за рекомендацию и виральный шеринг",
    subtitle:
      "Выдаёт закрытый бонусный урок или промокод за пересылку полезного материала коллеге и помечает амбассадоров бренда.",
    badges: ["Геймификация", "Сарафанное радио", "Промокод"],
    flowSpec: {
      formatVersion: 1,
      name: "Шаблон: Бонус за рекомендацию",
      steps: [
        {
          type: "send",
          text: "Хотите открыть закрытый разбор с реальными цифрами? Перешлите ссылку на наш мини-лендинг коллеге и нажмите кнопку подтверждения ниже:",
          buttons: [
            {
              text: "Готово, поделился",
              // biome-ignore lint/suspicious/noThenProperty: FlowSpec DSL property
              then: [
                {
                  type: "action",
                  action: "addTags",
                  tagNames: ["Амбассадор", "Бонус открыт"],
                },
                {
                  type: "send",
                  text: "Спасибо за поддержку! Вот ваш закрытый разбор и промокод VIP15:\nhttps://example.ru/secret-case.pdf",
                },
              ],
            },
          ],
        },
      ],
    },
  },
  {
    key: "nps_review_guard",
    category: "retention_nps",
    sourceInspiration: "Фильтр отзывов и NPS",
    title: "Оценка качества (NPS) и перехват негатива до карт",
    subtitle:
      "Довольных клиентов (оценка 5) направляет оставить отзыв на Яндекс.Картах / в канале, а замечания уводит лично руководителю.",
    badges: ["Рост рейтинга 5.0", "Перехват негатива", "Удержание"],
    flowSpec: {
      formatVersion: 1,
      name: "Шаблон: Контроль качества NPS и отзывы",
      steps: [
        {
          type: "send",
          text: "Спасибо, что выбрали нас! Оцените, пожалуйста, как всё прошло, в 1 клик:",
          buttons: [
            {
              text: "Отлично (5 из 5)",
              // biome-ignore lint/suspicious/noThenProperty: FlowSpec DSL property
              then: [
                {
                  type: "action",
                  action: "addTags",
                  tagNames: ["NPS: Промоутер 5"],
                },
                {
                  type: "send",
                  text: "Огромное спасибо! Нам очень поможет пара тёплых строк от вас на Яндекс.Картах по ссылке:\nhttps://yandex.ru/maps/\n\nВ благодарность начислим бонус на следующий заказ!",
                },
              ],
            },
            {
              text: "Нормально (4 из 5)",
              // biome-ignore lint/suspicious/noThenProperty: FlowSpec DSL property
              then: [
                {
                  type: "action",
                  action: "addTags",
                  tagNames: ["NPS: Нейтрал 4"],
                },
                {
                  type: "send",
                  text: "Спасибо за честную оценку! Напишите в 1–2 фразах, чего не хватило до твёрдой пятёрки — мы сразу возьмём в работу.",
                },
              ],
            },
            {
              text: "Есть замечания",
              // biome-ignore lint/suspicious/noThenProperty: FlowSpec DSL property
              then: [
                {
                  type: "action",
                  action: "addTags",
                  tagNames: ["NPS: Срочный разбор"],
                },
                {
                  type: "send",
                  text: "Приносим извинения! Ваше сообщение попадёт напрямую руководителю отдела качества — опишите ситуацию, мы решим вопрос в приоритете.",
                },
              ],
            },
          ],
        },
      ],
    },
  },
]
