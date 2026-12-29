import * as React from "react"
import { NavLink, Outlet } from "react-router-dom"
import { useQuery } from "@tanstack/react-query"
import {
  LayoutDashboard, CalendarDays, BarChart3, Sparkles, FolderGit2, GitCommitHorizontal,
  FileText, Settings, GitBranch, RefreshCw, ChevronDown,
} from "lucide-react"
import { api } from "@/services/api"
import type { GitAccount, Repository } from "@/types/api"
import { useFilters, type Preset } from "@/context/FiltersContext"
import { Input, Label } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { cn } from "@/lib/utils"

const NAV = [
  { to: "/", label: "Overview", icon: LayoutDashboard },
  { to: "/calendar", label: "Activity Calendar", icon: CalendarDays },
  { to: "/analytics", label: "Commit Analytics", icon: BarChart3 },
  { to: "/features", label: "Feature Intelligence", icon: Sparkles },
  { to: "/repositories", label: "Repositories", icon: FolderGit2 },
  { to: "/commits", label: "Commit Explorer", icon: GitCommitHorizontal },
  { to: "/reports", label: "Reports", icon: FileText },
]

function Logo() {
  return (
    <div className="flex items-center gap-2.5 px-4 pt-5 pb-4">
      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500 text-zinc-950">
        <GitBranch className="h-4.5 w-4.5" strokeWidth={2.5} />
      </div>
      <div className="leading-tight">
        <p className="text-[15px] font-semibold tracking-tight text-zinc-50">Commitly</p>
      </div>
    </div>
  )
}

function FilterSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
  return (
    <div className="flex items-center gap-2">
      <Label className="hidden shrink-0 text-zinc-500 lg:block">{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger size="sm" className="w-auto min-w-[130px] text-xs">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  )
}

export default function AppLayout() {
  const { filters, preset, setPreset, setFilters, customFrom, customTo, setCustom } = useFilters()
  const { data: accounts } = useQuery({ queryKey: ["accounts"], queryFn: () => api.get<GitAccount[]>("/api/v1/git-accounts") })
  const { data: repos } = useQuery({ queryKey: ["repos-min"], queryFn: () => api.get<Repository[]>("/api/v1/repositories") })
  const [showCustom, setShowCustom] = React.useState(false)

  const refresh = () => { window.location.reload() }

  return (
    <div className="flex min-h-screen bg-[#09090b]">
      <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col border-r border-zinc-800/80 bg-[#0c0c0e] max-[900px]:hidden">
        <Logo />
        <nav className="flex-1 space-y-0.5 overflow-y-auto px-2.5">
          <p className="px-2 pb-1.5 text-[10px] font-medium uppercase tracking-[0.14em] text-zinc-600">Monitor</p>
          {NAV.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.to === "/"}
              className={({ isActive }) => cn(
                "flex items-center gap-2.5 rounded-md px-2.5 py-[7px] text-[13px] font-medium transition-colors",
                isActive ? "bg-zinc-800/80 text-zinc-50 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.04)]" : "text-zinc-400 hover:bg-zinc-800/40 hover:text-zinc-100")}
            >
              <item.icon className="h-4 w-4 shrink-0 opacity-80" />{item.label}
            </NavLink>
          ))}
          <p className="px-2 pt-5 pb-1.5 text-[10px] font-medium uppercase tracking-[0.14em] text-zinc-600">Settings</p>
          <NavLink to="/settings/connections"
            className={({ isActive }) => cn("flex items-center gap-2.5 rounded-md px-2.5 py-[7px] text-[13px] font-medium transition-colors",
              isActive ? "bg-zinc-800/80 text-zinc-50" : "text-zinc-400 hover:bg-zinc-800/40 hover:text-zinc-100")}>
            <Settings className="h-4 w-4 shrink-0 opacity-80" />Git Connections
          </NavLink>
          <NavLink to="/settings/ssh"
            className={({ isActive }) => cn("flex items-center gap-2.5 rounded-md px-2.5 py-[7px] text-[13px] font-medium transition-colors",
              isActive ? "bg-zinc-800/80 text-zinc-50" : "text-zinc-400 hover:bg-zinc-800/40 hover:text-zinc-100")}>
            <Settings className="h-4 w-4 shrink-0 opacity-80" />SSH Key Management
          </NavLink>
          <NavLink to="/settings/monitoring"
            className={({ isActive }) => cn("flex items-center gap-2.5 rounded-md px-2.5 py-[7px] text-[13px] font-medium transition-colors",
              isActive ? "bg-zinc-800/80 text-zinc-50" : "text-zinc-400 hover:bg-zinc-800/40 hover:text-zinc-100")}>
            <Settings className="h-4 w-4 shrink-0 opacity-80" />Repository Monitoring
          </NavLink>
          <NavLink to="/settings/sync"
            className={({ isActive }) => cn("flex items-center gap-2.5 rounded-md px-2.5 py-[7px] text-[13px] font-medium transition-colors",
              isActive ? "bg-zinc-800/80 text-zinc-50" : "text-zinc-400 hover:bg-zinc-800/40 hover:text-zinc-100")}>
            <RefreshCw className="h-4 w-4 shrink-0 opacity-80" />Synchronization
          </NavLink>
          <NavLink to="/settings/general"
            className={({ isActive }) => cn("flex items-center gap-2.5 rounded-md px-2.5 py-[7px] text-[13px] font-medium transition-colors",
              isActive ? "bg-zinc-800/80 text-zinc-50" : "text-zinc-400 hover:bg-zinc-800/40 hover:text-zinc-100")}>
            <Settings className="h-4 w-4 shrink-0 opacity-80" />General Settings
          </NavLink>
        </nav>
        <div className="border-t border-zinc-800/80 px-4 py-3.5">
          <p className="text-[11px] leading-relaxed text-zinc-600">Understand your work.<br />Measure your progress.<br />Build with intention.</p>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-40 border-b border-zinc-800/80 bg-[#09090b]/90 backdrop-blur">
          <div className="flex flex-wrap items-center gap-2 px-5 py-2.5">
            <div className="flex items-center gap-2 min-[901px]:hidden mr-1">
              <GitBranch className="h-4 w-4 text-emerald-400" />
              <span className="text-sm font-semibold">Commitly</span>
            </div>
            <FilterSelect label="Period" value={preset} onChange={(v) => { setPreset(v as Preset); setShowCustom(v === "custom") }}
              options={[
                { value: "all", label: "All time" }, { value: "7d", label: "Last 7 days" }, { value: "30d", label: "Last 30 days" },
                { value: "90d", label: "Last 90 days" }, { value: "1y", label: "Last 12 months" }, { value: "custom", label: "Custom range…" },
              ]} />
            {preset === "custom" && showCustom && (
              <>
                <Input type="date" value={customFrom} onChange={(e) => setCustom(e.target.value, customTo)} className="h-8.5 w-[150px] text-xs" />
                <Input type="date" value={customTo} onChange={(e) => setCustom(customFrom, e.target.value)} className="h-8.5 w-[150px] text-xs" />
              </>
            )}
            <FilterSelect label="Git account" value={filters.account_id ? String(filters.account_id) : "all"} onChange={(v) => setFilters({ account_id: v === "all" ? undefined : Number(v), repository_id: undefined })}
              options={[{ value: "all", label: "All accounts" }, ...(accounts ?? []).map((a) => ({ value: String(a.id), label: a.account_name }))]} />
            <FilterSelect label="Repository" value={filters.repository_id ? String(filters.repository_id) : "all"} onChange={(v) => setFilters({ repository_id: v === "all" ? undefined : Number(v) })}
              options={[{ value: "all", label: "All repositories" }, ...(repos ?? []).filter((r) => !filters.account_id || r.git_account_id === filters.account_id).map((r) => ({ value: String(r.id), label: r.name }))]} />
            <button onClick={refresh} title="Refresh data" className="ml-auto inline-flex h-8.5 items-center gap-1.5 rounded-md border border-zinc-700/70 px-2.5 text-xs text-zinc-300 hover:bg-zinc-800 cursor-pointer">
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </button>
          </div>
          <nav className="flex gap-1 overflow-x-auto px-3 pb-2 min-[901px]:hidden">
            {NAV.map((item) => (
              <NavLink key={item.to} to={item.to} end={item.to === "/"}
                className={({ isActive }) => cn("whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium", isActive ? "bg-zinc-800 text-zinc-50" : "text-zinc-400")}>
                {item.label}
              </NavLink>
            ))}
            <NavLink to="/settings/connections" className="whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium text-zinc-400">Settings</NavLink>
          </nav>
        </header>
        <main className="mx-auto max-w-[1280px] px-5 py-6">
          <Outlet />
        </main>
      </div>
    </div>
  )
}

export function Chevron() { return <ChevronDown className="h-3.5 w-3.5 opacity-60" /> }
