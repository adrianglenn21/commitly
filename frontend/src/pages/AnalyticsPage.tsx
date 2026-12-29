import * as React from "react"
import { useQuery } from "@tanstack/react-query"
import { ResponsiveContainer, LineChart, Line, BarChart, Bar, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid, Legend } from "recharts"
import { api, filterQS } from "@/services/api"
import type { Activity, Distribution, LanguageStat, RepoStat } from "@/types/api"
import { useFilters } from "@/context/FiltersContext"
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { PageHeader, Loading, ErrorBox, ChartTip, BarList, fmtInt } from "@/components/shared"

type Grain = "day" | "week" | "month"
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]

function aggregate(series: { date: string; commits: number; insertions: number; deletions: number; files_changed: number }[], grain: Grain) {
  if (grain === "day") return series.map((p) => ({ label: p.date, commits: p.commits, insertions: p.insertions, deletions: p.deletions, files_changed: p.files_changed }))
  const map = new Map<string, { label: string; commits: number; insertions: number; deletions: number; files_changed: number }>()
  for (const p of series) {
    let key: string
    if (grain === "month") key = p.date.slice(0, 7)
    else {
      const d = new Date(p.date + "T00:00:00")
      const monday = new Date(d); monday.setDate(d.getDate() - ((d.getDay() + 6) % 7))
      key = monday.toISOString().slice(0, 10)
    }
    const cur = map.get(key) ?? { label: key, commits: 0, insertions: 0, deletions: 0, files_changed: 0 }
    cur.commits += p.commits; cur.insertions += p.insertions; cur.deletions += p.deletions; cur.files_changed += p.files_changed
    map.set(key, cur)
  }
  return [...map.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, v]) => v)
}

const axisTick = { fill: "#71717a", fontSize: 11 }

export default function AnalyticsPage() {
  const { filters } = useFilters()
  const qs = filterQS(filters)
  const [grain, setGrain] = React.useState<Grain>("day")

  const activity = useQuery({ queryKey: ["activity", qs], queryFn: () => api.get<Activity>(`/api/v1/dashboard/activity${qs}`) })
  const dist = useQuery({ queryKey: ["distribution", qs], queryFn: () => api.get<Distribution>(`/api/v1/analytics/activity-distribution${qs}`) })
  const langs = useQuery({ queryKey: ["languages", qs], queryFn: () => api.get<LanguageStat[]>(`/api/v1/analytics/languages${qs}`) })

  const series = React.useMemo(() => aggregate(activity.data?.series ?? [], grain), [activity.data, grain])
  const weekdayData = React.useMemo(() => (dist.data?.by_weekday ?? []).map((v, i) => ({ day: WEEKDAYS[i], commits: v })), [dist.data])
  const hourData = React.useMemo(() => (dist.data?.by_hour ?? []).map((v, i) => ({ hour: `${String(i).padStart(2, "0")}:00`, commits: v })), [dist.data])
  const peakDay = weekdayData.reduce((a, b) => (b.commits > a.commits ? b : a), weekdayData[0] ?? { day: "—", commits: 0 })
  const peakHour = hourData.reduce((a, b) => (b.commits > a.commits ? b : a), hourData[0] ?? { hour: "—", commits: 0 })

  if (activity.isLoading) return <Loading />
  if (activity.error) return <ErrorBox error={activity.error} onRetry={() => activity.refetch()} />

  return (
    <>
      <PageHeader
        title="Commit Analytics"
        description="Activity volume, code-change trends and development patterns — computed from actual Git history. Counts indicate activity, not effort."
        actions={
          <div className="flex rounded-md border border-zinc-700/70 bg-zinc-900/60 p-0.5">
            {(["day", "week", "month"] as Grain[]).map((g) => (
              <button key={g} onClick={() => setGrain(g)}
                className={`rounded px-2.5 py-1 text-xs font-medium capitalize cursor-pointer ${grain === g ? "bg-zinc-800 text-zinc-50" : "text-zinc-400 hover:text-zinc-200"}`}>
                {g === "day" ? "Daily" : g === "week" ? "Weekly" : "Monthly"}
              </button>
            ))}
          </div>
        }
      />

      <div className="grid gap-3 xl:grid-cols-2">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>Commit activity over time</CardTitle>
            <CardDescription>{grain === "day" ? "Daily" : grain === "week" ? "Weekly (from Monday)" : "Monthly"} commits</CardDescription>
          </CardHeader>
          <CardContent>
            {series.length ? (
              <ResponsiveContainer width="100%" height={280}>
                <LineChart data={series} margin={{ top: 8, right: 12, bottom: 0, left: -18 }}>
                  <CartesianGrid stroke="#232326" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="label" tick={axisTick} tickLine={false} axisLine={{ stroke: "#27272a" }} minTickGap={36} tickFormatter={(v: string) => grain === "month" ? v : v.slice(5)} />
                  <YAxis tick={axisTick} tickLine={false} axisLine={false} allowDecimals={false} />
                  <Tooltip content={<ChartTip />} />
                  <Line type="monotone" dataKey="commits" name="Commits" stroke="#10b981" strokeWidth={2} dot={false} activeDot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            ) : <p className="py-12 text-center text-sm text-zinc-500">No commits in this period.</p>}
          </CardContent>
        </Card>

        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>Code changes over time</CardTitle>
            <CardDescription>Lines added vs deleted ({grain}ly)</CardDescription>
          </CardHeader>
          <CardContent>
            {series.length ? (
              <ResponsiveContainer width="100%" height={240}>
                <AreaChart data={series} margin={{ top: 8, right: 12, bottom: 0, left: -18 }}>
                  <CartesianGrid stroke="#232326" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="label" tick={axisTick} tickLine={false} axisLine={{ stroke: "#27272a" }} minTickGap={36} tickFormatter={(v: string) => grain === "month" ? v : v.slice(5)} />
                  <YAxis tick={axisTick} tickLine={false} axisLine={false} />
                  <Tooltip content={<ChartTip />} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Area type="monotone" dataKey="insertions" name="Added" stackId="1" stroke="#10b981" fill="#10b981" fillOpacity={0.55} />
                  <Area type="monotone" dataKey="deletions" name="Deleted" stackId="1" stroke="#f87171" fill="#f87171" fillOpacity={0.55} />
                </AreaChart>
              </ResponsiveContainer>
            ) : <p className="py-10 text-center text-sm text-zinc-500">No code changes recorded.</p>}
          </CardContent>
        </Card>
      </div>

      <div className="mt-3 grid gap-3 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Commits by weekday</CardTitle>
            <CardDescription>Most active day: <span className="text-zinc-200">{peakDay.day} ({fmtInt(peakDay.commits)})</span></CardDescription>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={weekdayData} margin={{ top: 8, right: 8, bottom: 0, left: -22 }}>
                <CartesianGrid stroke="#232326" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="day" tick={axisTick} tickLine={false} axisLine={{ stroke: "#27272a" }} />
                <YAxis tick={axisTick} tickLine={false} axisLine={false} allowDecimals={false} />
                <Tooltip content={<ChartTip />} cursor={{ fill: "rgba(255,255,255,0.03)" }} />
                <Bar dataKey="commits" name="Commits" fill="#38bdf8" radius={[4, 4, 0, 0]} barSize={26} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Commits by hour</CardTitle>
            <CardDescription>Most active hour: <span className="text-zinc-200">{peakHour.hour} ({fmtInt(peakHour.commits)})</span></CardDescription>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={hourData} margin={{ top: 8, right: 8, bottom: 0, left: -22 }}>
                <CartesianGrid stroke="#232326" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="hour" tick={axisTick} tickLine={false} axisLine={{ stroke: "#27272a" }} interval={3} />
                <YAxis tick={axisTick} tickLine={false} axisLine={false} allowDecimals={false} />
                <Tooltip content={<ChartTip />} cursor={{ fill: "rgba(255,255,255,0.03)" }} />
                <Bar dataKey="commits" name="Commits" fill="#a78bfa" radius={[4, 4, 0, 0]} barSize={10} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      <div className="mt-3 grid gap-3 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Code changes by repository</CardTitle>
            <CardDescription>Insertions and deletions per repository</CardDescription>
          </CardHeader>
          <CardContent>
            {activity.data?.by_repository.length ? (
              <div className="space-y-3">
                {activity.data.by_repository.map((r: RepoStat) => (
                  <div key={r.repository_id} className="flex items-center gap-3 text-[13px]">
                    <span className="w-36 shrink-0 truncate text-zinc-300">{r.name}</span>
                    <span className="flex-1 text-right tabular-nums"><span className="text-emerald-400">+{fmtInt(r.insertions)}</span> <span className="text-red-400">−{fmtInt(r.deletions)}</span></span>
                    <span className="w-24 shrink-0 text-right text-zinc-500">{fmtInt(r.commits)} commits</span>
                  </div>
                ))}
              </div>
            ) : <p className="py-6 text-center text-sm text-zinc-500">No repository data.</p>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Languages & file types</CardTitle>
            <CardDescription>By changed-file extension</CardDescription>
          </CardHeader>
          <CardContent>
            {langs.data && langs.data.length ? (
              <BarList items={langs.data.slice(0, 10).map((l, i) => ({ label: `.${l.language}`, value: l.files, color: ["#10b981", "#38bdf8", "#a78bfa", "#f59e0b", "#f472b6", "#fb923c", "#34d399", "#94a3b8"][i % 8], suffix: " files" }))} />
            ) : <p className="py-6 text-center text-sm text-zinc-500">No file data yet.</p>}
          </CardContent>
        </Card>
      </div>

      <div className="mt-4 flex justify-end">
        <Button variant="ghost" size="sm" asChild><a href="/commits">Browse commits in the explorer →</a></Button>
      </div>
    </>
  )
}
