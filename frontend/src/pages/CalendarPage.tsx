import * as React from "react"
import { useQuery } from "@tanstack/react-query"
import { Flame, CalendarRange, GitCommitHorizontal } from "lucide-react"
import { api, filterQS } from "@/services/api"
import type { Activity, CommitItem, CommitPage } from "@/types/api"
import { useFilters } from "@/context/FiltersContext"
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { PageHeader, Loading, ErrorBox, StatCard, fmtInt } from "@/components/shared"
import { fmtDate } from "@/lib/utils"

const INTENSITY = ["#1c1c1f", "#064e3b", "#047857", "#10b981", "#6ee7b7"]
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
const DAYS = ["Mon", "", "Wed", "", "Fri", "", "Sun"]

function level(n: number): number {
  if (n === 0) return 0
  if (n <= 2) return 1
  if (n <= 5) return 2
  if (n <= 10) return 3
  return 4
}

export default function CalendarPage() {
  const { filters } = useFilters()
  const [selected, setSelected] = React.useState<string | null>(null)
  const [hover, setHover] = React.useState<string | null>(null)

  // Calendar always uses trailing 12 months (repository/account filters still apply)
  const calFilters = { repository_id: filters.repository_id, account_id: filters.account_id }
  const qs = filterQS(calFilters)
  const activity = useQuery({ queryKey: ["calendar", qs], queryFn: () => api.get<Activity>(`/api/v1/dashboard/activity${qs}`) })

  const dayQS = selected ? filterQS({ ...calFilters, date_from: `${selected}T00:00:00`, date_to: `${selected}T23:59:59` }, { page: 1, page_size: 100 }) : ""
  const dayCommits = useQuery({
    queryKey: ["day-commits", dayQS],
    queryFn: () => api.get<CommitPage>(`/api/v1/commits${dayQS}`),
    enabled: !!selected,
  })

  const byDate = React.useMemo(() => {
    const m = new Map<string, number>()
    for (const p of activity.data?.series ?? []) m.set(p.date, p.commits)
    return m
  }, [activity.data])

  const weeks = React.useMemo(() => {
    const today = new Date(); today.setHours(0, 0, 0, 0)
    const start = new Date(today); start.setDate(start.getDate() - 363)
    // align to Monday
    const dow = (start.getDay() + 6) % 7
    start.setDate(start.getDate() - dow)
    const out: { date: Date; key: string; count: number }[][] = []
    let cur = new Date(start)
    while (cur <= today) {
      const week: { date: Date; key: string; count: number }[] = []
      for (let i = 0; i < 7; i++) {
        const key = cur.toISOString().slice(0, 10)
        week.push({ date: new Date(cur), key, count: cur <= today ? (byDate.get(key) ?? 0) : 0 })
        cur.setDate(cur.getDate() + 1)
      }
      out.push(week)
    }
    return out
  }, [byDate])

  const totalYear = React.useMemo(() => [...byDate.values()].reduce((a, b) => a + b, 0), [byDate])

  return (
    <>
      <PageHeader title="Activity Calendar" description="Your development rhythm across every monitored repository. Select a day to inspect its commits." />

      {activity.isLoading ? <Loading /> : activity.error ? <ErrorBox error={activity.error} onRetry={() => activity.refetch()} /> : (
        <>
          <div className="mb-3 grid grid-cols-2 gap-3 xl:grid-cols-4">
            <StatCard label="Commits (12 months)" value={fmtInt(totalYear)} accent />
            <StatCard label="Active development days" value={fmtInt(activity.data?.active_days ?? 0)} />
            <StatCard label="Longest streak" value={`${activity.data?.longest_streak ?? 0} days`} sub={<span className="inline-flex items-center gap-1"><Flame className="h-3 w-3 text-orange-400" /> personal best</span>} />
            <StatCard label="Current streak" value={`${activity.data?.current_streak ?? 0} days`} sub={<span className="inline-flex items-center gap-1"><CalendarRange className="h-3 w-3 text-emerald-400" /> keep building</span>} />
          </div>

          <Card>
            <CardContent className="overflow-x-auto pt-4">
              <div className="mb-4 flex h-5 items-center justify-between">
                <p className="text-[13px] text-zinc-400">
                  {hover ?? (selected ? `${selected}` : "Hover a day · click to view commits")}
                  {hover && byDate.get(hover) !== undefined && <span className="text-zinc-500"> — {byDate.get(hover)} commit{(byDate.get(hover) ?? 0) === 1 ? "" : "s"}</span>}
                </p>
                <div className="flex items-center gap-1.5 text-[11px] text-zinc-500">
                  Less {INTENSITY.map((c) => <span key={c} className="h-2.5 w-2.5 rounded-[3px]" style={{ background: c }} />)} More
                </div>
              </div>
              <div className="flex gap-[3px]">
                <div className="mr-1 grid shrink-0 grid-rows-7 gap-[3px] py-0 text-right">
                  {DAYS.map((d, i) => <span key={i} className="flex h-[11px] items-center justify-end text-[9px] leading-none text-zinc-600 w-6">{d}</span>)}
                </div>
                {weeks.map((week, wi) => (
                  <div key={wi} className="relative shrink-0">
                    {wi % 4 === 0 && week[0] && (
                      <span className="absolute -top-4 left-0 text-[10px] text-zinc-500">{MONTHS[week[0].date.getMonth()]}</span>
                    )}
                    <div className="grid grid-rows-7 gap-[3px] pt-1">
                      {week.map((cell) => {
                        const isFuture = cell.date > new Date()
                        const isSel = selected === cell.key
                        return (
                          <button key={cell.key} disabled={isFuture}
                            title={`${cell.key}: ${cell.count} commits`}
                            onMouseEnter={() => setHover(cell.key)} onMouseLeave={() => setHover(null)}
                            onClick={() => setSelected(cell.key)}
                            className={isFuture ? "h-[11px] w-[11px] rounded-[3px] bg-transparent" : "h-[11px] w-[11px] rounded-[3px] transition-transform hover:scale-110 cursor-pointer"}
                            style={{ background: isFuture ? "transparent" : INTENSITY[level(cell.count)], outline: isSel ? "1.5px solid #e4e4e7" : undefined, opacity: isFuture ? 0 : 1 }}
                          />
                        )
                      })}
                    </div>
                  </div>
                ))}
              </div>
              <p className="mt-4 border-t border-zinc-800/70 pt-3 text-xs text-zinc-500">
                Showing the last 12 months across {filters.repository_id ? "the selected repository" : "all repositories"}. Use the global filters above to narrow scope.
              </p>
            </CardContent>
          </Card>

          {selected && (
            <Card className="mt-3">
              <CardHeader className="flex-row items-center justify-between space-y-0">
                <div>
                  <CardTitle>Commits on {selected}</CardTitle>
                  <CardDescription>{dayCommits.data ? `${dayCommits.data.total} commit${dayCommits.data.total === 1 ? "" : "s"}` : "Loading…"}</CardDescription>
                </div>
                <Badge tone="green"><GitCommitHorizontal className="h-3 w-3" />{dayCommits.data?.total ?? 0}</Badge>
              </CardHeader>
              <CardContent>
                {dayCommits.isLoading ? <Loading /> : dayCommits.error ? <ErrorBox error={dayCommits.error} /> :
                  dayCommits.data && dayCommits.data.items.length ? (
                    <ul className="divide-y divide-zinc-800/70">
                      {dayCommits.data.items.map((c: CommitItem) => (
                        <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
                          <code className="rounded bg-zinc-800/80 px-1.5 py-0.5 font-mono text-[11px] text-emerald-300">{c.short_hash}</code>
                          <span className="min-w-0 flex-1 truncate text-[13px] text-zinc-200">{c.subject}</span>
                          <span className="text-xs text-zinc-500">{c.repository_name}</span>
                          {c.category && <Badge>{c.category}</Badge>}
                          <span className="text-xs tabular-nums"><span className="text-emerald-400">+{c.insertions}</span> <span className="text-red-400">−{c.deletions}</span></span>
                          <span className="text-xs text-zinc-600">{fmtDate(c.committed_at)}</span>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="py-6 text-center text-sm text-zinc-500">No commits on this day.</p>}
              </CardContent>
            </Card>
          )}
        </>
      )}
    </>
  )
}
