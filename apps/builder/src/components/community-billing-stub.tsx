"use client"

import type { ReactNode } from "react"

export type UpgradePlanButtonProps = {
  children?: ReactNode
  className?: string
  size?: "default" | "sm" | "lg" | "icon"
  variant?:
    | "default"
    | "destructive"
    | "outline"
    | "secondary"
    | "ghost"
    | "link"
}

export function UpgradePlanButton(_props: UpgradePlanButtonProps) {
  return null
}

export type UpgradePlanDialogProps = {
  open?: boolean
  onOpenChange?: (open: boolean) => void
}

export function UpgradePlanDialog(_props: UpgradePlanDialogProps) {
  return null
}
