import * as React from "react"
import { AlertTriangle, GitCommitHorizontal, Loader2 } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { cn } from "@/lib/utils"

export const CHART_COLORS = ["#10b981", "#38bdf8", "#a78bfa", "#f59e0b", "#f472b6", "#34d399", "#fb923c", "#94a3b8"]

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-lg font-semibold tracking-tight text-zinc-50">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-[13px] text-zinc-500">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return <div className="flex items-center gap-2 py-10 text-sm text-zinc-500"><Loader2 className="h-4 w-4 animate-spin" />{label}</div>
}

export function ErrorBox({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const msg = error instanceof Error ? error.message : "Something went wrong"
  return (
    <Card className="border-red-900/50 bg-red-950/20">
      <CardContent className="flex items-center gap-3 py-4">
        <AlertTriangle className="h-4 w-4 shrink-0 text-red-400" />
        <p className="text-[13px] text-red-300">{msg}</p>
        {onRetry && <button onClick={onRetry} className="ml-auto text-xs font-medium text-red-200 underline underline-offset-4 cursor-pointer">Retry</button>}
      </CardContent>
    </Card>
  )
}

export function EmptyState({ title, description, children }: { title: string; description?: string; children?: React.ReactNode }) {
  return (
    <Card>
      <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
        <div className="mb-1 flex h-11 w-11 items-center justify-center rounded-full border border-zinc-800 bg-zinc-900">
          <GitCommitHorizontal className="h-5 w-5 text-emerald-400" />
        </div>
        <p className="text-sm font-medium text-zinc-200">{title}</p>
        {description && <p className="max-w-md text-[13px] leading-relaxed text-zinc-500">{description}</p>}
        {children && <div className="mt-3 flex flex-wrap justify-center gap-2">{children}</div>}
      </CardContent>
    </Card>
  )
}

export function StatCard({ label, value, sub, accent }: { label: string; value: React.ReactNode; sub?: React.ReactNode; accent?: boolean }) {
  return (
    <Card className={cn(accent && "border-emerald-900/60")}>
      <CardContent className="py-3.5">
        <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">{label}</p>
        <p className="mt-1 text-xl font-semibold tracking-tight text-zinc-50">{value}</p>
        {sub && <div className="mt-0.5 text-xs text-zinc-500">{sub}</div>}
      </CardContent>
    </Card>
  )
}

export function Delta({ value }: { value: number | null | undefined }) {
  if (value === null || value === undefined) return <span className="text-zinc-600">no prior period</span>
  const up = value >= 0
  return <span className={up ? "text-emerald-400" : "text-red-400"}>{up ? "+" : ""}{value}% vs previous period</span>
}

export function ChartTip({ active, payload, label }: { active?: boolean; payload?: { name: string; value: number; color?: string; fill?: string }[]; label?: string }) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs shadow-xl">
      {label !== undefined && label !== "" && <p className="mb-1 font-medium text-zinc-200">{label}</p>}
      {payload.map((p, i) => (
        <p key={i} className="flex items-center gap-2 text-zinc-400">
          <span className="h-2 w-2 rounded-full" style={{ background: p.color ?? p.fill ?? "#10b981" }} />
          {p.name}: <span className="font-medium text-zinc-100">{new Intl.NumberFormat().format(p.value)}</span>
        </p>
      ))}
    </div>
  )
}

export function BarList({ items, max }: { items: { label: string; value: number; color?: string; suffix?: string }[]; max?: number }) {
  const m = max ?? Math.max(1, ...items.map((i) => i.value))
  return (
    <div className="space-y-2">
      {items.map((it) => (
        <div key={it.label} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1">
          <span className="truncate text-[13px] text-zinc-300">{it.label}</span>
          <span className="text-xs tabular-nums text-zinc-400">{fmtInt(it.value)}{it.suffix ?? ""}</span>
          <div className="col-span-2 h-1.5 overflow-hidden rounded-full bg-zinc-800">
            <div className="h-full rounded-full transition-all" style={{ width: `${Math.max(2, (it.value / m) * 100)}%`, background: it.color ?? "#10b981" }} />
          </div>
        </div>
      ))}
    </div>
  )
}

export function fmtInt(n: number): string { return new Intl.NumberFormat().format(n) }
