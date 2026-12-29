import { Link } from "react-router-dom"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid, BarChart, Bar } from "recharts"
import { ArrowRight, FolderGit2, KeyRound, RefreshCw } from "lucide-react"
import { api, filterQS } from "@/services/api"
import type { Activity, CategoryStat, Overview, SyncStatus } from "@/types/api"
import { useFilters } from "@/context/FiltersContext"
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { PageHeader, Loading, ErrorBox, EmptyState, StatCard, Delta, ChartTip, BarList, fmtInt } from "@/components/shared"
import { fmtDate } from "@/lib/utils"

export default function OverviewPage() {
  const { filters } = useFilters()
  const qc = useQueryClient()
  const qs = filterQS(filters)

  const overview = useQuery({ queryKey: ["overview", qs], queryFn: () => api.get<Overview>(`/api/v1/dashboard/overview${qs}`) })
  const activity = useQuery({ queryKey: ["activity", qs], queryFn: () => api.get<Activity>(`/api/v1/dashboard/activity${qs}`) })
  const cats = useQuery({ queryKey: ["categories", qs], queryFn: () => api.get<CategoryStat[]>(`/api/v1/analytics/categories${qs}`) })
  const syncStatus = useQuery({ queryKey: ["sync-status"], queryFn: () => api.get<SyncStatus>("/api/v1/sync/status") })

  const syncAll = useMutation({
    mutationFn: () => api.post("/api/v1/repositories/sync-all"),
    onSettled: () => { qc.invalidateQueries(); },
  })

  if (overview.isLoading) return <Loading label="Calculating your engineering activity…" />
  if (overview.error) return <ErrorBox error={overview.error} onRetry={() => overview.refetch()} />
  const o = overview.data!
  const isEmpty = o.total_commits === 0 && o.total_repositories === 0

  return (
    <>
      <PageHeader
        title="Overview"
        description="Development activity across all monitored repositories — calculated live from your Git history."
        actions={
          <>
            {syncStatus.data && (
              <span className="hidden text-xs text-zinc-500 md:block">
                Last successful sync: <span className="text-zinc-300">{fmtDate(syncStatus.data.last_successful_sync)}</span>
              </span>
            )}
            <Button variant="secondary" size="sm" onClick={() => syncAll.mutate()} disabled={syncAll.isPending}>
              <RefreshCw className={syncAll.isPending ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} />
              {syncAll.isPending ? "Synchronizing…" : "Synchronize all"}
            </Button>
          </>
        }
      />

      {isEmpty && (
        <div className="mb-5">
          <EmptyState
            title="No repositories monitored yet"
            description="Connect your self-hosted Git server once with an SSH key, then Commitly discovers and monitors all of its repositories. No server? Import a local repository path to get started immediately."
          >
            <Button asChild><Link to="/settings/connections"><KeyRound className="h-4 w-4" />Connect Git account</Link></Button>
            <Button variant="secondary" asChild><Link to="/repositories"><FolderGit2 className="h-4 w-4" />Import local repository</Link></Button>
          </EmptyState>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard label="Total commits" value={fmtInt(o.total_commits)} sub={<Delta value={o.commits_change_pct_vs_prev_period} />} accent />
        <StatCard label="Lines added" value={`+${fmtInt(o.lines_added)}`} sub={<span className="text-emerald-400/80">insertions</span>} />
        <StatCard label="Lines deleted" value={`−${fmtInt(o.lines_deleted)}`} sub={<span>net {fmtInt(o.lines_added - o.lines_deleted)}</span>} />
        <StatCard label="Files modified" value={fmtInt(o.files_modified)} sub="across synced history" />
        <StatCard label="Repositories" value={fmtInt(o.total_repositories)} sub={`${o.active_repositories} with commits in view`} />
        <StatCard label="Active days" value={fmtInt(o.active_days)} sub="days with ≥1 commit" />
        <StatCard label="Avg commits / active day" value={o.average_commits_per_day} sub="per active development day" />
        <StatCard label="Most active repository" value={o.most_active_repository ?? "—"} sub="by commit count in view" accent />
      </div>

      <div className="mt-3 grid gap-3 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Commit activity</CardTitle>
              <CardDescription>Daily commits in the selected period</CardDescription>
            </div>
            <Button variant="ghost" size="sm" asChild><Link to="/analytics">Analytics <ArrowRight className="h-3.5 w-3.5" /></Link></Button>
          </CardHeader>
          <CardContent>
            {activity.isLoading ? <Loading /> : activity.data && activity.data.series.length ? (
              <ResponsiveContainer width="100%" height={260}>
                <AreaChart data={activity.data.series} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
                  <defs>
                    <linearGradient id="ovFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#10b981" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="#10b981" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="#232326" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="date" tick={{ fill: "#71717a", fontSize: 11 }} tickLine={false} axisLine={{ stroke: "#27272a" }}
                    tickFormatter={(v: string) => v.slice(5)} minTickGap={40} />
                  <YAxis tick={{ fill: "#71717a", fontSize: 11 }} tickLine={false} axisLine={false} allowDecimals={false} />
                  <Tooltip content={<ChartTip />} />
                  <Area type="monotone" dataKey="commits" name="Commits" stroke="#10b981" strokeWidth={2} fill="url(#ovFill)" />
                </AreaChart>
              </ResponsiveContainer>
            ) : <p className="py-10 text-center text-sm text-zinc-500">No commit activity in this period yet. Synchronize a repository to populate analytics.</p>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Development categories</CardTitle>
            <CardDescription>Share of classified commits</CardDescription>
          </CardHeader>
          <CardContent>
            {cats.data && cats.data.length ? (
              <BarList items={cats.data.slice(0, 7).map((c) => ({ label: c.name, value: c.percentage, color: c.color, suffix: "%" }))} max={Math.max(1, ...cats.data.map((c) => c.percentage))} />
            ) : <p className="py-8 text-center text-sm text-zinc-500">Categories appear after a sync.</p>}
            <Button variant="link" size="sm" className="mt-3 px-0" asChild><Link to="/features">Open Feature Intelligence <ArrowRight className="h-3.5 w-3.5" /></Link></Button>
          </CardContent>
        </Card>
      </div>

      <div className="mt-3 grid gap-3 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>Commits by repository</CardTitle>
            <CardDescription>Where development attention went</CardDescription>
          </CardHeader>
          <CardContent>
            {activity.data && activity.data.by_repository.length ? (
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={activity.data.by_repository} layout="vertical" margin={{ top: 4, right: 12, bottom: 0, left: 8 }}>
                  <CartesianGrid stroke="#232326" strokeDasharray="3 3" horizontal={false} />
                  <XAxis type="number" tick={{ fill: "#71717a", fontSize: 11 }} tickLine={false} axisLine={{ stroke: "#27272a" }} allowDecimals={false} />
                  <YAxis type="category" dataKey="name" width={130} tick={{ fill: "#a1a1aa", fontSize: 11 }} tickLine={false} axisLine={false} />
                  <Tooltip content={<ChartTip />} cursor={{ fill: "rgba(255,255,255,0.03)" }} />
                  <Bar dataKey="commits" name="Commits" fill="#10b981" radius={[0, 4, 4, 0]} barSize={16} />
                </BarChart>
              </ResponsiveContainer>
            ) : <p className="py-8 text-center text-sm text-zinc-500">No repository activity yet.</p>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Synchronization</CardTitle>
            <CardDescription>Background collection status</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {syncStatus.data ? (
              <>
                <div className="flex items-center justify-between text-[13px]"><span className="text-zinc-500">Monitored repositories</span><span className="font-medium text-zinc-100">{syncStatus.data.monitored} / {syncStatus.data.total_repositories}</span></div>
                <div className="flex items-center justify-between text-[13px]"><span className="text-zinc-500">Successfully synced</span><Badge tone="green">{syncStatus.data.success}</Badge></div>
                <div className="flex items-center justify-between text-[13px]"><span className="text-zinc-500">With errors</span>{syncStatus.data.errors ? <Badge tone="red">{syncStatus.data.errors}</Badge> : <span className="text-zinc-400">0</span>}</div>
                <div className="flex items-center justify-between text-[13px]"><span className="text-zinc-500">Schedule</span><span className="text-zinc-300">every {syncStatus.data.default_interval_minutes} min</span></div>
                <p className="border-t border-zinc-800 pt-3 text-xs leading-relaxed text-zinc-500">Last successful sync<br /><span className="text-zinc-300">{fmtDate(syncStatus.data.last_successful_sync)}</span></p>
              </>
            ) : <p className="text-sm text-zinc-500">Unavailable</p>}
            <Button variant="outline" size="sm" className="w-full" asChild><Link to="/settings/sync">Synchronization settings</Link></Button>
          </CardContent>
        </Card>
      </div>
    </>
  )
}
