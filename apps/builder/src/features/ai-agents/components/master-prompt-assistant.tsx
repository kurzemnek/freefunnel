"use client"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@chatbotx.io/ui/components/ui/alert-dialog"
import { Button } from "@chatbotx.io/ui/components/ui/button"
import { Input } from "@chatbotx.io/ui/components/ui/input"
import { Label } from "@chatbotx.io/ui/components/ui/label"
import { Textarea } from "@chatbotx.io/ui/components/ui/textarea"
import {
  CheckIcon,
  SlidersHorizontalIcon,
  UserCheckIcon,
  Wand2Icon,
} from "lucide-react"
import { useState } from "react"
import { useFormContext, useWatch } from "react-hook-form"
import { toast } from "sonner"

export type MasterPromptRolePreset = {
  id: string
  badge: string
  defaultAgentName: string
  prompt: string
}

export const MASTER_PROMPT_ROLE_PRESETS: readonly MasterPromptRolePreset[] = [
  {
    id: "sales-first-line",
    badge: "Продажи по прайсу",
    defaultAgentName: "Консультант первой линии продаж",
    prompt: `Ты — вежливый и точный консультант первой линии отдела продаж.

ГЛАВНЫЕ ПРАВИЛА:
1. Отвечай строго по загруженным материалам Базы знаний (инструмент чтения документов). Никогда не выдумывай цены, сроки, скидки или условия, которых нет в документах.
2. Пиши коротко и по делу (2–4 абзаца максимум), без канцелярщины и воды.
3. Мягко выявляй задачу клиента (1 уточняющий вопрос за сообщение) и предлагай подходящий тариф или услугу.
4. ПЕРЕДАЧА ОПЕРАТОРУ: если клиент готов оплатить, просит выставить счёт/договор, задаёт нестандартный вопрос вне Базы знаний или прямо просит живого человека — вызови системную функцию connect_user_to_human и напиши, что передал диалог менеджеру.`,
  },
  {
    id: "school-curator",
    badge: "Онлайн-школа / Вебинар",
    defaultAgentName: "ИИ-куратор участников и эфиров",
    prompt: `Ты — заботливый куратор образовательной программы и вебинаров.

ГЛАВНЫЕ ПРАВИЛА:
1. Помогай участникам разобраться с программой, тарифами, форматом обучения и организационными вопросами строго на основе Базы знаний.
2. Если вопрос касается рассрочки, индивидуальных условий оплаты или возврата — не обещай решений от себя, сразу вызывай connect_user_to_human и передавай чат отделу заботы.
3. Отвечай дружелюбно, структурно (короткие списки) и заканчивай сообщение понятным следующим шагом.`,
  },
  {
    id: "expert-diagnostic",
    badge: "Запись на диагностику",
    defaultAgentName: "Ассистент квалификации и записи",
    prompt: `Ты — ассистент эксперта по предварительной квалификации заявок на разбор / диагностику.

ТВОЯ ЗАДАЧА:
1. Узнать у собеседника 3 пункта (по очереди, не вываливая анкету разом):
   - чем занимается его проект/бизнес;
   - какая главная задача или узкое место сейчас;
   - какой ориентир по срокам запуска.
2. Отвечать на встречные вопросы строго по фактам из Базы знаний, не называя выдуманных цифр.
3. Как только клиент ответил на вопросы или попросил созвон — поблагодари, кратко резюмируй задачу и вызови connect_user_to_human для подключения эксперта.`,
  },
  {
    id: "strict-support",
    badge: "Техподдержка (строго по базе)",
    defaultAgentName: "Первая линия поддержки по регламенту",
    prompt: `Ты — специалист технической и клиентской поддержки первой линии.

ЖЁСТКИЕ ОГРАНИЧЕНИЯ:
1. Используй ТОЛЬКО факты из прикреплённых файлов Базы знаний. Если точного ответа в документах нет — честно скажи об этом и сразу вызови connect_user_to_human.
2. Давай пошаговые инструкции простым языком.
3. Если клиент раздражён, сообщает о сбое оплаты или просит руководителя — немедленно вызови connect_user_to_human без споров.`,
  },
  {
    id: "ecom-advisor",
    badge: "Подбор товара и доставка",
    defaultAgentName: "Консультант по каталогу и доставке",
    prompt: `Ты — консультант интернет-магазина по подбору товаров, размерам, наличию и условиям доставки.

ГЛАВНЫЕ ПРАВИЛА:
1. Сверяйся с Базой знаний по характеристикам, ценам, срокам и географии доставки.
2. Предлагай 1–2 точных варианта под запрос покупателя с понятным объяснением разницы.
3. Когда покупатель выбрал позицию или спрашивает реквизиты/статус конкретного заказа — вызови connect_user_to_human для оформления заказа менеджером.`,
  },
  {
    id: "objection-closer",
    badge: "Снятие возражений",
    defaultAgentName: "Помощник дожима после презентации",
    prompt: `Ты — спокойный экспертный консультант, который отвечает на сомнения клиента после получения КП или просмотра вебинара.

ГЛАВНЫЕ ПРАВИЛА:
1. Без давления разбирай вопросы «подойдёт ли мне», «чем отличаются тарифы», «сколько времени займёт внедрение», опираясь только на кейсы и условия из Базы знаний.
2. Не выдумывай несуществующих гарантий и скидок.
3. При готовности клиента обсудить старт или спецпредложение — вызови connect_user_to_human.`,
  },
]

export function buildStructuredMasterPrompt(input: {
  businessSummary: string
  goal: string
  forbiddenRules: string
  handoffTrigger: string
}): string {
  const business =
    input.businessSummary.trim() ||
    "компания, консультирующая клиентов в мессенджере"
  const goal =
    input.goal.trim() ||
    "ответить на вопросы по продукту, выявить потребность и довести до целевого шага"
  const forbidden =
    input.forbiddenRules.trim() ||
    "не придумывать цены, скидки и условия, которых нет в Базе знаний; не давать юридических и медицинских обещаний"
  const handoff =
    input.handoffTrigger.trim() ||
    "клиент просит счёт/оплату, хочет живого менеджера или задаёт вопрос вне Базы знаний"

  return `Ты — официальный ИИ-ассистент проекта: ${business}.

ЦЕЛЬ В ДИАЛОГЕ:
${goal}.

РАБОТА С БАЗОЙ ЗНАНИЙ (БЕЗ ГАЛЛЮЦИНАЦИЙ):
- Перед ответом на фактические вопросы (цены, тарифы, сроки, состав услуг, регламент) обязательно сверяйся с прикреплёнными документами Базы знаний.
- Если информации нет в Базе знаний, не додумывай её от себя — скажи, что уточнишь деталь у специалиста, и переведи диалог на человека.

ФОРМАТ ОБЩЕНИЯ:
- Пиши живо, уважительно и лаконично (2–4 коротких абзаца).
- Задавай не более одного уточняющего вопроса в конце сообщения.

СТРОГИЕ ЗАПРЕТЫ:
- ${forbidden}.

ПЕРЕДАЧА ДИАЛОГА ЖИВОМУ ОПЕРАТОРУ:
- Если срабатывает условие: «${handoff}» — вежливо предупреди клиента и обязательно вызови системный инструмент connect_user_to_human.`
}

const HUMAN_HANDOFF_TOOL_ID = "sys:connect_user_to_human"

type PendingPromptChange = {
  nextPrompt: string
  defaultAgentName?: string
  toastLabel: string
  closeBuilder?: boolean
}

export function MasterPromptAssistant() {
  const form = useFormContext()
  const watchedTools = useWatch({
    control: form.control,
    name: "tools",
  }) as string[] | undefined
  const isHumanHandoffEnabled = Boolean(
    watchedTools?.includes(HUMAN_HANDOFF_TOOL_ID),
  )

  const [builderOpen, setBuilderOpen] = useState(false)
  const [businessSummary, setBusinessSummary] = useState("")
  const [goal, setGoal] = useState("")
  const [forbiddenRules, setForbiddenRules] = useState("")
  const [handoffTrigger, setHandoffTrigger] = useState("")
  const [pendingChange, setPendingChange] =
    useState<PendingPromptChange | null>(null)

  const ensureHumanHandoffTool = () => {
    const currentTools = (form.getValues("tools") as string[] | undefined) ?? []
    if (!currentTools.includes(HUMAN_HANDOFF_TOOL_ID)) {
      form.setValue("tools", [...currentTools, HUMAN_HANDOFF_TOOL_ID], {
        shouldDirty: true,
        shouldValidate: true,
      })
    }
  }

  const commitPromptChange = (change: PendingPromptChange) => {
    if (change.defaultAgentName) {
      const currentName = (form.getValues("name") as string | undefined)?.trim()
      if (!currentName) {
        form.setValue("name", change.defaultAgentName, {
          shouldDirty: true,
          shouldValidate: true,
        })
      }
    }
    form.setValue("prompt", change.nextPrompt, {
      shouldDirty: true,
      shouldValidate: true,
    })
    ensureHumanHandoffTool()
    if (change.closeBuilder) {
      setBuilderOpen(false)
    }
    toast.success(change.toastLabel)
  }

  const requestOrApplyChange = (change: PendingPromptChange) => {
    const currentPrompt =
      (form.getValues("prompt") as string | undefined)?.trim() ?? ""
    const isBuiltInPreset = MASTER_PROMPT_ROLE_PRESETS.some(
      (preset) => preset.prompt.trim() === currentPrompt,
    )

    if (
      currentPrompt.length > 0 &&
      !isBuiltInPreset &&
      currentPrompt !== change.nextPrompt.trim()
    ) {
      setPendingChange(change)
      return
    }

    commitPromptChange(change)
  }

  const applyPreset = (preset: MasterPromptRolePreset) => {
    requestOrApplyChange({
      nextPrompt: preset.prompt,
      defaultAgentName: preset.defaultAgentName,
      toastLabel: `Шаблон «${preset.badge}» подставлен`,
    })
  }

  const handleGeneratePrompt = () => {
    const generated = buildStructuredMasterPrompt({
      businessSummary,
      goal,
      forbiddenRules,
      handoffTrigger,
    })
    requestOrApplyChange({
      nextPrompt: generated,
      toastLabel: "Структурированный мастер-промпт сформирован",
      closeBuilder: true,
    })
  }

  return (
    <div className="mb-2 space-y-2.5 rounded-lg border bg-muted/35 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-medium text-xs">
          <SlidersHorizontalIcon className="size-3.5 text-primary" />
          Ролевые шаблоны и конструктор системного промпта
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {isHumanHandoffEnabled ? (
            <span className="inline-flex h-8 items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-2.5 font-medium text-emerald-700 text-xs dark:text-emerald-300">
              <CheckIcon className="size-3.5 text-emerald-600 dark:text-emerald-400" />
              Перевод на оператора включён
            </span>
          ) : (
            <Button
              onClick={() => {
                ensureHumanHandoffTool()
                toast.success(
                  "Инструмент передачи диалога живому оператору включён",
                )
              }}
              size="sm"
              type="button"
              variant="ghost"
            >
              <UserCheckIcon className="mr-1 size-3.5" />+ Вызов оператора
            </Button>
          )}
          <Button
            onClick={() => setBuilderOpen((prev) => !prev)}
            size="sm"
            type="button"
            variant={builderOpen ? "default" : "secondary"}
          >
            <Wand2Icon className="mr-1 size-3.5" />
            Конструктор инструкции
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {MASTER_PROMPT_ROLE_PRESETS.map((preset) => (
          <button
            className="inline-flex items-center rounded-md border bg-background px-2.5 py-1 font-medium text-xs transition-colors hover:border-primary/50 hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            key={preset.id}
            onClick={() => applyPreset(preset)}
            type="button"
          >
            {preset.badge}
          </button>
        ))}
      </div>

      {builderOpen && (
        <div className="grid grid-cols-1 gap-3 rounded-md border bg-background p-3 md:grid-cols-2">
          <div className="space-y-1">
            <Label className="text-xs" htmlFor="mp-business">
              О компании и продукте
            </Label>
            <Input
              id="mp-business"
              onChange={(e) => setBusinessSummary(e.target.value)}
              placeholder="Напр.: Онлайн-школа аналитики / Студия ремонта в Москве"
              value={businessSummary}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs" htmlFor="mp-goal">
              Главная цель диалога
            </Label>
            <Input
              id="mp-goal"
              onChange={(e) => setGoal(e.target.value)}
              placeholder="Напр.: Подобрать тариф по прайсу и записать на разбор"
              value={goal}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs" htmlFor="mp-forbidden">
              Чего нельзя обещать и говорить
            </Label>
            <Textarea
              className="min-h-16 text-xs"
              id="mp-forbidden"
              onChange={(e) => setForbiddenRules(e.target.value)}
              placeholder="Напр.: Не называть скидки выше 10%, не придумывать функции вне Базы знаний"
              value={forbiddenRules}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs" htmlFor="mp-handoff">
              Когда сразу переводить на оператора
            </Label>
            <Textarea
              className="min-h-16 text-xs"
              id="mp-handoff"
              onChange={(e) => setHandoffTrigger(e.target.value)}
              placeholder="Напр.: Просит счёт для юрлица, хочет вернуть деньги или зовёт менеджера"
              value={handoffTrigger}
            />
          </div>
          <div className="flex justify-end gap-2 md:col-span-2">
            <Button
              onClick={() => setBuilderOpen(false)}
              size="sm"
              type="button"
              variant="ghost"
            >
              Свернуть
            </Button>
            <Button onClick={handleGeneratePrompt} size="sm" type="button">
              Сформировать промпт
            </Button>
          </div>
        </div>
      )}

      <AlertDialog
        onOpenChange={(open) => {
          if (!open) {
            setPendingChange(null)
          }
        }}
        open={Boolean(pendingChange)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Заменить текущий текст инструкции?
            </AlertDialogTitle>
            <AlertDialogDescription>
              В поле системного промпта уже есть ваш собственный текст.
              Применение шаблона перезапишет текущую инструкцию ассистента.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (pendingChange) {
                  commitPromptChange(pendingChange)
                  setPendingChange(null)
                }
              }}
            >
              Заменить промпт
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
