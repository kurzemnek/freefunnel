import { ThemeSwitcher } from "@/components/theme-switcher"

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <div className="relative flex min-h-svh flex-col items-center justify-center gap-6 bg-background p-6 md:p-10">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(60%_50%_at_50%_0%,rgba(59,130,246,0.06),transparent_70%)] dark:bg-[radial-gradient(60%_50%_at_50%_0%,rgba(96,165,250,0.08),transparent_70%)]"
      />
      <div className="relative z-10 flex w-full max-w-[400px] flex-col gap-6">
        {children}
      </div>

      <div className="fixed inset-e-4 bottom-4 z-10">
        <ThemeSwitcher />
      </div>
    </div>
  )
}
